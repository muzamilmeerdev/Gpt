package app.zilmivo.screen;

import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Per-pair permission for the shared preview only. No OS input or other app access. */
final class SharedFocus {
    enum State { VIEW, ASKED, ACTIVE, DENIED, OFF }
    static final class Mark {
        final int x, y, zoom;
        final byte[] image;
        Mark(int x, int y, int zoom, byte[] image) {
            this.x = x; this.y = y; this.zoom = zoom; this.image = image;
        }
    }

    private static final Pattern MARK = Pattern.compile("focus:mark:([0-9]{1,4}):([0-9]{1,4}):([123])");
    private final Consumer<String> reply;
    private final Runnable changed;
    private volatile State state = State.VIEW;
    private volatile Mark mark;
    private long requested, lastAction, lastHello;

    SharedFocus(Consumer<String> reply, Runnable changed) {
        this.reply = reply;
        this.changed = changed;
    }
    State state() { return state; }
    Mark mark() { return mark; }

    private void report() {
        reply.accept("focus:" + state.name().toLowerCase(java.util.Locale.ROOT));
    }
    private void update(State next) {
        state = next;
        mark = null;
        report();
        changed.run();
    }
    // Only the phone UI can grant permission. A declined or ended grant is final for this pairing.
    synchronized void decide(boolean allow, long now) {
        if (state != State.ASKED) return;
        if (now - requested >= 45000) { update(State.OFF); return; }
        update(allow ? State.ACTIVE : State.DENIED);
    }
    synchronized void stop() {
        if (state == State.ASKED || state == State.ACTIVE) update(State.OFF);
    }
    synchronized void check(long now, boolean connected) {
        if (!connected || state == State.ASKED && now - requested >= 45000) stop();
    }
    synchronized void receive(String input, long now, byte[] frame) {
        if (state == State.ASKED && now - requested >= 45000) stop();
        if (input.equals("focus:hello")) {
            if (lastHello == 0 || now - lastHello >= 1000) { lastHello = now; report(); }
        } else if (input.equals("focus:request") && state == State.VIEW) {
            requested = now;
            update(State.ASKED);
        } else if (input.equals("focus:stop")) {
            stop();
        } else if (state == State.ACTIVE && input.equals("focus:clear")) {
            if (mark != null) {
                mark = null;
                changed.run();
            }
        } else if (state == State.ACTIVE && now - lastAction >= 80) {
            Matcher match = MARK.matcher(input);
            if (!match.matches() || frame == null || frame.length > 172000) return;
            int x = Integer.parseInt(match.group(1)), y = Integer.parseInt(match.group(2));
            if (x > 1000 || y > 1000) return;
            lastAction = now;
            mark = new Mark(x, y, Integer.parseInt(match.group(3)), frame);
            changed.run();
        }
    }
}
