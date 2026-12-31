package app.zilmivo.screen;

public class RemoteTest {
    public static void main(String[] args) throws Exception {
        RemoteBridge b = new RemoteBridge(() -> {}, () -> System.out.println("ENDED"));
        try {
            b.connect(System.getenv("SUPABASE_URL").replace("https:", "wss:") + "/realtime/v1/websocket",
                    System.getenv("SUPABASE_ANON_KEY"));
            for (int i=0; i<150 && b.code()==null; i++) Thread.sleep(100);
            if (b.code()==null) throw new Exception("Room did not open");
            System.out.println("ROOM " + b.code());
            for (int i=0; i<200 && b.match()==null; i++) Thread.sleep(100);
            if (b.match()==null || b.isPaired()) throw new Exception("Missing comparison or premature access");
            System.out.println("MATCH " + b.match());
            String input = new java.io.BufferedReader(new java.io.InputStreamReader(System.in)).readLine();
            if (!b.match().equals(input)) throw new Exception("Different comparison numbers");
            for (int i=0; i<60 && !b.isPaired(); i++) { b.approve(); Thread.sleep(100); }
            if (!b.isPaired()) throw new Exception("Missing ready signal");
            byte[] sample = new byte[172000];
            java.util.Arrays.fill(sample, (byte)'a');
            b.setFrame(sample);
            Thread.sleep(5000);
        } finally { b.close(); }
    }
}
