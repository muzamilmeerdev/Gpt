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
    private final String room = newRoom();
    private String choices = drawChoices();
    private volatile char selected;
    private volatile boolean mismatched;
    private final String qrTopic = "realtime:zilmivo-v2-" + room;
    private String topic = qrTopic, numberTopic, lookupTopic, ticket;
    private boolean numberJoined, lookupJoined;
    private long lastProbe;
    private volatile boolean numeric;
    private final ScheduledExecutorService loop = Executors.newSingleThreadScheduledExecutor();
    private volatile long start = System.nanoTime();
    private volatile long lastContact = start;
    private String invite, fingerprint;
    private KeyPair mine;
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

    RemoteBridge(Runnable onPair, Runnable onStop) {
        this.onPair = onPair;
        this.onStop = onStop;
    }
    private String newRoom() {
        byte[] bytes = new byte[16];
        rng.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
    public String code() { return !joined || approved || expired() ? null : invite; }
    public boolean remote() { return true; }
    public String match() { return number; }
    private String drawChoices() {
        StringBuilder digits = new StringBuilder();
        while (digits.length() < 3) {
            String digit = Integer.toString(rng.nextInt(10));
            if (digits.indexOf(digit) < 0) digits.append(digit);
        }
        return digits.toString();
    }
    String choices() { return choices; }
    String verification() {
        if (!numeric || number == null) return "";
        String[] colors = "Amber Aqua Blue Coral Gold Green Indigo Ivory Jade Lime Mint Navy Olive Pink Plum Red Rose Ruby Sand Silver Sky Snow Teal Violet".split(" ");
        String[] symbols = "Bear Bird Boat Cat Cloud Deer Dove Eagle Fish Fox Hill Horse Kite Lake Leaf Lion Moon Oak Owl Panda Pine Star Sun Tiger".split(" ");
        int value = Integer.parseInt(number);
        return colors[(value / symbols.length) % colors.length] + " " + symbols[value % symbols.length];
    }
    boolean canChoose() { return selected != 0 && !approved && !expired(); }
    boolean mismatched() { return mismatched; }
    public boolean isPaired() { return approved && !closing && !closed; }
    long pairingSecondsLeft() {
        return Math.max(0, PAIRING_SECONDS - TimeUnit.NANOSECONDS.toSeconds(System.nanoTime() - start));
    }
    public boolean expired() {
        long now = System.nanoTime();
        return closing || closed || ScreenChannel.timedOut(approved, now - start, now - lastContact, 24);
    }
    public void setFrame(byte[] jpeg) { if (isPaired() && jpeg.length <= 172000) latest = jpeg; }

    void onVideo(java.util.function.Consumer<String> callback) { receiveVideo = callback; }
    boolean wantsVideo() { return wantsVideo && isPaired(); }
    boolean liveVideo() { return playing && isPaired(); }
    void signal(String data) {
        enqueue(() -> {
            if (!isPaired()) return;
            if ("fallback".equals(data)) { playing = false; previous = null; }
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
                http.setRequestProperty("X-Screen-Numbers", "1");
                JSONObject config;
                try (BufferedReader in = new BufferedReader(new InputStreamReader(http.getInputStream(), UTF_8))) {
                    config = new JSONObject(in.readLine());
                } finally { http.disconnect(); }
                configureNumbers(config.optJSONObject("numbers"));
                connect(config.getString("url"), config.getString("publishableKey"));
            } catch (Exception error) { failed(); }
        });
    }

    void configureNumbers(JSONObject fields) {
        if (fields == null) return;
        String digits = fields.optString("digits"), channel = fields.optString("channel");
        String token = fields.optString("ticket"), session = fields.optString("room");
        if (!digits.matches("[0-9]{3}") || digits.charAt(0) == digits.charAt(1)
                || digits.charAt(0) == digits.charAt(2) || digits.charAt(1) == digits.charAt(2)
                || !channel.matches("[A-Za-z0-9_-]{43}") || !session.matches("[A-Za-z0-9_-]{22}")
                || !token.matches("[0-9]{13}[.][A-Za-z0-9_-]{22}[.][A-Za-z0-9_-]{43}")) return;
        choices = digits;
        numberTopic = "realtime:zilmivo-v2-" + session;
        lookupTopic = "realtime:zilmivo-lookup-" + channel;
        ticket = token;
    }

    void connect(String endpoint, String publishable) throws Exception {
        if (!endpoint.matches("wss://[a-z0-9]+\\.supabase\\.co/realtime/v1/websocket") ||
                !publishable.matches("sb_publishable_[a-zA-Z0-9_-]+")) throw new IOException();
        if (closing || closed) return;
        // Bind the QR to this phone's ephemeral key before anyone can join.
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        mine = generator.generateKeyPair();
        byte[] encoded = mine.getPublic().getEncoded();
        publicKey = Base64.getEncoder().encodeToString(encoded);
        fingerprint = Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(encoded));
        socket = new WebSocketClient(new URI(endpoint + "?apikey=" + publishable + "&vsn=1.0.0")) {
            @Override public void onOpen(ServerHandshake handshake) {
                enqueue(() -> {
                    try {
                        JSONObject config = new JSONObject("{\"broadcast\":{\"ack\":false,\"self\":false},\"presence\":{\"enabled\":false},\"postgres_changes\":[],\"private\":false}");
                        JSONObject join = new JSONObject().put("config", config);
                        emit("phx_join", join);
                        if (lookupTopic != null) {
                            emitTo(numberTopic, "phx_join", join);
                            emitTo(lookupTopic, "phx_join", join);
                        }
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
        emitTo(topic, event, payload);
    }
    private void emitTo(String destination, String event, JSONObject payload) throws Exception {
        if (closed) return;
        socket.send(new JSONObject().put("topic", event.equals("heartbeat") ? "phoenix" : destination)
            .put("event", event).put("payload", payload).put("ref", String.valueOf(++ref)).toString());
    }
    private void publish(String kind, JSONObject data) throws Exception {
        emit("broadcast", new JSONObject().put("type","broadcast").put("event",kind).put("payload",data));
    }
    private void handle(String raw) {
        try {
            JSONObject message = new JSONObject(raw);
            String source = message.optString("topic");
            if (closing || closed || (peer != null && !topic.equals(source))) return;
            if (!source.equals(qrTopic) && !source.equals(numberTopic) && !source.equals(lookupTopic)) return;
            JSONObject body = message.getJSONObject("payload");
            if (message.optString("event").equals("phx_reply")) {
                if (source.equals(numberTopic)) { numberJoined = "ok".equals(body.optString("status")); return; }
                if (source.equals(lookupTopic)) { lookupJoined = "ok".equals(body.optString("status")); return; }
                if (!"ok".equals(body.optString("status"))) { failed(); return; }
                if (!joined) {
                    start = System.nanoTime();
                    invite = room + "." + (System.currentTimeMillis() + PAIRING_SECONDS * 1000L) + "." + fingerprint;
                    joined = true;
                }
                return;
            }
            if (!joined || expired() || !"broadcast".equals(message.optString("event"))) return;
            JSONObject data = body.getJSONObject("payload");
            String kind = body.getString("event");
            if (source.equals(lookupTopic)) {
                String probe = data.optString("probe");
                long now = System.nanoTime();
                if (peer != null || !numberJoined || !lookupJoined || !kind.equals("find")
                        || !probe.matches("[a-f0-9-]{36}") || now - lastProbe < 250_000_000L) return;
                lastProbe = now;
                // Only the temporary lookup ticket and public fingerprint travel here.
                // The QR invitation and all video stay on separate channels.
                JSONObject answer = new JSONObject().put("probe", probe).put("ticket", ticket)
                    .put("fingerprint", fingerprint).put("expiresAt", Long.parseLong(invite.split("[.]")[1]));
                emitTo(lookupTopic, "broadcast", new JSONObject().put("type","broadcast")
                    .put("event", "found").put("payload", answer));
                return;
            }
            if (kind.equals("knock") && !approved) {
                String viewer = data.getString("key");
                if (peer == null) {
                    topic = source;
                    numeric = source.equals(numberTopic);
                    exchange(viewer);
                }
                if (viewer.equals(peer)) publish("hello", new JSONObject().put("key", publicKey)
                        .put("to", viewer).put("numberMatch", true));
            } else if (kind.equals("control") && receiveKey != null) {
                String control = open(data.getString("packet"));
                if ("stop".equals(control)) { failed(); return; }
                if ("video".equals(control)) wantsVideo = true;
                if (isPaired() && wantsVideo && receiveVideo != null) {
                    if ("playing".equals(control)) playing = true;
                    if ("fallback".equals(control)) { playing = false; previous = null; }
                    if ("playing".equals(control) || "fallback".equals(control) || control.startsWith("{"))
                        receiveVideo.accept(control);
                }
                if ("ready".equals(control)) {
                    lastContact = System.nanoTime();
                    if (!ready) push(("choices:" + choices).getBytes(UTF_8));
                    ready = true;
                } else if (!closing && !approved && ready && selected == 0 && !expired()
                        && control.startsWith("pick:") && control.length() == 6
                        && choices.indexOf(control.charAt(5)) >= 0) {
                    // One selection per session. Only a local tap can start capture.
                    selected = control.charAt(5);
                    push(("picked:" + selected).getBytes(UTF_8));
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
        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(mine.getPrivate());
        agreement.doPhase(peerKey, true);
        Mac extract = Mac.getInstance("HmacSHA256");
        extract.init(new SecretKeySpec(topic.getBytes(UTF_8), "HmacSHA256"));
        byte[] prk = extract.doFinal(agreement.generateSecret());
        sendKey = derive(prk, "screen");
        receiveKey = derive(prk, "control");
        int digits = ByteBuffer.wrap(derive(prk,"compare")).getInt() & 0x7fffffff;
        mine = null;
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
    void choose(char digit) {
        if (!canChoose()) return;
        enqueue(() -> {
            if (!canChoose() || number == null) return;
            if (System.nanoTime() - lastContact > 12_000_000_000L) { failed(); return; }
            if (digit != selected) {
                mismatched = true;
                failed();
                return;
            }
            approved = true;
            onPair.run();
        });
    }

    private void pulse() {
        try {
            if (expired()) { failed(); return; }
            if (socket == null || !socket.isOpen()) return;
            if (++tick % 15 == 0) emit("heartbeat", new JSONObject());
            if (!isPaired() || socket.hasBufferedData()) return;
            byte[] current = latest;
            if (!playing && current != null && (tick-lastImage >= 8 || !Arrays.equals(previous,current))) {
                push(current);
                previous = current;
                lastImage = tick;
            } else push("live".getBytes(UTF_8));
        } catch (Exception error) { failed(); }
    }
    public synchronized void close() {
        if (closing || closed) return;
        closing = true;
        latest = null;
        enqueue(() -> {
            try { if (sendKey != null && socket != null && socket.isOpen())
                push((mismatched ? "mismatch" : "stop").getBytes(UTF_8)); }
            catch (Exception ignored) {}
            closed = true;
            if (socket != null) socket.close();
            previous = null;
            receiveVideo = null;
            mine = null;
            invite = null;
            sendKey = receiveKey = null;
            loop.shutdownNow();
        });
    }
}
