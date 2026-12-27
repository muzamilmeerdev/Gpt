package app.zilmivo.screen;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.media.projection.MediaProjectionManager;
import android.os.*;
import android.view.*;
import android.widget.*;

public final class MainActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private LinearLayout body;
    private TextView title, info, code, note;
    private Button action;
    private boolean waiting;
    private long startingUntil;
    private int dp(int units) { return Math.round(units * getResources().getDisplayMetrics().density); }

    private TextView text(int size, boolean bold, int color, int margin) {
        TextView label = new TextView(this);
        label.setTextSize(size);
        label.setTextColor(color);
        if (bold) label.setTypeface(Typeface.DEFAULT_BOLD);
        label.setLineSpacing(dp(3), 1);
        label.setPadding(0, dp(margin), 0, 0);
        body.addView(label);
        return label;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView page = new ScrollView(this);
        page.setBackgroundColor(0xff101725);
        page.setFillViewport(true);
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setGravity(Gravity.CENTER_VERTICAL);
        body.setPadding(dp(28), dp(60), dp(28), dp(52));
        page.addView(body);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.orb);
        body.addView(logo, dp(72), dp(72));
        text(17, true, 0xff94c7ff, 18).setText("Zilmivo Screen");
        title = text(30, true, Color.WHITE, 14);
        info = text(17, false, 0xffd6deed, 16);
        code = text(36, true, 0xffaadcff, 18);
        code.setLetterSpacing(.07f);
        action = new Button(this);
        action.setAllCaps(false);
        action.setTextSize(17);
        action.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(26);
        action.setMinHeight(dp(56));
        body.addView(action, params);
        note = text(14, false, 0xffb5c4d9, 18);
        action.setOnClickListener(v -> {
            if (ScreenService.active != null) {
                stopService(new Intent(this, ScreenService.class));
            } else if (!waiting) {
                waiting = true;
                action.setEnabled(false);
                ScreenService.message = "";
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 10);
                } else chooseScreen();
            }
        });
        setContentView(page);
    }

    private void chooseScreen() {
        try {
            startActivityForResult(getSystemService(MediaProjectionManager.class).createScreenCaptureIntent(), 11);
        } catch (RuntimeException error) {
            waiting = false;
            ScreenService.message = "Screen capture isn’t available on this device.";
        }
    }
    @Override public void onRequestPermissionsResult(int id, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(id, permissions, results);
        if (id == 10) chooseScreen();
    }
    @Override protected void onActivityResult(int id, int result, Intent data) {
        super.onActivityResult(id, result, data);
        if (id != 11) return;
        waiting = false;
        if (result == RESULT_OK && data != null) {
            try {
                startingUntil = SystemClock.elapsedRealtime() + 3000;
                startForegroundService(new Intent(this, ScreenService.class).putExtra("permission", data));
            } catch (RuntimeException error) {
                startingUntil = 0;
                ScreenService.message = "Open this app and try sharing again.";
            }
        } else ScreenService.message = "Sharing cancelled. Nothing was sent.";
    }

    private String previous;
    private final Runnable refresh = new Runnable() {
        public void run() {
            LocalBridge session = ScreenService.active;
            boolean active = session != null;
            boolean starting = !active && startingUntil > SystemClock.elapsedRealtime();
            if (active) startingUntil = 0;
            String pin = active ? session.code() : null;
            String state = active + "/" + pin + "/" + starting + "/" + waiting + ScreenService.message;
            if (!state.equals(previous)) {
                previous = state;
                code.setVisibility(pin != null ? View.VISIBLE : View.GONE);
                code.setText(pin != null ? pin.substring(0,4) + " " + pin.substring(4) : "");
                if (!active) {
                    title.setText("Share with Chrome");
                    info.setText("Choose one app if Android offers it. Hide private messages, passwords and codes first. Your preview stays on this phone. Asking a question or enabling Auto guide sends images to Groq.");
                    note.setText(ScreenService.message.isEmpty()
                        ? "Allow notifications to see a Stop button while sharing. You can always stop from this app. No microphone access is needed."
                        : ScreenService.message);
                } else if (pin != null) {
                    title.setText("Connect this phone");
                    info.setText("Return to Zilmivo Live in Chrome. Tap Android screen and enter this code within 2 minutes. Only enter it on muzamil-chat.vercel.app.");
                    note.setText("Waiting for Chrome. No preview is sent before pairing. Keep this app open in the background.");
                } else {
                    title.setText("Sharing with Chrome");
                    info.setText("Use Zilmivo Live in Chrome. For continuous guidance, open Chrome and the app you selected in split screen.");
                    note.setText("Sharing stops when you lock your phone, after 1 minute disconnected or after 10 minutes in total.");
                }
                action.setText(active ? "Stop sharing" : starting ? "Starting…" : "Choose screen");
                action.setEnabled(active || (!waiting && !starting));
                GradientDrawable bg = new GradientDrawable();
                bg.setColor(active ? 0xffb83248 : 0xff315ad4);
                bg.setCornerRadius(dp(16));
                action.setBackground(bg);
            }
            handler.postDelayed(this, 500);
        }
    };
    @Override protected void onResume() { super.onResume(); refresh.run(); }
    @Override protected void onPause() { handler.removeCallbacks(refresh); super.onPause(); }
}
