package app.zilmivo.screen;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** One browser, one phone. No network-facing listener and no persistent pairing. */
final class LocalBridge implements ScreenChannel {
    static final String ORIGIN = "https://muzamil-chat.vercel.app";
    static final int PORT = 43187;
    private final ServerSocket server;
    private final Runnable onPair, onStop;
    private final String token;
    private final boolean voice;
    private volatile String grant;
    private volatile String code;
    private volatile boolean paired;
    private volatile boolean closed;
    private volatile byte[] frame;
    private int attempts;
    private final long started = System.nanoTime();
    private volatile long lastContact = started;

    LocalBridge(Runnable onPair, Runnable onStop) throws IOException {
        this(false, onPair, onStop);
    }
    LocalBridge(boolean voice, Runnable onPair, Runnable onStop) throws IOException {
        this.voice = voice;
        this.onPair = onPair;
        this.onStop = onStop;
        SecureRandom random = new SecureRandom();
        code = String.format(Locale.ROOT, "%08d", random.nextInt(100_000_000));
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        server = new ServerSocket();
        server.setReuseAddress(true);
        server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 5);
    }

    public String code() { return code; }
    public String grant() { return grant; }
    public boolean isPaired() { return paired && !closed; }
    public void setFrame(byte[] jpeg) { if (isPaired() && !voice) frame = jpeg; }
    public boolean expired() {
        long now = System.nanoTime();
        if (closed) return true;
        // Voice uses a separate, short-lived server grant and has no viewer heartbeat.
        if (voice && paired) return now - started >= 600_000_000_000L;
        return ScreenChannel.timedOut(paired, now - started, now - lastContact, 60);
    }

    void start() {
        new Thread(() -> {
            while (!closed) {
                try (Socket client = server.accept()) {
                    client.setSoTimeout(1500);
                    handle(client);
                } catch (IOException ignored) {
                    if (server.isClosed()) break;
                }
            }
        }, "Zilmivo-Loopback").start();
    }

    // Read only a small HTTP header. Neither URLs nor request bodies carry credentials.
    private void handle(Socket socket) throws IOException {
        InputStream input = new BufferedInputStream(socket.getInputStream());
        StringBuilder raw = new StringBuilder();
        long deadline = System.nanoTime() + 2_000_000_000L;
        while (raw.length() < 8192 && System.nanoTime() < deadline) {
            int c = input.read();
            if (c < 0 || c > 127) return;
            raw.append((char)c);
            if (c == '\n' && raw.length() >= 4 && raw.substring(raw.length() - 4).equals("\r\n\r\n")) break;
        }
        if (!raw.toString().endsWith("\r\n\r\n")) return;
        String[] lines = raw.toString().split("\r\n");
        if (lines.length < 2) return;
        String[] request = lines[0].split(" ");
        if (request.length != 3 || !"HTTP/1.1".equals(request[2])) return;
        Map<String,String> headers = new HashMap<>();
        for (int i = 1; i < lines.length; i++) {
            int pos = lines[i].indexOf(':');
            if (pos <= 0) return;
            String name = lines[i].substring(0, pos).trim().toLowerCase(Locale.ROOT);
            if (headers.put(name, lines[i].substring(pos+1).trim()) != null) return;
        }
        if (!("127.0.0.1:" + PORT).equals(headers.get("host")) ||
                !ORIGIN.equals(headers.get("origin")) || expired()) return;
        String path = request[1];
        if (voice ? !path.equals("/voice") : !path.equals("/pair") && !path.equals("/frame") && !path.equals("/stop")) return;
        if ("OPTIONS".equals(request[0])) {
            reply(socket, "204 No Content", null);
            return;
        }
        if (!"POST".equals(request[0])) return;
        String key = headers.get("x-zilmivo-screen");
        if ((path.equals("/pair") || voice) && !paired) {
            if (key == null || !key.equals(code)) {
                try { reply(socket, "403 Forbidden", null); }
                finally { if (++attempts >= 5) end(); }
                return;
            }
            if (voice) {
                String permission = headers.get("x-zilmivo-voice");
                if (permission == null || !permission.matches("[0-9]{13}\\.[A-Za-z0-9_-]{32}\\.[A-Za-z0-9_-]{43}")) {
                    reply(socket, "403 Forbidden", null);
                    return;
                }
                grant = permission;
            }
            code = null;
            lastContact = System.nanoTime();
            paired = true;
            try { reply(socket, "200 OK", (voice ? "OK" : token).getBytes(StandardCharsets.US_ASCII)); }
            catch (IOException e) { end(); return; }
            onPair.run();
        } else if (!paired || !token.equals(key)) {
            reply(socket, "403 Forbidden", null);
        } else if (path.equals("/stop")) {
            try { reply(socket, "204 No Content", null); } finally { end(); }
        } else if (path.equals("/frame")) {
            lastContact = System.nanoTime();
            byte[] current = frame;
            reply(socket, current == null ? "204 No Content" : "200 OK", current, "image/jpeg");
        }
    }

    private void reply(Socket s, String status, byte[] body) throws IOException {
        reply(s, status, body, "text/plain");
    }
    private void reply(Socket s, String status, byte[] body, String mime) throws IOException {
        String headers = "HTTP/1.1 " + status + "\r\nConnection: close\r\nCache-Control: no-store\r\n"
                + "Access-Control-Allow-Origin: " + ORIGIN + "\r\nVary: Origin\r\n"
                + "Access-Control-Allow-Methods: POST, OPTIONS\r\nAccess-Control-Max-Age: 600\r\n"
                + "Access-Control-Allow-Headers: X-Zilmivo-Screen, X-Zilmivo-Voice\r\nAccess-Control-Allow-Private-Network: true\r\n"
                + "X-Content-Type-Options: nosniff\r\nContent-Type: " + mime + "\r\n"
                + "Content-Length: " + (body == null ? 0 : body.length) + "\r\n\r\n";
        OutputStream out = s.getOutputStream();
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        if (body != null) out.write(body);
        out.flush();
    }

    private void end() {
        close();
        onStop.run();
    }
    @Override public void close() {
        closed = true;
        grant = null;
        code = null;
        frame = null;
        try { server.close(); } catch (IOException ignored) {}
    }
}
