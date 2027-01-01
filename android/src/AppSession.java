package app.zilmivo.screen;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Locale;
import java.util.function.Consumer;

/** A single, foreground-only grant. Its entire command surface is this in-memory panel. */
final class AppSession {
    enum State { VIEW, ASKED, ACTIVE, DENIED, OFF }
    private final Consumer<String> reply;
    private final Runnable changed;
    private final ArrayList<String> steps = new ArrayList<>();
    private volatile State state = State.VIEW;
    private String tab = "session";
    private boolean large;
    private int done, position;
    private long requested, lastHello, lastAction, revision;

    AppSession(Consumer<String> reply, Runnable changed) {
        this.reply = reply;
        this.changed = changed;
    }
    State state() { return state; }
    boolean active() { return state == State.ACTIVE; }
    boolean busy() { return active() || state == State.ASKED; }

    synchronized JSONObject snapshot() {
        if (!active()) return null;
        try {
            return new JSONObject().put("tab", tab).put("large", large).put("done", done)
                .put("steps", new JSONArray(steps)).put("position", position).put("revision", revision);
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }
    private void report() {
        reply.accept(active() ? "panel:" + snapshot() : "app:" + state.name().toLowerCase(Locale.ROOT));
    }
    private void update(State next) {
        state = next;
        report();
        changed.run();
    }
    // Called only by the local permission dialog. No wire command can approve a request.
    synchronized void decide(boolean allow, long now) {
        if (state != State.ASKED) return;
        if (now - requested >= 45000) { close(); return; }
        update(allow ? State.ACTIVE : State.DENIED);
    }
    synchronized void close() {
        if (state == State.OFF) return;
        state = State.OFF;
        steps.clear();
        done = position = 0;
        large = false;
        tab = "session";
        report();
        changed.run();
    }
    synchronized void check(long now, boolean present) {
        if (busy() && (!present || state == State.ASKED && now - requested >= 45000)) close();
    }
    synchronized void receive(String input, long now) {
        if (!input.startsWith("app:") || input.length() > 132) return;
        check(now, true);
        String action = input.substring(4);
        if (action.equals("hello")) {
            if (lastHello == 0 || now - lastHello >= 1000) { lastHello = now; report(); }
        } else if (action.equals("request") && state == State.VIEW) {
            requested = now;
            update(State.ASKED);
        } else if (active() && now - lastAction >= 50 && apply(action)) {
            lastAction = now;
        }
    }
    synchronized boolean apply(String action) {
        if (!active()) return false;
        switch (action) {
            case "session": case "steps": case "help":
                tab = action;
                position = 0;
                break;
            case "size":
                large = !large;
                break;
            case "up": case "down":
                position = Math.max(0, Math.min(100, position + (action.equals("up") ? -25 : 25)));
                break;
            default:
                if (!tab.equals("steps")) return false;
                if (action.startsWith("add:") && steps.size() < 8) {
                    String step = action.substring(4).trim();
                    if (step.isEmpty() || step.length() > 120 || step.matches("(?s).*[\\p{Cc}\\p{Cf}].*")) return false;
                    steps.add(step);
                    position = 100;
                } else if (action.matches("check:[0-7]")) {
                    int index = action.charAt(6) - '0';
                    if (index >= steps.size()) return false;
                    done ^= 1 << index;
                } else return false;
        }
        revision++;
        report();
        return true;
    }
}
