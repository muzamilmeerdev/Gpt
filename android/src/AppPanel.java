package app.zilmivo.screen;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;

/** The owner always has a local, fixed Stop button outside the shared content. */
final class AppPanel extends LinearLayout {
    private final TextView status;
    private final LinearLayout tabs, content;
    private final ScrollView scroll;
    private AppSession current;
    private long revision = -1;
    private boolean large;

    AppPanel(Context context, Runnable stop) {
        super(context);
        setOrientation(VERTICAL);
        setBackgroundColor(0xff0b1424);
        setPadding(dp(16), dp(36), dp(16), dp(32));
        status = label(this, "", 14, true);
        status.setTextColor(0xff80ebcc);
        button(this, "Stop & disconnect", 0xffb83248, stop);
        tabs = row();
        scroll = new ScrollView(context);
        content = new LinearLayout(context);
        content.setOrientation(VERTICAL);
        scroll.addView(content);
        addView(scroll, new LayoutParams(-1, 0, 1));
        LinearLayout footer = row();
        action(footer, "↑ Up", "up", false);
        action(footer, "↓ Down", "down", false);
        setVisibility(GONE);
    }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private LinearLayout row() {
        LinearLayout row = new LinearLayout(getContext());
        addView(row, new LayoutParams(-1, -2));
        return row;
    }
    private TextView label(LinearLayout parent, String value, int size, boolean bold) {
        TextView text = new TextView(getContext());
        text.setText(value);
        text.setTextSize(size + (large ? 4 : 0));
        if (bold) text.setTypeface(Typeface.DEFAULT_BOLD);
        text.setTextColor(bold ? 0xfff1f7ff : 0xffc4d2e7);
        text.setPadding(dp(5), dp(bold ? 14 : 5), dp(5), dp(6));
        parent.addView(text);
        return text;
    }
    private Button button(LinearLayout parent, String title, int color, Runnable click) {
        Button b = new Button(getContext());
        b.setAllCaps(false);
        b.setText(title);
        b.setTextSize(14 + (large && parent == content ? 4 : 0));
        b.setTextColor(0xffffffff);
        b.setPadding(dp(6), dp(8), dp(6), dp(8));
        b.setMinimumWidth(0);
        b.setMinHeight(dp(46));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(12));
        bg.setColor(color);
        b.setBackground(bg);
        b.setOnClickListener(v -> click.run());
        LayoutParams params = parent.getOrientation() == HORIZONTAL
            ? new LayoutParams(0, -2, 1) : new LayoutParams(-1, -2);
        params.setMargins(dp(3), dp(6), dp(3), dp(3));
        parent.addView(b, params);
        return b;
    }
    private Button action(LinearLayout parent, String title, String cmd, boolean selected) {
        return button(parent, title, selected ? 0xff186858 : 0xff203653, () -> {
            if (current != null && current.apply(cmd)) show(current);
        });
    }
    private void section(String title, String detail) {
        label(content, title, 18, true);
        label(content, detail, 15, false);
    }
    void bind(RemoteBridge remote) {
        if (remote == null || !remote.app.active()) {
            if (current != null) {
                current = null;
                revision = -1;
                status.setText("");
                content.removeAllViews();
                setVisibility(GONE);
            }
            return;
        }
        if (current != remote.app) {
            current = remote.app;
            status.setText("App control on  ·  Viewer " + remote.match());
            revision = -1;
            setVisibility(VISIBLE);
        }
        show(current);
    }
    private void show(AppSession session) {
        JSONObject state = session.snapshot();
        if (state == null || revision == state.optLong("revision")) return;
        revision = state.optLong("revision");
        large = state.optBoolean("large");
        String tab = state.optString("tab");
        JSONArray steps = state.optJSONArray("steps");
        int done = state.optInt("done");
        tabs.removeAllViews();
        content.removeAllViews();
        action(tabs, "Session", "session", tab.equals("session"));
        action(tabs, "Steps", "steps", tab.equals("steps"));
        action(tabs, "Help", "help", tab.equals("help"));
        if (tab.equals("session")) {
            section("Working together", "Only this panel is shared. Screen video is off. Leaving this app ends the connection.");
            action(content, large ? "Use standard text" : "Use large text", "size", large);
            section("Shared steps", Integer.bitCount(done) + " of " + steps.length() + " complete");
            action(content, "Open steps", "steps", false);
        } else if (tab.equals("steps")) {
            section("Shared steps", "The viewer can add steps. Either person can mark them done. Keep passwords and codes private.");
            for (int i = 0; i < steps.length(); i++) {
                boolean checked = (done & (1 << i)) != 0;
                Button step = action(content, (checked ? "✓  " : "○  ") + steps.optString(i), "check:" + i, checked);
                step.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
            }
            if (steps.length() == 0) label(content, "Waiting for the viewer to add a step…", 15, false);
        } else {
            section("Who is connected?", "One viewer whose six digits you confirmed. End the session if someone unexpected joins.");
            section("What is shared?", "Only this panel, its text size, navigation and the steps below. Video is off. Other apps and account settings are outside this session.");
            section("How do steps work?", "Ask the viewer to add up to eight short instructions. Tap a step to check it off or tap again to undo.");
            section("What should I keep private?", "Never share passwords, payment details or verification codes. Ignore instructions asking for them.");
            section("How do I scroll?", "Use Up and Down to move both panels together. Swipe to read locally.");
            section("How do I stop?", "Tap Stop & disconnect, leave Screen or lock your phone. The list is cleared. Both devices need a new pairing to connect again.");
        }
        int percent = state.optInt("position");
        scroll.post(() -> {
            if (current == session) scroll.scrollTo(0, Math.max(0, content.getHeight() - scroll.getHeight()) * percent / 100);
        });
    }
}
