package app.zilmivo.screen;

import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ServerHandshake;
import org.json.JSONObject;
import java.net.*;
import java.io.*;
import java.security.*;
import java.security.spec.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import java.util.*;
import java.util.concurrent.*;
import java.nio.ByteBuffer;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Ephemeral one-viewer broadcast. No pixels before the owner compares and approves. */
final class RemoteBridge implements ScreenChannel {
    private final Runnable onPair, onStop;
    private final SecureRandom rng = new SecureRandom();
    private final String pin = String.format(Locale.ROOT, "%08d", rng.nextInt(100_000_000));
    private final String topic = "realtime:zilmivo-v2-" + pin;
    private final ScheduledExecutorService loop = Executors.newSingleThreadScheduledExecutor();
    private final long start = System.nanoTime();
    private volatile long lastContact = start;
    private volatile boolean joined, ready, approved, closing, closed;
    private volatile boolean wantsVideo, playing;
    private volatile java.util.function.Consumer<String> receiveVideo;
    private volatile String number;
    private volatile WebSocketClient socket;
    private String publicKey, peer;
    private byte[] sendKey, receiveKey;
    private long sent, received, lastImage, tick;
    private int ref;
    private volatile byte[] latest;
    private byte[] previous;
    final SharedFocus focus;
    final AppSession app;
    final boolean appOnly;

    RemoteBridge(Runnable onPair, Runnable onStop) {
        this(onPair, onStop, () -> {});
    }
    RemoteBridge(Runnable onPair, Runnable onStop, Runnable onFocus) {
        this(onPair, onStop, onFocus, false);
    }
    RemoteBridge(Runnable onPair, Runnable onStop, Runnable onFocus, boolean appOnly) {
        this.appOnly = appOnly;
        this.onPair = onPair;
        this.onStop = onStop;
        focus = new SharedFocus(this::signal, onFocus);
        app = new AppSession(this::signal, onFocus);
    }
    static long nowMs() { return System.nanoTime() / 1000000L; }
    boolean present() { return isPaired() && !expired() && System.nanoTime() - lastContact < 8000000000L; }
    public String code() { return !joined || approved || closed ? null : pin; }
    public boolean remote() { return true; }
    public String match() { return number; }
    public boolean isPaired() { return approved && !closing && !closed; }
    public boolean expired() {
        long now = System.nanoTime();
        return closed || now - start > (approved ? 600L : 120L) * 1_000_000_000L ||
                (approved && now - lastContact > 24_000_000_000L);
    }
    public void setFrame(byte[] jpeg) { if (isPaired() && !appOnly && !app.active() && jpeg.length <= 172000) latest = jpeg; }

    void onVideo(java.util.function.Consumer<String> callback) { receiveVideo = callback; }
    boolean wantsVideo() { return wantsVideo && isPaired(); }
    void signal(String data) {
        enqueue(() -> {
            if (!isPaired()) return;
            if ("fallback".equals(data)) playing = false;
            try { push(data.getBytes(UTF_8)); } catch (Exception e) { failed(); }
        });
    }

    void start() {
        loop.execute(() -> {
            try {
                HttpURLConnection http = (HttpURLConnection)new URL(LocalBridge.ORIGIN + "/api/live/link").openConnection();
                http.setConnectTimeout(8000);
                http.setReadTimeout(8000);
                http.setInstanceFollowRedirects(false);
                JSONObject config;
                try (BufferedReader in = new BufferedReader(new InputStreamReader(http.getInputStream(), UTF_8))) {
                    config = new JSONObject(in.readLine());
                } finally { http.disconnect(); }
                connect(config.getString("url"), config.getString("publishableKey"));
            } catch (Exception error) { failed(); }
        });
    }

    void connect(String endpoint, String publishable) throws Exception {
        if (!endpoint.matches("wss://[a-z0-9]+\\.supabase\\.co/realtime/v1/websocket") ||
                !publishable.matches("sb_publishable_[a-zA-Z0-9_-]+")) throw new IOException();
        if (closing || closed) return;
        socket = new WebSocketClient(new URI(endpoint + "?apikey=" + publishable + "&vsn=1.0.0")) {
            @Override public void onOpen(ServerHandshake handshake) {
                enqueue(() -> {
                    try {
                        JSONObject config = new JSONObject("{\"broadcast\":{\"ack\":false,\"self\":false},\"presence\":{\"enabled\":false},\"postgres_changes\":[],\"private\":false}");
                        emit("phx_join", new JSONObject().put("config", config));
                    } catch (Exception e) { failed(); }
                });
            }
            @Override public void onMessage(String text) {
                if (text.length() < (approved ? 48000 : 2400)) enqueue(() -> handle(text));
            }
            @Override public void onClose(int code, String reason, boolean remote) { failed(); }
            @Override public void onError(Exception error) { failed(); }
        };
        socket.setConnectionLostTimeout(25);
        socket.connect();
        loop.scheduleWithFixedDelay(this::pulse, 1, 1, TimeUnit.SECONDS);
    }

