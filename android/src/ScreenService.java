package app.zilmivo.screen;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.graphics.*;
import android.hardware.display.*;
import android.media.*;
import android.media.projection.*;
import android.os.*;
import android.view.*;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

public final class ScreenService extends Service {
    static final String STOP = "app.zilmivo.screen.STOP";
    static final String ASK = "app.zilmivo.screen.ASK";
    private static final String STOP_CONTROL = "app.zilmivo.screen.STOP_CONTROL";
    static volatile ScreenChannel active;
    static volatile String mode = "local", voiceInfo = "";
    static volatile boolean speaking;
    private volatile PhoneVoice voice;
    private volatile ScreenVideo video;
    private long lastPreview;
    private String language;
    static volatile String message = "";
    private static final String CHANNEL = "sharing";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final HandlerThread worker = new HandlerThread("ScreenPreview");
    private Handler frames;
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private Image latest;
    private ScreenChannel bridge;
    private int dpi;
    private boolean listening;
    private final BroadcastReceiver lock = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { endSharing(); }
    };
    private final MediaProjection.Callback callback = new MediaProjection.Callback() {
        @Override public void onStop() { endSharing(); }
        @Override public void onCapturedContentResize(int width, int height) {
            if (display != null && width > 0 && height > 0) {
                try { configure(width, height); } catch (RuntimeException e) { stopSelf(); }
            }
        }
    };

    private Notification notification(String status) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1,
                new Intent(this, ScreenService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.screen)
            .setContentTitle(getApplicationInfo().loadLabel(getPackageManager())).setContentText(status)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setStyle(new Notification.BigTextStyle().bigText(status))
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true);
        if (voice != null) {
            PendingIntent ask = PendingIntent.getService(this, 2,
                new Intent(this, ScreenService.class).setAction(ASK), PendingIntent.FLAG_IMMUTABLE);
            builder.addAction(new Notification.Action.Builder(null, voice.active() ? "Pause voice" : "Ask", ask).build());
        }
        if (bridge instanceof RemoteBridge) {
            SharedFocus.State state = ((RemoteBridge)bridge).focus.state();
            if (state == SharedFocus.State.ASKED || state == SharedFocus.State.ACTIVE) {
                PendingIntent stopControl = PendingIntent.getService(this, 3,
                    new Intent(this, ScreenService.class).setAction(STOP_CONTROL), PendingIntent.FLAG_IMMUTABLE);
                builder.addAction(new Notification.Action.Builder(null,
                    state == SharedFocus.State.ASKED ? "Deny" : "Stop control", stopControl).build());
            }
        }
        return builder.addAction(new Notification.Action.Builder(null, "Stop sharing", stop).build()).build();
    }

    private void focusStatus() {
        if (!(bridge instanceof RemoteBridge) || !bridge.isPaired()) return;
        SharedFocus focus = ((RemoteBridge)bridge).focus;
        String text = "Sharing your screen · View only";
        AppSession app = ((RemoteBridge)bridge).app;
        if (app.active()) {
            text = "Viewer " + bridge.match() + " can control the Screen panel. Video is off.";
            try {
                if (display != null) display.setSurface(null);
                if (video != null) { video.close(); video = null; }
            } catch (RuntimeException e) { endSharing(); return; }
        } else if (app.state() == AppSession.State.ASKED) {
            text = "Viewer " + bridge.match() + " requests control of the Screen panel. Tap to review.";
        } else if (focus.state() == SharedFocus.State.ASKED) {
            text = "Viewer " + bridge.match() + " requests preview control. Tap to review.";
        } else if (focus.state() == SharedFocus.State.ACTIVE) {
            SharedFocus.Mark mark = focus.mark();
            text = mark == null ? "Shared preview control is on. Tap to manage."
                : "Viewer marked the " + (mark.y < 334 ? "top" : mark.y < 667 ? "middle" : "bottom")
                  + (mark.x < 334 ? " left" : mark.x < 667 ? " center" : " right") + ". Tap to see.";
        }
        getSystemService(NotificationManager.class).notify(71, notification(text));
    }

    void voiceStatus(String status) {
        voiceInfo = status;
        speaking = voice != null && voice.active();
        getSystemService(NotificationManager.class).notify(71, notification(status));
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        if (intent == null || STOP.equals(intent.getAction())) { endSharing(); return START_NOT_STICKY; }
        if (STOP_CONTROL.equals(intent.getAction())) {
            if (bridge instanceof RemoteBridge) ((RemoteBridge)bridge).focus.stop();
            else if (bridge == null) stopSelf();
            return START_NOT_STICKY;
        }
        if (ASK.equals(intent.getAction())) {
            if (voice != null) voice.toggle();
            else if (bridge == null) stopSelf();
            return START_NOT_STICKY;
        }
        if (bridge != null) return START_NOT_STICKY;
        try {
            NotificationManager notifications = getSystemService(NotificationManager.class);
            notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "Screen sharing", NotificationManager.IMPORTANCE_LOW));
            mode = intent.getStringExtra("mode");
            language = intent.getStringExtra("language");
            int serviceType = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
            if ("voice".equals(mode) && Build.VERSION.SDK_INT >= 30)
                serviceType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            startForeground(71, notification("Waiting for a connection"), serviceType);
            Intent grant = intent.getParcelableExtra("permission");
            projection = getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK, grant);
            projection.registerCallback(callback, main);
            IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(lock, filter, RECEIVER_NOT_EXPORTED);
            else registerReceiver(lock, filter);
            listening = true;
            worker.start();
            frames = new Handler(worker.getLooper());
            Runnable paired = () -> main.post(this::beginPreview);
            if ("remote".equals(mode)) {
                RemoteBridge online = new RemoteBridge(paired, () -> main.post(() -> {
                    if (bridge != null && !bridge.isPaired()) message = "Connection ended. Check the network or try a new code.";
                    stopSelf();
                }), () -> main.post(this::focusStatus));
                bridge = online;
                online.start();
            } else {
                LocalBridge local = new LocalBridge("voice".equals(mode), paired, this::stopSelf);
                bridge = local;
                local.start();
            }
            active = bridge;
            main.post(new Runnable() {
                public void run() {
                    if (bridge == null || bridge.expired() || getSystemService(KeyguardManager.class).isKeyguardLocked()) {
                        stopSelf();
                    } else main.postDelayed(this, 1000);
                }
            });
        } catch (Exception error) {
            message = "Couldn’t start sharing. Close any other capture session and try again.";
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void beginPreview() {
        if (projection == null || bridge == null || !bridge.isPaired() || display != null) return;
        try {
            WindowManager wm = getSystemService(WindowManager.class);
            dpi = getResources().getDisplayMetrics().densityDpi;
            Point size = new Point();
            if (Build.VERSION.SDK_INT >= 30) {
                Rect bounds = wm.getMaximumWindowMetrics().getBounds();
                size.set(bounds.width(), bounds.height());
            } else wm.getDefaultDisplay().getRealSize(size);
            if ("voice".equals(mode)) voice = new PhoneVoice(this, language);
            if (bridge instanceof RemoteBridge && ((RemoteBridge)bridge).wantsVideo()) {
                RemoteBridge remote = (RemoteBridge)bridge;
                ScreenVideo next = new ScreenVideo(remote::signal, this::fallback);
                video = next;
                remote.onVideo(data -> main.post(() -> {
                    if (video == next) next.receive(data);
                }));
                try { next.start(this); }
                catch (RuntimeException | LinkageError unsupported) { fallback(); }
            }
            configure(size.x, size.y);
            if (voice != null) voiceStatus("Open another app and tap Ask here to speak.");
            else getSystemService(NotificationManager.class).notify(71,
                notification(bridge.remote() ? "Sharing your screen with another device" : "Sharing with Chrome on this phone"));
        } catch (RuntimeException error) {
            message = "Couldn’t read that screen. Start a new session and choose another app.";
            stopSelf();
        }
    }

    private void fallback() {
        if (video == null) return;
        ScreenVideo old = video;
        video = null;
        ((RemoteBridge)bridge).signal("fallback");
        old.close();
    }

    private void endSharing() {
        if (bridge instanceof RemoteBridge) bridge.close();
        stopSelf();
    }

    private void configure(int width, int height) {
        if (bridge instanceof RemoteBridge && ((RemoteBridge)bridge).app.active()) return;
        double scale = Math.min(1, (bridge.remote() ? 1120.0 : 1440.0) / Math.max(width, height));
        int w = Math.max(2, (int)(width * scale) & ~1);
        int h = Math.max(2, (int)(height * scale) & ~1);
        if (reader != null && reader.getWidth() == w && reader.getHeight() == h) return;
        ImageReader old = reader;
        reader = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 4);
        if (old != null) {
            old.setOnImageAvailableListener(null, null);
            frames.post(() -> { clearLatest(); old.close(); });
        }
        reader.setOnImageAvailableListener(input -> {
            try {
                Image next = input.acquireLatestImage();
                if (next == null) return;
                if (latest == null) frames.postDelayed(this::encode, video == null ? 370 : 45);
                else latest.close();
                latest = next;
            } catch (IllegalStateException ignored) { /* The old reader was resized. */ }
        }, frames);
        if (display == null) {
            display = projection.createVirtualDisplay(getApplicationInfo().loadLabel(getPackageManager()).toString(), w, h, dpi,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.getSurface(), null, main);
            if (display == null) throw new IllegalStateException();
        } else {
            display.resize(w, h, dpi);
            display.setSurface(reader.getSurface());
        }
    }

    private void clearLatest() {
        if (latest != null) latest.close();
        latest = null;
    }

    private void encode() {
        Image image = latest;
        latest = null;
        if (image == null) return;
        try (Image ignored = image) {
            ScreenChannel target = active;
            if (target == null || target != bridge || !target.isPaired()) return;
            if (target instanceof RemoteBridge && ((RemoteBridge)target).app.active()) return;
            Image.Plane plane = image.getPlanes()[0];
            int w = image.getWidth(), h = image.getHeight(), stride = plane.getRowStride();
            ByteBuffer pixels = plane.getBuffer();
            if (plane.getPixelStride() != 4) throw new IllegalStateException();
            ScreenVideo direct = video;
            if (direct != null) {
                try { direct.frame(pixels.duplicate(), stride, w, h); }
                catch (RuntimeException | LinkageError error) { main.post(this::fallback); }
                long now = SystemClock.elapsedRealtime();
                if (lastPreview != 0 && now - lastPreview < 750) return;
                lastPreview = now;
            }
            if (stride != w * 4) {
                ByteBuffer packed = ByteBuffer.allocate(w * h * 4);
                for (int row = 0; row < h; row++) {
                    pixels.limit(row * stride + w * 4).position(row * stride);
                    packed.put(pixels);
                }
                pixels = packed;
                pixels.flip();
            }
            Bitmap bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            try {
                bitmap.copyPixelsFromBuffer(pixels);
                ByteArrayOutputStream jpg = new ByteArrayOutputStream();
                for (int quality = target.remote() ? 72 : 82; quality >= 12; quality -= 15) {
                    jpg.reset();
                    if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, jpg)) return;
                    if (!target.remote() || jpg.size() <= 172000) break;
                }
                PhoneVoice assistant = voice;
                if (assistant != null) assistant.update(jpg.toByteArray());
                else target.setFrame(jpg.toByteArray());
            } finally { bitmap.recycle(); }
        } catch (RuntimeException error) { stopSelf(); }
    }

    @Override public void onDestroy() {
        active = null;
        if (bridge != null) bridge.close();
        if (video != null) { video.close(); video = null; }
        if (voice != null) { voice.close(); voice = null; }
        voiceInfo = "";
        speaking = false;
        main.removeCallbacksAndMessages(null);
        if (listening) unregisterReceiver(lock);
        if (display != null) { display.release(); display = null; }
        if (projection != null) {
            projection.unregisterCallback(callback);
            projection.stop();
            projection = null;
        }
        if (reader != null) {
            reader.setOnImageAvailableListener(null, null);
            frames.post(() -> { clearLatest(); reader.close(); });
        }
        worker.quitSafely();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
