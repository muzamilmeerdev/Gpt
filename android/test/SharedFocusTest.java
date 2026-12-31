package app.zilmivo.screen;

import java.util.ArrayList;
import static app.zilmivo.screen.SharedFocus.State.*;

public final class SharedFocusTest {
    static final byte[] FRAME = new byte[]{1,2,3};
    static final String POINT = "focus:mark:240:780:2";

    public static void main(String[] args) {
        ArrayList<String> out = new ArrayList<>();
        SharedFocus f = new SharedFocus(out::add, () -> {});
        f.decide(true, 10);
        f.receive("focus:hello", 1000, FRAME);
        assert f.state() == VIEW && out.remove(0).equals("focus:view");
        f.receive(POINT, 1010, FRAME);
        assert f.mark() == null;
        f.receive("focus:request", 2100, FRAME);
        f.receive("focus:active", 2150, FRAME);
        f.receive(POINT, 2300, FRAME);
        assert f.state() == ASKED && f.mark() == null;
        f.decide(false, 2600);
        f.receive("focus:request", 2750, FRAME);
        f.decide(true, 2850);
        assert f.state() == DENIED && out.size() == 2 && out.get(1).equals("focus:denied");

        f = new SharedFocus(out::add, () -> {});
        f.receive("focus:request", 1000, FRAME);
        f.receive("focus:request", 44000, FRAME);
        f.decide(true, 46000);
        assert f.state() == OFF;
        f = new SharedFocus(out::add, () -> {});
        f.receive("focus:request", 1000, FRAME);
        f.check(46000, true);
        assert f.state() == OFF;

        for (String end : new String[]{"owner","viewer","disconnect"}) {
            f = new SharedFocus(out::add, () -> {});
            f.receive("focus:request", 1000, FRAME);
            f.decide(true, 1400);
            assert f.state() == ACTIVE;
            for (String invalid : new String[]{"focus:mark:1001:24:1","focus:mark:-1:56:3","focus:mark:1:4:0",
                  "focus:mark:1:1:9", "focus:mark:0:5:1\n", "focus:tap:120:180"}) {
                f.receive(invalid, 1500, FRAME);
                assert f.mark() == null;
            }
            f.receive(POINT, 1600, null);
            assert f.mark() == null;
            f.receive(POINT, 1800, FRAME);
            assert f.mark().x == 240 && f.mark().y == 780 && f.mark().zoom == 2 && f.mark().image == FRAME;
            f.receive("focus:clear", 1801, FRAME);
            assert f.mark() == null;
            f.receive(POINT, 2400, FRAME);
            if ("owner".equals(end)) f.stop();
            if ("viewer".equals(end)) f.receive("focus:stop", 2600, FRAME);
            if ("disconnect".equals(end)) f.check(2600, false);
            f.receive(POINT, 3000, FRAME);
            assert f.state() == OFF && f.mark() == null;
        }
        System.out.println("PASS view-only default, local consent, denial, expiry, bounds, owner/viewer stop, disconnect");
    }
}
