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
            assert b.pairingSecondsLeft() > 0 && b.pairingSecondsLeft() <= 120;
            String initialChoices = b.choices();
            assert initialChoices.matches("[0-9]{3}") && initialChoices.chars().distinct().count() == 3;
            assert !b.canChoose() && !b.isPaired();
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
            java.io.BufferedReader viewer = new java.io.BufferedReader(new java.io.InputStreamReader(System.in));
            String input = viewer.readLine();
            if (!b.match().equals(input)) throw new Exception("Different comparison numbers");
            assert !b.canChoose();
            b.choose(b.choices().charAt(0));
            System.out.println("WAITING");
            String choices = viewer.readLine();
            assert choices.equals(initialChoices) && choices.equals(b.choices());
            assert b.canChoose() && !b.isPaired();
            boolean wrong = args.length > 0 && args[0].equals("--wrong");
            b.choose(choices.charAt(wrong ? 2 : 1));
            for (int i=0; i<60 && !b.isPaired() && !b.expired(); i++) Thread.sleep(100);
            if (wrong) {
                assert b.mismatched() && !b.isPaired() && b.expired();
                b.choose(choices.charAt(1));
                assert !b.isPaired();
                return;
            }
            if (!b.isPaired()) throw new Exception("Matching number did not start sharing");
            assert b.code() == null && !b.expired();
            byte[] sample = new byte[172000];
            java.util.Arrays.fill(sample, (byte)'a');
            b.setFrame(sample);
            for (int i=0; i<80 && b.isPaired(); i++) Thread.sleep(100);
            assert !b.isPaired() && b.code() == null;
        } finally { b.close(); }
    }
}
