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
    private TextView title, info, code, note, connectionStatus;
    private ImageView pairingQr;
    private Button action, copy, voiceAction, more, download, share;
    private LinearLayout numberRow, qrActions;
    private Button shareLink;
    private Switch deviceAudio;
    private TextView audioHint;
    private boolean requestPlayback;
    private final QrDownload qrDownload = new QrDownload();
    private boolean resumed, checking;
    private AlertDialog updateDialog;
    private long installed;
    private String version;
    private String selected = "remote", language = "Hindi";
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
        return extra(label, body);
    }

    private Button extra(String label, LinearLayout parent) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextColor(0xffe8f0ff);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xff233854);
        bg.setCornerRadius(dp(13));
        button.setBackground(bg);
        LinearLayout.LayoutParams p = parent == body ? new LinearLayout.LayoutParams(-1, -2)
            : new LinearLayout.LayoutParams(0, -2, 1);
        if (parent != body && parent.getChildCount() > 0) p.setMarginStart(dp(10));
        p.topMargin = dp(12);
        parent.addView(button,p);
        return button;
    }

    private void showNumbers(RemoteBridge remote, boolean enabled) {
        numberRow.removeAllViews();
        numberRow.setVisibility(remote == null ? View.GONE : View.VISIBLE);
        if (remote == null) return;
        int size = Math.min(dp(72), (getResources().getDisplayMetrics().widthPixels - dp(88)) / 3);
        for (char digit : remote.choices().toCharArray()) {
            Button button = new Button(this);
            button.setText(String.valueOf(digit));
            button.setTextSize(26);
            button.setTypeface(Typeface.DEFAULT_BOLD);
            button.setTextColor(Color.WHITE);
            button.setPadding(0, 0, 0, 0);
            button.setFilterTouchesWhenObscured(true);
            button.setEnabled(enabled);
            button.setContentDescription(enabled ? "Share screen if the viewer chose " + digit : "Waiting for viewer, " + digit);
            GradientDrawable circle = new GradientDrawable();
            circle.setShape(GradientDrawable.OVAL);
            circle.setStroke(dp(2), enabled ? 0xff83b4ff : 0xff657eaa);
            circle.setColor(enabled ? 0xff244880 : 0xff1a2a42);
            button.setBackground(new android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(0x55ffffff), circle, null));
            button.setOnClickListener(v -> {
                if (!resumed || ScreenService.active != remote || !remote.canChoose()
                        || getSystemService(KeyguardManager.class).isKeyguardLocked()) return;
                for (int i = 0; i < numberRow.getChildCount(); i++) numberRow.getChildAt(i).setEnabled(false);
                remote.choose(digit);
            });
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(size, size);
            if (numberRow.getChildCount() > 0) p.setMarginStart(dp(16));
            numberRow.addView(button, p);
        }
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
            selected = state.getString("mode","remote");
            language = state.getString("language","Hindi");
            waiting = state.getBoolean("waiting");
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView page = new ScrollView(this);
        page.setBackgroundColor(0xff101725);
        page.setFillViewport(true);
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setGravity(Gravity.CENTER_VERTICAL);
        body.setPadding(dp(28), dp(60), dp(28), dp(52));
        page.addView(body);
        LinearLayout heading = new LinearLayout(this);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        body.addView(heading, -1, -2);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.orb);
        heading.addView(logo, dp(42), dp(42));
        TextView brand = new TextView(this);
        brand.setText(getTitle());
        brand.setTextSize(16);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        brand.setTextColor(0xffc7deff);
        brand.setPadding(dp(12), 0, 0, 0);
        heading.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
        more = new Button(this, null, android.R.attr.borderlessButtonStyle);
        more.setText("⋮");
        more.setTextSize(24);
        more.setTextColor(0xffc7deff);
        more.setPadding(0, 0, 0, 0);
        more.setContentDescription("More options");
        more.setOnClickListener(v -> showMore());
        heading.addView(more, dp(48), dp(48));
        title = text(27, true, Color.WHITE, 28);
        info = text(16, false, 0xffd6deed, 16);
        pairingQr = new ImageView(this);
        pairingQr.setContentDescription("Scan this QR to request screen sharing");
        pairingQr.setVisibility(View.GONE);
        LinearLayout.LayoutParams qrLayout = new LinearLayout.LayoutParams(-2, -2);
        qrLayout.gravity = Gravity.CENTER_HORIZONTAL;
        qrLayout.topMargin = dp(16);
        body.addView(pairingQr, qrLayout);
        code = text(32, true, 0xffaadcff, 18);
        code.setLetterSpacing(.07f);
        numberRow = new LinearLayout(this);
        numberRow.setGravity(Gravity.CENTER);
        numberRow.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        numberRow.setPadding(0, dp(16), 0, dp(8));
        numberRow.setVisibility(View.GONE);
        body.addView(numberRow, -1, -2);
        connectionStatus = text(14, true, 0xff92e9cc, 6);
        connectionStatus.setGravity(Gravity.CENTER);
        connectionStatus.setVisibility(View.GONE);
        copy = extra("Copy code");
        copy.setOnClickListener(v -> {
            ScreenChannel session = ScreenService.active;
            String pin = session == null ? null : session.code();
            if (pin == null || session.remote()) return;
            ClipData item = ClipData.newPlainText(getTitle() + " pairing", pin);
            PersistableBundle flags = new PersistableBundle();
            flags.putBoolean("android.content.extra.IS_SENSITIVE", true);
            item.getDescription().setExtras(flags);
            getSystemService(ClipboardManager.class).setPrimaryClip(item);
            Toast.makeText(this, "Code copied", Toast.LENGTH_SHORT).show();
        });
        shareLink = extra("Share link");
        shareLink.setVisibility(View.GONE);
        shareLink.setOnClickListener(v -> sendInvitation());
        qrActions = new LinearLayout(this);
        qrActions.setVisibility(View.GONE);
        body.addView(qrActions, -1, -2);
        download = extra("Download QR", qrActions);
        share = extra("Share QR", qrActions);
        download.setOnClickListener(v -> exportQr(false));
        share.setOnClickListener(v -> exportQr(true));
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
        deviceAudio = new Switch(this);
        deviceAudio.setText("Share device audio");
        deviceAudio.setTextColor(Color.WHITE);
        deviceAudio.setTextSize(17);
        deviceAudio.setSwitchPadding(dp(12));
        deviceAudio.setMinHeight(dp(52));
        deviceAudio.setSaveEnabled(false);
        body.addView(deviceAudio, -1, -2);
        audioHint = text(14, false, 0xffb5c4d9, 2);
        audioHint.setText("Includes allowed music and recordings from any app, even when sharing one app. Android asks for microphone permission. Your mic and live calls stay private. Direct video only.");
        action = new Button(this);
        action.setAllCaps(false);
        action.setTextSize(17);
        action.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(26);
        action.setMinHeight(dp(56));
        body.addView(action, params);
        note = text(14, false, 0xffb5c4d9, 18);
        try {
            android.content.pm.PackageInfo app = getPackageManager().getPackageInfo(getPackageName(), 0);
            installed = app.getLongVersionCode();
            version = app.versionName;
        } catch (PackageManager.NameNotFoundException impossible) { throw new IllegalStateException(impossible); }
        action.setOnClickListener(v -> {
            ScreenChannel current = ScreenService.active;
            if (current != null) {
                if (current instanceof RemoteBridge) current.close();
                stopService(new Intent(this, ScreenService.class));
            } else startSharing("remote");
        });
        setContentView(page);
    }

    private void showMore() {
        if (!idle()) return;
        PopupMenu menu = new PopupMenu(this, more);
        menu.getMenu().add(0, 1, 0, "Voice assistant");
        menu.getMenu().add(0, 2, 1, "Chrome on this phone");
        menu.getMenu().add(0, 3, 2, "Check for updates · " + version).setEnabled(!checking);
        menu.setOnMenuItemClickListener(item -> {
            if (item.getItemId() == 1) {
                String[] options = {"Hindi", "English", "Urdu"};
                new AlertDialog.Builder(this).setTitle("Voice assistant")
                    .setMessage("Each question sends a screen image and your words to Groq. Android speech services may process your audio online.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Choose language", (dialog, which) ->
                        new AlertDialog.Builder(this).setTitle("Spoken language").setItems(options, (d, index) -> {
                            language = options[index];
                            startSharing("voice");
                        }).show()).show();
            } else if (item.getItemId() == 2) startSharing("local");
            else checkUpdates(true);
            return true;
        });
        menu.show();
    }

    private void startSharing(String mode) {
        if (!idle()) return;
        selected = mode;
        requestPlayback = "remote".equals(mode) && deviceAudio.isChecked();
        deviceAudio.setChecked(false);
        waiting = true;
        action.setEnabled(false);
        ScreenService.message = "";
        java.util.List<String> permissions = new java.util.ArrayList<>();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) permissions.add(Manifest.permission.POST_NOTIFICATIONS);
        if ((selected.equals("voice") || requestPlayback) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            permissions.add(Manifest.permission.RECORD_AUDIO);
        if (!permissions.isEmpty()) requestPermissions(permissions.toArray(new String[0]),10);
        else chooseScreen();
    }

    private boolean idle() {
        return resumed && !isFinishing() && !isDestroyed() && !waiting
            && startingUntil <= SystemClock.elapsedRealtime() && ScreenService.active == null;
    }

    private void checkUpdates(boolean manual) {
        if (!idle() || checking || (updateDialog != null && updateDialog.isShowing())) return;
        SharedPreferences prefs = getPreferences(MODE_PRIVATE);
        long age = System.currentTimeMillis() - prefs.getLong("checked", 0);
        if (!manual && age >= 0 && age < 21600000L) return;
        checking = true;
        if (manual) Toast.makeText(this, "Checking for updates…", Toast.LENGTH_SHORT).show();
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
        if (requestPlayback && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPlayback = false;
            Toast.makeText(this, "Audio permission declined. Sharing screen only.", Toast.LENGTH_LONG).show();
        }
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
                    .putExtra("mode",selected).putExtra("language",language).putExtra("deviceAudio",requestPlayback));
            } catch (RuntimeException error) {
                startingUntil = 0;
                ScreenService.message = "Open this app and try sharing again.";
            }
        } else ScreenService.message = "Sharing cancelled. Nothing was sent.";
        requestPlayback = false;
    }

    private void sendInvitation() {
        ScreenChannel current = ScreenService.active;
        if (!(current instanceof RemoteBridge) || current.match() != null || !resumed) return;
        String pin = current.code();
        if (pin == null) return;
        String path = pin + "/" + ((RemoteBridge)current).choices();
        try {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, LocalBridge.ORIGIN + "/#screen-join-" + path);
            startActivity(Intent.createChooser(send, "Send to one trusted viewer"));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No compatible app found. Try the QR instead.", Toast.LENGTH_LONG).show();
        }
    }

    private void exportQr(boolean send) {
        ScreenChannel current = ScreenService.active;
        if (!(current instanceof RemoteBridge) || current.match() != null) return;
        String invite = current.code();
        if (invite == null) return;
        download.setEnabled(false);
        share.setEnabled(false);
        new Thread(() -> {
            android.net.Uri result = null;
            try { result = qrDownload.save(getContentResolver(), invite); }
            catch (java.io.IOException | RuntimeException ignored) {}
            android.net.Uri file = result;
            handler.post(() -> {
                if (isDestroyed() || isFinishing()) return;
                download.setEnabled(true);
                share.setEnabled(true);
                if (file == null) {
                    Toast.makeText(this, "Couldn’t save the QR. Check available storage and try again.", Toast.LENGTH_LONG).show();
                    return;
                }
                if (ScreenService.active != current || current.match() != null || !invite.equals(current.code())) return;
                if (send && resumed) {
                    Intent intent = new Intent(Intent.ACTION_SEND).setType("image/png")
                        .putExtra(Intent.EXTRA_STREAM, file)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    intent.setClipData(ClipData.newUri(getContentResolver(), "Screen QR", file));
                    try { startActivity(Intent.createChooser(intent, "Share QR")); return; }
                    catch (ActivityNotFoundException ignored) {}
                }
                Toast.makeText(this, "QR saved in Downloads", Toast.LENGTH_SHORT).show();
            });
        }, "SaveScreenQR").start();
    }

    private void showPairingQr(String pin) {
        if (pin == null) {
            pairingQr.setImageDrawable(null);
            pairingQr.setVisibility(View.GONE);
            return;
        }
        int available = getResources().getDisplayMetrics().widthPixels - dp(56);
        int heightLimit = getResources().getConfiguration().screenHeightDp < 680 ? 176 : 206;
        PairingQr qr = new PairingQr(pin, Math.min(dp(heightLimit), available));
        pairingQr.setImageBitmap(Bitmap.createBitmap(qr.pixels, qr.size, qr.size, Bitmap.Config.ARGB_8888));
        pairingQr.setVisibility(View.VISIBLE);
    }

    private String previous;
    private final Runnable refresh = new Runnable() {
        public void run() {
            ScreenChannel session = ScreenService.active;
            boolean active = session != null;
            boolean starting = !active && startingUntil > SystemClock.elapsedRealtime();
            if (active) startingUntil = 0;
            String pin = active ? session.code() : null;
            String check = active && !session.isPaired() ? session.match() : null;
            // Preview the same three choices with the QR. Only a viewer's pick enables approval.
            RemoteBridge remote = pin != null && session instanceof RemoteBridge ? (RemoteBridge)session : null;
            boolean canChoose = check != null && remote != null && remote.canChoose();
            boolean voice = active && "voice".equals(ScreenService.mode);
            // Refresh connection status without recreating the QR bitmap.
            if (session instanceof RemoteBridge && session.isPaired()) {
                connectionStatus.setText(((RemoteBridge)session).liveVideo() ? "Live video · P2P" : "Preview");
                connectionStatus.setTextColor(0xff92e9cc);
                connectionStatus.setVisibility(View.VISIBLE);
            } else if (session instanceof RemoteBridge && pin != null) {
                long seconds = ((RemoteBridge)session).pairingSecondsLeft();
                connectionStatus.setText(String.format(java.util.Locale.ROOT,
                    "Pairing expires in %d:%02d", seconds / 60, seconds % 60));
                connectionStatus.setTextColor(seconds <= 20 ? 0xffffc588 : 0xff92e9cc);
                connectionStatus.setVisibility(View.VISIBLE);
            } else connectionStatus.setVisibility(View.GONE);
            String state = active + "/" + pin + "/" + starting + "/" + waiting + ScreenService.message + selected + check + canChoose + ScreenService.voiceInfo + ScreenService.speaking;
            state += ScreenService.audioStatus;
            if (!state.equals(previous)) {
                previous = state;
                boolean localCode = pin != null && !session.remote();
                code.setVisibility(localCode ? View.VISIBLE : View.GONE);
                code.setText(localCode ? pin.substring(0,4) + " " + pin.substring(4) : "");
                copy.setVisibility(localCode ? View.VISIBLE : View.GONE);
                boolean waitingForViewer = pin != null && check == null && session.remote();
                body.setPadding(dp(28), dp(waitingForViewer ? 36 : 60), dp(28), dp(waitingForViewer ? 28 : 52));
                title.setPadding(0, dp(waitingForViewer ? 12 : 28), 0, 0);
                info.setPadding(0, dp(waitingForViewer ? 8 : 16), 0, 0);
                showPairingQr(waitingForViewer ? pin : null);
                body.setKeepScreenOn(waitingForViewer || check != null);
                shareLink.setVisibility(waitingForViewer ? View.VISIBLE : View.GONE);
                qrActions.setVisibility(waitingForViewer ? View.VISIBLE : View.GONE);
                showNumbers(remote, canChoose);
                voiceAction.setVisibility(voice ? View.VISIBLE : View.GONE);
                voiceAction.setText(pin != null ? "Enable in Chrome" : ScreenService.speaking ? "Pause voice" : "Ask by voice");
                more.setVisibility(active || starting || waiting ? View.GONE : View.VISIBLE);
                deviceAudio.setVisibility(more.getVisibility());
                audioHint.setVisibility(more.getVisibility());
                if (!active) {
                    title.setText("Share your screen");
                    info.setText("Show an app or your screen on another device. Choose what to share, then return for your QR and three numbers.");
                    note.setText(ScreenService.message.isEmpty()
                        ? "View only. Approve someone you trust. They may see your IP and save what you share."
                        : ScreenService.message);
                } else if (check != null) {
                    title.setText(canChoose ? "Tap to share your screen" : "Waiting for the viewer");
                    String words = remote == null ? "" : remote.verification();
                    info.setText((words.isEmpty() ? "" : "Check both screens say “" + words + "”. Decline if different.\n")
                        + (canChoose ? "Tap the number your viewer picked to share. A wrong tap cancels."
                        : "Ask the viewer which number they picked on the website."));
                    note.setText(ScreenService.audioStatus.isEmpty() ? "Only share with someone you trust. They can see and record your screen."
                        : "Device audio ON. The viewer can hear and record allowed media from any app. Decline to cancel.");
                } else if (voice) {
                    title.setText(pin == null ? "Voice assistant" : "Enable voice");
                    info.setText(pin == null ? ScreenService.voiceInfo : "Tap Enable in Chrome. Sign in and confirm on this phone. You can then leave Chrome in Recents.");
                    note.setText("Ask from the notification. Voice pauses after silence, three answers or one minute. Tap Ask again to resume.");
                } else if (session.remote()) {
                    title.setText(session.isPaired() ? "Sharing your screen" : pin == null ? "Connecting…" : "Connect a viewer");
                    info.setText(session.isPaired() ? "Switch to the app you chose. This pairing screen is hidden from the viewer. You can stop sharing from the notification."
                        : pin == null ? "Preparing your QR and three numbers…"
                        : "Match a number on the website, share a link or scan the QR.");
                    note.setText((ScreenService.audioStatus.isEmpty() ? "" : ScreenService.audioStatus + "\n")
                        + (session.isPaired() ? "Sharing ends when you stop, lock your phone or the viewer disconnects." : "Invite only someone you trust. Return here and tap the number they picked to start sharing."));
                } else if (pin != null) {
                    title.setText("Connect this phone");
                    info.setText("Open Muzamil Mir’s AI in Chrome. Tap Live → This phone and enter this code within 2 minutes. Only enter it on muzamil-chat.vercel.app.");
                    note.setText("Waiting for Chrome. No preview is sent before pairing. Keep this app open in the background.");
                } else {
                    title.setText("Sharing with Chrome");
                    info.setText("Use Live in Muzamil Mir’s AI. For continuous guidance, open Chrome and the app you selected in split screen.");
                    note.setText("Sharing ends when you stop sharing, lock your phone or lose contact with Chrome for a minute.");
                }
                action.setText(check != null ? "Decline" : active ? "Stop sharing" : starting || waiting ? "Starting…" : "Connect screen");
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
        handler.removeCallbacks(refresh);
        super.onPause();
    }
    @Override protected void onDestroy() {
        if (updateDialog != null) updateDialog.dismiss();
        super.onDestroy();
    }
}
