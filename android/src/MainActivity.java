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
    private ImageView pairingQr;
    private Button action, copy, approve, voiceAction, locale, discover, updates;
    private boolean resumed, checking;
    private AlertDialog updateDialog;
    private AlertDialog controlDialog;
    private RemoteBridge asking;
    private RemoteBridge privateLink;
    private boolean askingForApp;
    private ScrollView page;
    private AppPanel panel;
    private Button appOnly;
    private Button stopControl;
    private FocusPreview focusPreview;
    private long installed;
    private String version;
    private RadioGroup modes;
    private String selected = "voice", language = "Hindi";
    private final String[] labels = {"Voice assistant", "Another device", "Chrome on this phone"};
    private final String[] values = {"voice", "remote", "local"};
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

    private Button extra(String label) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextColor(0xffe8f0ff);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xff233854);
        bg.setCornerRadius(dp(13));
        button.setBackground(bg);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(12);
        body.addView(button,p);
        return button;
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putString("mode",selected);
        state.putString("language",language);
        state.putBoolean("waiting",waiting);
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) {
            selected = state.getString("mode","voice");
            language = state.getString("language","Hindi");
            waiting = state.getBoolean("waiting");
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        page = new ScrollView(this);
        page.setBackgroundColor(0xff101725);
        page.setFillViewport(true);
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setGravity(Gravity.CENTER_VERTICAL);
        body.setPadding(dp(28), dp(60), dp(28), dp(52));
        page.addView(body);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.orb);
        body.addView(logo, dp(54), dp(54));
        text(17, true, 0xff94c7ff, 18).setText(getTitle());
        title = text(27, true, Color.WHITE, 12);
        modes = new RadioGroup(this);
        body.addView(modes);
        for (int i=0; i<values.length; i++) {
            RadioButton option = new RadioButton(this);
            option.setText(labels[i]);
            option.setId(i+100);
            option.setTextSize(16);
            option.setMinHeight(dp(46));
            option.setTextColor(Color.WHITE);
            option.setButtonTintList(android.content.res.ColorStateList.valueOf(0xff88bcff));
            modes.addView(option);
            if (selected.equals(values[i])) modes.check(i+100);
        }
        modes.setOnCheckedChangeListener((group, id) -> {
            if (id >= 100 && id < 103) selected = values[id-100];
        });
        locale = extra("");
        locale.setOnClickListener(v -> {
            String[] options = {"Hindi", "English", "Urdu"};
            new AlertDialog.Builder(this).setTitle("Spoken language").setItems(options, (d, index) -> {
                language = options[index];
                locale.setText("Language · " + language);
            }).show();
        });
        info = text(16, false, 0xffd6deed, 16);
        pairingQr = new ImageView(this);
        pairingQr.setContentDescription("Screen pairing QR. The same code is below.");
        pairingQr.setVisibility(View.GONE);
        LinearLayout.LayoutParams qrLayout = new LinearLayout.LayoutParams(-2, -2);
        qrLayout.gravity = Gravity.CENTER_HORIZONTAL;
        qrLayout.topMargin = dp(16);
        body.addView(pairingQr, qrLayout);
        code = text(32, true, 0xffaadcff, 18);
        code.setLetterSpacing(.07f);
        copy = extra("Copy code");
        copy.setOnClickListener(v -> {
            ScreenChannel session = channel();
            String pin = session == null ? null : session.code();
            if (pin == null) return;
            ClipData item = ClipData.newPlainText(getTitle() + " pairing", pin);
            PersistableBundle flags = new PersistableBundle();
            flags.putBoolean("android.content.extra.IS_SENSITIVE", true);
            item.getDescription().setExtras(flags);
            getSystemService(ClipboardManager.class).setPrimaryClip(item);
            Toast.makeText(this, "Code copied", Toast.LENGTH_SHORT).show();
        });
        discover = extra("Show on my devices");
        discover.setOnClickListener(v -> {
            ScreenChannel session = ScreenService.active;
            String pin = session == null ? null : session.code();
            if (pin == null || !session.remote() || session.match() != null) return;
            String name = android.net.Uri.encode(Build.MODEL);
            Intent link = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(LocalBridge.ORIGIN + "/#screen-device-" + pin + "/" + name));
            try { startActivity(link.setPackage("com.android.chrome")); }
            catch (ActivityNotFoundException e) { Toast.makeText(this, "Enter this code on the other device instead.",Toast.LENGTH_LONG).show(); }
        });
        approve = extra("Numbers match · Allow viewer");
        approve.setOnClickListener(v -> {
            ScreenChannel s = channel();
            if (s == null || s.match() == null || !s.remote()) return;
            boolean only = s == privateLink;
            AlertDialog dialog = new AlertDialog.Builder(this).setTitle("Connect to " + s.match() + "?")
                .setMessage(only ? "Check these digits with the person you trust. They can request app control next. No screen video is shared."
                    : "Confirm this number with the person you trust. They can see the selected screen and may record it. Stop at any time from the notification.")
                .setPositiveButton("Allow", (d,which) -> {
                    if (resumed && channel() == s && !getSystemService(KeyguardManager.class).isKeyguardLocked()) s.approve();
                })
                .setNegativeButton("Cancel", null).show();
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
        });
        voiceAction = extra("");
        voiceAction.setOnClickListener(v -> {
            ScreenChannel session = ScreenService.active;
            if (session == null || !"voice".equals(ScreenService.mode)) return;
            if (session.isPaired()) startService(new Intent(this, ScreenService.class).setAction(ScreenService.ASK));
            else if (session.code() != null) {
                Intent link = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(LocalBridge.ORIGIN+"/#screen-voice-"+session.code()));
                try { startActivity(link.setPackage("com.android.chrome")); }
                catch (ActivityNotFoundException e) { Toast.makeText(this,"Open Muzamil Mir’s AI in Chrome, tap Live and enter this code.",Toast.LENGTH_LONG).show(); }
            }
        });
        stopControl = extra("Stop control · Keep sharing");
        stopControl.setVisibility(View.GONE);
        stopControl.setOnClickListener(v -> {
            ScreenChannel current = ScreenService.active;
            if (current instanceof RemoteBridge) ((RemoteBridge)current).focus.stop();
        });
        appOnly = extra("Connect app only");
        appOnly.setOnClickListener(v -> {
            if (!resumed || channel() != null || waiting || !selected.equals("remote")) return;
            ScreenService.message = "";
            privateLink = new RemoteBridge(() -> {}, () -> {}, () -> {}, true);
            privateLink.start();
            refreshNow();
        });
        action = new Button(this);
        action.setAllCaps(false);
        action.setTextSize(17);
        action.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(26);
        action.setMinHeight(dp(56));
        body.addView(action, params);
        focusPreview = new FocusPreview(this);
        LinearLayout.LayoutParams previewSize = new LinearLayout.LayoutParams(-1, dp(280));
        previewSize.topMargin = dp(18);
        body.addView(focusPreview, previewSize);
        note = text(14, false, 0xffb5c4d9, 18);
        try {
            android.content.pm.PackageInfo app = getPackageManager().getPackageInfo(getPackageName(), 0);
            installed = app.getLongVersionCode();
            version = app.versionName;
        } catch (PackageManager.NameNotFoundException impossible) { throw new IllegalStateException(impossible); }
        updates = extra("Version " + version + " · Check for updates");
        updates.setOnClickListener(v -> checkUpdates(true));
        action.setOnClickListener(v -> {
            if (channel() != null) {
                disconnect();
            } else if (!waiting) {
                waiting = true;
                action.setEnabled(false);
                ScreenService.message = "";
                java.util.List<String> permissions = new java.util.ArrayList<>();
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) permissions.add(Manifest.permission.POST_NOTIFICATIONS);
                if (selected.equals("voice") && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
                    permissions.add(Manifest.permission.RECORD_AUDIO);
                if (!permissions.isEmpty()) requestPermissions(permissions.toArray(new String[0]),10);
                else chooseScreen();
            }
        });
        FrameLayout root = new FrameLayout(this);
        root.addView(page);
        panel = new AppPanel(this, this::disconnect);
        root.addView(panel);
        setContentView(root);
    }

    private ScreenChannel channel() { return privateLink != null ? privateLink : ScreenService.active; }

    private void refreshNow() {
        handler.removeCallbacks(refresh);
        if (resumed) refresh.run();
    }

    private void disconnect() {
        ScreenChannel current = channel();
        if (current instanceof RemoteBridge) current.close();
        if (privateLink != null) privateLink = null;
        else if (current != null) stopService(new Intent(this, ScreenService.class));
        panel.bind(null);
        page.setVisibility(View.VISIBLE);
        refreshNow();
    }

    private boolean idle() {
        return resumed && !isFinishing() && !isDestroyed() && !waiting
            && startingUntil <= SystemClock.elapsedRealtime() && channel() == null;
    }

    private void checkUpdates(boolean manual) {
        if (!idle() || checking || (updateDialog != null && updateDialog.isShowing())) return;
        SharedPreferences prefs = getPreferences(MODE_PRIVATE);
        long age = System.currentTimeMillis() - prefs.getLong("checked", 0);
        if (!manual && age >= 0 && age < 21600000L) return;
        checking = true;
        updates.setEnabled(false);
        if (manual) updates.setText("Checking for updates…");
        new Thread(() -> {
            try {
                ScreenRelease release = ScreenRelease.latest();
                handler.post(() -> checked(release, manual));
            } catch (Exception error) {
                handler.post(() -> checked(null, manual));
            }
        }, "ScreenRelease").start();
    }

    private void checked(ScreenRelease release, boolean manual) {
        checking = false;
        if (isDestroyed() || isFinishing()) return;
        updates.setEnabled(true);
        updates.setText("Version " + version + " · Check for updates");
        if (!idle()) return;
        if (release == null) {
            if (manual) Toast.makeText(this, "Couldn’t check for updates. Try again when online.", Toast.LENGTH_LONG).show();
            return;
        }
        long now = System.currentTimeMillis();
        SharedPreferences prefs = getPreferences(MODE_PRIVATE);
        prefs.edit().putLong("checked", now).apply();
        if (!release.shouldOffer(installed, prefs.getInt("dismissed", 0), prefs.getLong("later", 0), now, manual)) {
            if (manual) Toast.makeText(this, "You’re up to date.", Toast.LENGTH_SHORT).show();
            return;
        }
        Runnable later = () -> prefs.edit().putInt("dismissed", release.code)
            .putLong("later", System.currentTimeMillis() + 86400000L).apply();
        updateDialog = new AlertDialog.Builder(this)
            .setTitle("Update " + getTitle() + "?")
            .setMessage("Version " + release.version + " is available. You have " + version
                + ". Open the APK from Downloads and tap Update to finish.")
            .setPositiveButton("Download update", (d, which) -> {
                if (!idle()) return;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(release.download))
                        .addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException unavailable) {
                    Toast.makeText(this, "Open muzamil-chat.vercel.app/android in your browser.", Toast.LENGTH_LONG).show();
                }
            })
            .setNegativeButton("Not now", (d, which) -> later.run())
            .setOnCancelListener(d -> later.run()).show();
    }

    private void chooseScreen() {
        if (selected.equals("voice") && (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED ||
                !getSystemService(NotificationManager.class).areNotificationsEnabled())) {
            waiting = false;
            ScreenService.message = "Voice mode needs microphone and notification permission for Ask and Pause. Allow them in Android settings.";
            return;
        }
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
                startForegroundService(new Intent(this, ScreenService.class).putExtra("permission", data)
                    .putExtra("mode",selected).putExtra("language",language));
            } catch (RuntimeException error) {
                startingUntil = 0;
                ScreenService.message = "Open this app and try sharing again.";
            }
        } else ScreenService.message = "Sharing cancelled. Nothing was sent.";
    }

    private void showPairingQr(String pin) {
        if (pin == null) {
            pairingQr.setImageDrawable(null);
            pairingQr.setVisibility(View.GONE);
            return;
        }
        int available = getResources().getDisplayMetrics().widthPixels - dp(56);
        PairingQr qr = new PairingQr(pin, Math.min(dp(206), available));
        pairingQr.setImageBitmap(Bitmap.createBitmap(qr.pixels, qr.size, qr.size, Bitmap.Config.ARGB_8888));
        pairingQr.setVisibility(View.VISIBLE);
    }

    private void answer(RemoteBridge remote, boolean app, boolean allow) {
        if (remote != channel()) return;
        boolean present = resumed && remote.present() && !getSystemService(KeyguardManager.class).isKeyguardLocked();
        if (app) remote.app.decide(allow && present, RemoteBridge.nowMs());
        else remote.focus.decide(allow && present, RemoteBridge.nowMs());
        handler.post(this::refreshNow);
    }

    private SharedFocus.State showControl(ScreenChannel session) {
        RemoteBridge remote = session instanceof RemoteBridge ? (RemoteBridge)session : null;
        SharedFocus.State state = remote == null ? SharedFocus.State.VIEW : remote.focus.state();
        boolean app = remote != null && remote.app.state() == AppSession.State.ASKED;
        boolean asked = app || state == SharedFocus.State.ASKED;
        if (controlDialog != null && (!asked || asking != remote || askingForApp != app)) {
            controlDialog.dismiss();
            controlDialog = null;
            asking = null;
        }
        if (asked && resumed && controlDialog == null && remote.present()) {
            asking = remote;
            askingForApp = app;
            controlDialog = new AlertDialog.Builder(this)
                .setTitle(app ? "Allow app control?" : "Allow shared preview control?")
                .setMessage(app ? "Viewer " + remote.match() + " can use the Screen panel’s buttons, scroll, change text size and add or check steps. "
                    + "Screen video will be off. Other apps stay private. Stop or leave Screen to disconnect and clear the steps."
                    : "Viewer " + remote.match() + " can zoom and point on the shared image for this session. "
                    + "The last marked image will appear here. They cannot operate your other apps. "
                    + "Stop control here or from the notification.")
                .setNegativeButton("Deny", (d, which) -> answer(remote, app, false))
                .setPositiveButton("Allow this session", (d, which) -> answer(remote, app, true))
                .setOnCancelListener(d -> answer(remote, app, false)).create();
            controlDialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            controlDialog.show();
            controlDialog.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
        }
        boolean granted = state == SharedFocus.State.ACTIVE;
        stopControl.setVisibility(granted ? View.VISIBLE : View.GONE);
        focusPreview.show(granted ? remote.focus.mark() : null);
        return state;
    }

    private String previous;
    private final Runnable refresh = new Runnable() {
        public void run() {
            if (privateLink != null && (privateLink.expired() || getSystemService(KeyguardManager.class).isKeyguardLocked())) {
                privateLink.close();
                privateLink = null;
                ScreenService.message = "Session ended. Connect again with a new code.";
            }
            ScreenChannel session = channel();
            boolean only = privateLink != null;
            RemoteBridge remote = session instanceof RemoteBridge ? (RemoteBridge)session : null;
            panel.bind(remote);
            page.setVisibility(panel.getVisibility() == View.VISIBLE ? View.GONE : View.VISIBLE);
            boolean active = session != null;
            boolean starting = !active && startingUntil > SystemClock.elapsedRealtime();
            if (active) startingUntil = 0;
            String pin = active ? session.code() : null;
            String check = active && !session.isPaired() ? session.match() : null;
            boolean voice = active && !only && "voice".equals(ScreenService.mode);
            SharedFocus.State control = showControl(session);
            String state = active + "/" + pin + "/" + starting + "/" + waiting + ScreenService.message + selected + check + ScreenService.voiceInfo + ScreenService.speaking + control + (remote == null ? "" : remote.app.state());
            if (!state.equals(previous)) {
                previous = state;
                code.setVisibility(pin != null || check != null ? View.VISIBLE : View.GONE);
                code.setText(check != null ? check : pin != null ? pin.substring(0,4) + " " + pin.substring(4) : "");
                copy.setVisibility(pin != null && check == null ? View.VISIBLE : View.GONE);
                boolean waitingForViewer = pin != null && check == null && session.remote();
                showPairingQr(waitingForViewer ? pin : null);
                code.setGravity(waitingForViewer ? Gravity.CENTER : Gravity.START);
                discover.setVisibility(waitingForViewer && !only ? View.VISIBLE : View.GONE);
                appOnly.setVisibility(!active && !starting && !waiting && selected.equals("remote") ? View.VISIBLE : View.GONE);
                approve.setVisibility(check != null ? View.VISIBLE : View.GONE);
                voiceAction.setVisibility(voice ? View.VISIBLE : View.GONE);
                voiceAction.setText(pin != null ? "Enable in Chrome" : ScreenService.speaking ? "Pause voice" : "Ask by voice");
                modes.setVisibility(active ? View.GONE : View.VISIBLE);
                updates.setVisibility(active || starting || waiting ? View.GONE : View.VISIBLE);
                locale.setVisibility(!active && selected.equals("voice") ? View.VISIBLE : View.GONE);
                locale.setText("Language · " + language);
                if (!active) {
                    title.setText("How can I help?");
                    info.setText(selected.equals("voice") ? "Ask from the notification while using other apps. Each question sends one screen image and the transcript to Groq. Android speech services may process your audio online."
                      : selected.equals("remote") ? "Connect app only for shared steps and controls without screen video. Choose screen to share video instead. The viewer may see your IP and save what you show."
                      : "Show the screen in Chrome on this phone. Use split screen with the selected app.");
                    note.setText(ScreenService.message.isEmpty()
                        ? "Hide private messages, passwords and codes. You can stop here or from the notification at any time."
                        : ScreenService.message);
                } else if (check != null) {
                    title.setText("Check the number");
                    info.setText("Confirm this 6-digit number on the viewer’s screen. If it differs or you don’t know them, stop sharing.");
                    note.setText("No screen image is sent until you approve.");
                } else if (only) {
                    title.setText(session.isPaired() ? "Connected · " + session.match() : pin == null ? "Connecting…" : "App only");
                    info.setText(!session.isPaired() ? "On the other device, open Live → Android screen → Another device. Scan this QR or enter the code."
                        : privateLink.app.busy() || privateLink.app.state() == AppSession.State.VIEW ? "Video is off. The viewer can request control of the Screen panel."
                        : "App control was not granted. Disconnect and use a new code to try again.");
                    note.setText("Stay in Screen. Leaving this app ends the connection.");
                } else if (voice) {
                    title.setText(pin == null ? "Voice assistant" : "Enable voice");
                    info.setText(pin == null ? ScreenService.voiceInfo : "Tap Enable in Chrome. Sign in and confirm on this phone. You can then leave Chrome in Recents.");
                    note.setText("Ask from the notification. Voice pauses after silence, three answers or one minute. Tap Ask again to resume.");
                } else if (session.remote()) {
                    title.setText(session.isPaired() ? "Sharing with " + session.match() : pin == null ? "Connecting…" : "Connect a viewer");
                    info.setText(control == SharedFocus.State.ACTIVE ? "Preview control is on. The viewer can zoom and mark a shared image. Return here to see their last point."
                        : session.isPaired() ? "View only. Return here to review requests for pointing or app control."
                        : "On the other device, open Live → Android screen → Another device. Tap Scan QR or enter the 8 digits.");
                    note.setText(session.isPaired() ? "Sharing stops on lock, disconnect or after 10 minutes." : "Only show the QR or code to your intended viewer. Both expire after 2 minutes.");
                } else if (pin != null) {
                    title.setText("Connect this phone");
                    info.setText("Open Muzamil Mir’s AI in Chrome. Tap Live → Android screen and enter this code within 2 minutes. Only enter it on muzamil-chat.vercel.app.");
                    note.setText("Waiting for Chrome. No preview is sent before pairing. Keep this app open in the background.");
                } else {
                    title.setText("Sharing with Chrome");
                    info.setText("Use Live in Muzamil Mir’s AI. For continuous guidance, open Chrome and the app you selected in split screen.");
                    note.setText("Sharing stops when you lock your phone, after 1 minute disconnected or after 10 minutes in total.");
                }
                action.setText(only ? "Disconnect" : active ? "Stop sharing" : starting ? "Starting…" : "Choose screen");
                action.setEnabled(active || (!waiting && !starting));
                GradientDrawable bg = new GradientDrawable();
                bg.setColor(active ? 0xffb83248 : 0xff315ad4);
                bg.setCornerRadius(dp(16));
                action.setBackground(bg);
            }
            handler.postDelayed(this, 500);
        }
    };
    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        refresh.run();
        checkUpdates(false);
    }
    @Override protected void onPause() {
        resumed = false;
        ScreenChannel current = channel();
        if (privateLink != null || (current instanceof RemoteBridge && ((RemoteBridge)current).app.active())) disconnect();
        handler.removeCallbacks(refresh);
        focusPreview.show(null);
        if (controlDialog != null) {
            controlDialog.dismiss();
            controlDialog = null;
            asking = null;
        }
        super.onPause();
    }
    @Override protected void onDestroy() {
        if (controlDialog != null) controlDialog.dismiss();
        if (updateDialog != null) updateDialog.dismiss();
        super.onDestroy();
    }
}
