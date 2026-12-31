package app.zilmivo.chat;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.ImageView;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import java.util.Collections;

/** Open only the first-party HTTPS origin. Browser sessions handle authentication and uploads. */
public final class ChatActivity extends Activity {
    private static final Uri HOME = Uri.parse("https://muzamil-chat.vercel.app/");
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean bound, opened;
    private final CustomTabsServiceConnection connection = new CustomTabsServiceConnection() {
        @Override public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
            if (opened || isFinishing() || isDestroyed()) return;
            try {
                client.warmup(0L);
                CustomTabsSession session = client.newSession(null);
                if (session != null) {
                    new TrustedWebActivityIntentBuilder(HOME).build(session).launchTrustedWebActivity(ChatActivity.this);
                    opened = true;
                    main.removeCallbacksAndMessages(null);
                    finish();
                    return;
                }
            } catch (RuntimeException | LinkageError unsupported) { /* Open in the system browser below. */ }
            browser();
        }
        @Override public void onServiceDisconnected(ComponentName name) { browser(); }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        ImageView mark = new ImageView(this);
        mark.setBackgroundColor(0xff040815);
        mark.setImageResource(R.drawable.orb);
        mark.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        setContentView(mark);
        if (!offerScreenUpdate()) launchChat();
    }

    // The old companion cannot show its own prompt. Check just this one package locally.
    private boolean offerScreenUpdate() {
        int latest = getResources().getInteger(R.integer.screen_build);
        SharedPreferences prefs = getPreferences(MODE_PRIVATE);
        if (prefs.getInt("reminded", 0) == latest && System.currentTimeMillis() < prefs.getLong("later", 0)) return false;
        try {
            if (getPackageManager().getPackageInfo("app.zilmivo.screen", 0).getLongVersionCode() >= latest) return false;
        } catch (PackageManager.NameNotFoundException | SecurityException missing) {
            return false;
        }
        new AlertDialog.Builder(this)
            .setTitle("Update your screen app?")
            .setMessage("Zilmivo Screen is now Muzamil Mir’s Screen. Stop sharing first, then open the downloaded APK and tap Update. You can keep using chat either way.")
            .setNegativeButton("Not now", (d, which) -> continueToChat(latest))
            .setOnCancelListener(d -> continueToChat(latest))
            .setPositiveButton("Download update", (d, which) -> {
                Uri file = HOME.buildUpon().appendPath(getString(R.string.screen_file)).build();
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, file).addCategory(Intent.CATEGORY_BROWSABLE));
                    finish();
                } catch (android.content.ActivityNotFoundException unavailable) { launchChat(); }
            }).show();
        return true;
    }

    private void continueToChat(int latest) {
        getPreferences(MODE_PRIVATE).edit().putInt("reminded", latest)
            .putLong("later", System.currentTimeMillis() + 86400000L).apply();
        launchChat();
    }

    private void launchChat() {
        try {
            String provider = CustomTabsClient.getPackageName(this, Collections.singletonList("com.android.chrome"));
            if (provider != null) bound = CustomTabsClient.bindCustomTabsService(this, provider, connection);
        } catch (RuntimeException | LinkageError unavailable) { bound = false; }
        if (bound) main.postDelayed(this::browser, 4000);
        else browser();
    }

    private void browser() {
        if (opened || isFinishing() || isDestroyed()) return;
        opened = true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, HOME).addCategory(Intent.CATEGORY_BROWSABLE));
            finish();
        } catch (RuntimeException unavailable) {
            new AlertDialog.Builder(this).setTitle("Open " + getTitle())
                .setMessage("Install or enable a browser, then open " + getTitle() + " again.")
                .setPositiveButton("Close", (dialog, which) -> finish())
                .setOnCancelListener(dialog -> finish()).show();
        }
    }

    @Override protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (bound) unbindService(connection);
        super.onDestroy();
    }
}
