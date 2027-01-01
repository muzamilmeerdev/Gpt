package app.zilmivo.screen;

import java.util.ArrayList;
import static app.zilmivo.screen.AppSession.State.*;

public final class AppSessionTest {
    public static void main(String[] args) {
        ArrayList<String> out = new ArrayList<>();
        AppSession a = new AppSession(out::add, () -> {});
        a.decide(true, 100);
        a.receive("app:steps", 200);
        assert a.state() == VIEW && a.snapshot() == null;
        a.receive("app:request", 500);
        a.receive("app:allow", 600);
        a.receive("app:active", 700);
        assert a.state() == ASKED && !a.apply("help");
        a.decide(false, 800);
        a.receive("app:request", 900);
        a.decide(true, 1000);
        assert a.state() == DENIED;
        a = new AppSession(out::add, () -> {});
        a.receive("app:request", 1000);
        a.receive("app:request", 45000);
        a.decide(true, 46000);
        assert a.state() == OFF;
        a = new AppSession(out::add, () -> {});
        a.receive("app:request", 1000);
        a.decide(true, 2000);
        assert a.active() && a.snapshot().optString("tab").equals("session");
        assert !a.apply("add:wrong tab") && !a.apply("open") && !a.apply("allow");
        a.receive("app:steps", 2200);
        assert !a.apply("check:0") && !a.apply("add:") && !a.apply("add:" + "x".repeat(121));
        assert !a.apply("add:abc\ndef");
        for (int i = 0; i < 8; i++) {
            a.receive("app:add:Step " + i, 2300 + 100 * i);
        }
        assert !a.apply("add:too many") && !a.apply("check:8");
        assert a.snapshot().optJSONArray("steps").length() == 8;
        assert a.apply("check:0") && a.snapshot().optInt("done") == 1;
        assert a.apply("help") && a.apply("down") && a.snapshot().optInt("position") == 25;
        assert a.apply("size") && a.snapshot().optBoolean("large");
        a.close();
        a.receive("app:steps", 5100);
        a.receive("app:request", 5200);
        a.decide(true, 5300);
        assert a.state() == OFF && a.snapshot() == null && !a.apply("down");
        a = new AppSession(out::add, () -> {});
        a.receive("app:request", 1000);
        a.decide(true, 1100);
        assert a.snapshot().optJSONArray("steps").length() == 0;
        a.check(1200, false);
        assert a.state() == OFF && !a.apply("steps");
        System.out.println("PASS local approval, denial, timeout, bounded panel actions, Stop, fresh pair and lost connection");
    }
}
