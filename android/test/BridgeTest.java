package app.zilmivo.screen;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

/** Loopback only. Never captures a real screen. */
public class BridgeTest {
    static String call(String method, String path, String origin, String secret) throws IOException {
        return call(method, path, origin, secret, "");
    }
    static String call(String method, String path, String origin, String secret, String grant) throws IOException {
        try (Socket s = new Socket("127.0.0.1", LocalBridge.PORT)) {
            s.setSoTimeout(3500);
            String header = method + " /" + path + " HTTP/1.1\r\nHost: 127.0.0.1:" + LocalBridge.PORT
                    + "\r\nOrigin: " + origin + "\r\nX-Zilmivo-Screen: " + secret
                    + "\r\nX-Zilmivo-Voice: " + grant + "\r\nContent-Length: 0\r\n\r\n";
            s.getOutputStream().write(header.getBytes(StandardCharsets.US_ASCII));
            return new String(s.getInputStream().readAllBytes(), StandardCharsets.US_ASCII);
        }
    }
    static String post(String path, String secret) throws IOException {
        return call("POST", path, LocalBridge.ORIGIN, secret);
    }
    public static void main(String[] args) throws Exception {
        AtomicBoolean paired = new AtomicBoolean();
        AtomicBoolean stopped = new AtomicBoolean();
        try (LocalBridge b = new LocalBridge(() -> paired.set(true), () -> stopped.set(true))) {
            b.start();
            String code = b.code();
            assert code.matches("[0-9]{8}");
            assert call("POST", "pair", "https://example.org", code).isEmpty();
            assert call("OPTIONS", "pair", LocalBridge.ORIGIN, "").contains("Access-Control-Allow-Origin: " + LocalBridge.ORIGIN);
            assert post("pair", "invalid").contains("403 Forbidden");
            assert post("frame", code).contains("403 Forbidden");
            assert !paired.get();
            String token = post("pair", code).split("\r\n\r\n")[1];
            assert token.matches("[A-Za-z0-9_-]{43}");
            assert post("pair", code).contains("403 Forbidden");
            assert b.code() == null && paired.get();
            assert post("frame", token).contains("204 No Content");
            b.setFrame("synthetic-frame".getBytes(StandardCharsets.UTF_8));
            assert !post("frame", code).contains("synthetic-frame");
            String frame = post("frame", token);
            assert frame.endsWith("synthetic-frame") && frame.contains("image/jpeg") && frame.contains("no-store");
            assert post("stop", token).contains("204 No Content");
            for (int i = 0; i < 50 && !stopped.get(); i++) Thread.sleep(10);
            assert stopped.get() && b.expired() && !b.isPaired();
        }
        try (LocalBridge other = new LocalBridge(() -> {}, () -> {})) {
            other.start();
            for (int i = 0; i < 5; i++) assert post("pair", "invalid").contains("403 Forbidden");
            for (int i = 0; i < 50 && !other.expired(); i++) Thread.sleep(10);
            assert other.expired();
        }
        String sample = "1800000000000." + "a".repeat(32) + "." + "b".repeat(43);
        LocalBridge voice = new LocalBridge(true, () -> {}, () -> {});
        try (voice) {
            voice.start();
            String code = voice.code();
            assert post("pair", code).isEmpty();
            assert call("POST", "voice", "https://example.org", code, sample).isEmpty();
            assert post("voice", code).contains("403 Forbidden");
            assert !voice.isPaired();
            assert call("POST", "voice", LocalBridge.ORIGIN, code, sample).endsWith("\r\n\r\nOK");
            assert voice.isPaired() && voice.code() == null && sample.equals(voice.grant());
            assert post("frame", code).isEmpty();
            assert call("POST", "voice", LocalBridge.ORIGIN, code, sample).contains("403 Forbidden");
        }
        assert voice.grant() == null;
        System.out.println("PASS origin, CORS, single pairing, frame, stop, retry limit and isolated voice mode");
    }
}
