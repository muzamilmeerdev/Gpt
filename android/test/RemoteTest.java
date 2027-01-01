package app.zilmivo.screen;

public class RemoteTest {
    public static void main(String[] args) throws Exception {
        RemoteBridge b = new RemoteBridge(() -> {}, () -> System.out.println("ENDED"));
        b.onVideo(message -> {}); // Exercise playback and fallback signals without a camera or screen.
        try {
            b.connect(System.getenv("SUPABASE_URL").replace("https:", "wss:") + "/realtime/v1/websocket",
                    System.getenv("SUPABASE_ANON_KEY"));
            for (int i=0; i<150 && b.code()==null; i++) Thread.sleep(100);
            if (b.code()==null) throw new Exception("Room did not open");
            assert b.secondsLeft() > 0 && b.secondsLeft() <= 120;
            // Exercise the actual Android pixels instead of passing the room number to the viewer.
            PairingQr qr = new PairingQr(b.code(), 206);
            byte[] rgba = new byte[qr.pixels.length * 4];
            for (int i = 0; i < qr.pixels.length; i++) {
                rgba[i*4] = rgba[i*4+1] = rgba[i*4+2] = (byte)qr.pixels[i];
                rgba[i*4+3] = (byte)255;
            }
            System.out.println("QR " + java.util.Base64.getEncoder().encodeToString(rgba));
            for (int i=0; i<200 && b.match()==null; i++) Thread.sleep(100);
            if (b.match()==null || b.isPaired()) throw new Exception("Missing comparison or premature access");
            System.out.println("MATCH " + b.match());
            String input = new java.io.BufferedReader(new java.io.InputStreamReader(System.in)).readLine();
            if (!b.match().equals(input)) throw new Exception("Different comparison numbers");
            for (int i=0; i<60 && !b.isPaired(); i++) { b.approve(); Thread.sleep(100); }
            if (!b.isPaired()) throw new Exception("Missing ready signal");
            assert b.code() == null && b.secondsLeft() > 120 && b.secondsLeft() <= 600;
            byte[] sample = new byte[172000];
            java.util.Arrays.fill(sample, (byte)'a');
            b.setFrame(sample);
            for (int i=0; i<80 && b.isPaired(); i++) Thread.sleep(100);
            assert !b.isPaired() && b.code() == null;
        } finally { b.close(); }
    }
}