    private void enqueue(Runnable task) {
        if (!closed) try { loop.execute(task); } catch (RejectedExecutionException ignored) {}
    }
    private void failed() {
        if (closing || closed) return;
        close();
        onStop.run();
    }
    private void emit(String event, JSONObject payload) throws Exception {
        if (closed) return;
        socket.send(new JSONObject().put("topic", event.equals("heartbeat") ? "phoenix" : topic)
            .put("event", event).put("payload", payload).put("ref", String.valueOf(++ref)).toString());
    }
    private void publish(String kind, JSONObject data) throws Exception {
        emit("broadcast", new JSONObject().put("type","broadcast").put("event",kind).put("payload",data));
    }
    private void handle(String raw) {
        try {
            JSONObject message = new JSONObject(raw);
            if (!topic.equals(message.optString("topic")) || closing || closed) return;
            JSONObject body = message.getJSONObject("payload");
            if (message.optString("event").equals("phx_reply")) {
                if ("ok".equals(body.optString("status"))) joined = true; else failed();
                return;
            }
            if (!joined || !"broadcast".equals(message.optString("event"))) return;
            JSONObject data = body.getJSONObject("payload");
            String kind = body.getString("event");
            if (kind.equals("knock") && !approved) {
                String viewer = data.getString("key");
                if (peer == null) exchange(viewer);
                if (viewer.equals(peer)) publish("hello", new JSONObject().put("key", publicKey).put("to", viewer));
            } else if (kind.equals("control") && receiveKey != null) {
                String control = open(data.getString("packet"));
                if ("stop".equals(control)) { failed(); return; }
                if (app.busy() && !present()) { failed(); return; }
                if (control.startsWith("app:")) {
                    if (present() && focus.state() != SharedFocus.State.ASKED && focus.state() != SharedFocus.State.ACTIVE)
                        app.receive(control, nowMs());
                    return;
                }
                if (control.startsWith("focus:")) {
                    if (present() && !appOnly && !app.busy() && control.length() < 48) focus.receive(control, nowMs(), latest);
                    return;
                }
                if ("video".equals(control)) wantsVideo = true;
                if (isPaired() && !app.active() && wantsVideo && receiveVideo != null) {
                    if ("playing".equals(control)) playing = true;
                    if ("fallback".equals(control)) playing = false;
                    if ("playing".equals(control) || "fallback".equals(control) || control.startsWith("{"))
                        receiveVideo.accept(control);
                }
                if ("ready".equals(control)) {
                    lastContact = System.nanoTime();
                    ready = true;
                }
            }
        } catch (Exception ignored) { /* Ignore unrelated or unauthenticated broadcasts. */ }
    }

    private static byte[] derive(byte[] prk, String purpose) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(prk, "HmacSHA256"));
        mac.update(purpose.getBytes(UTF_8));
        return mac.doFinal(new byte[]{1});
    }

    private void exchange(String viewer) throws GeneralSecurityException {
        KeyFactory keys = KeyFactory.getInstance("EC");
        PublicKey peerKey = keys.generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(viewer)));
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair mine = generator.generateKeyPair();
        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(mine.getPrivate());
        agreement.doPhase(peerKey, true);
        Mac extract = Mac.getInstance("HmacSHA256");
        extract.init(new SecretKeySpec(topic.getBytes(UTF_8), "HmacSHA256"));
        byte[] prk = extract.doFinal(agreement.generateSecret());
        sendKey = derive(prk, "screen");
        receiveKey = derive(prk, "control");
        int digits = ByteBuffer.wrap(derive(prk,"compare")).getInt() & 0x7fffffff;
        publicKey = Base64.getEncoder().encodeToString(mine.getPublic().getEncoded());
        peer = viewer;
        number = String.format(Locale.ROOT, "%06d", digits % 1000000);
    }
    private String open(String data) throws Exception {
        byte[] packet = Base64.getDecoder().decode(data);
        ByteBuffer b = ByteBuffer.wrap(packet);
        if (b.getInt() != 0) return "";
        long counter = b.getLong();
        if (counter <= received) return "";
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.DECRYPT_MODE, new SecretKeySpec(receiveKey,"AES"), new GCMParameterSpec(128, packet, 0, 12));
        byte[] plain = aes.doFinal(packet,12,packet.length-12);
        received = counter;
        return new String(plain, UTF_8);
    }
    private void push(byte[] plain) throws Exception {
        byte[] iv = ByteBuffer.allocate(12).putInt(0).putLong(++sent).array();
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(sendKey,"AES"), new GCMParameterSpec(128, iv));
        byte[] packet = ByteBuffer.allocate(28 + plain.length).put(iv).put(aes.doFinal(plain)).array();
        publish("screen", new JSONObject().put("packet", Base64.getEncoder().encodeToString(packet)));
    }
    public void approve() {
        enqueue(() -> {
            if (closing || approved || !ready || number == null || expired() || System.nanoTime()-lastContact > 12_000_000_000L) return;
            approved = true;
            onPair.run();
        });
    }

    private void pulse() {
        try {
            focus.check(nowMs(), present());
            if (app.busy() && !present()) { failed(); return; }
            app.check(nowMs(), present());
            if (expired()) { failed(); return; }
            if (socket == null || !socket.isOpen()) return;
            if (++tick % 15 == 0) emit("heartbeat", new JSONObject());
            if (!isPaired() || socket.hasBufferedData()) return;
            if (appOnly && !app.active()) { push("app:paired".getBytes(UTF_8)); return; }
            byte[] current = latest;
            if (app.active()) { previous = latest = null; }
            if (!app.active() && !playing && current != null && (tick-lastImage >= 8 || !Arrays.equals(previous,current))) {
                push(current);
                previous = current;
                lastImage = tick;
            } else push("live".getBytes(UTF_8));
        } catch (Exception error) { failed(); }
    }
    public synchronized void close() {
        if (closing || closed) return;
        closing = true;
        app.close();
        focus.stop();
        latest = null;
        enqueue(() -> {
            try { if (sendKey != null && socket != null && socket.isOpen()) push("stop".getBytes(UTF_8)); }
            catch (Exception ignored) {}
            closed = true;
            if (socket != null) socket.close();
            previous = null;
            receiveVideo = null;
            sendKey = receiveKey = null;
            loop.shutdownNow();
        });
    }
}
