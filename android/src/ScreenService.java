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
    static volatile LocalBridge active;
    static volatile String message = "";
    private static final String CHANNEL = "sharing";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final HandlerThread worker = new HandlerThread("ScreenPreview");
    private Handler frames;
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private Image latest;
    private LocalBridge bridge;
    private int dpi;
    private boolean listening;
    private final BroadcastReceiver lock = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { stopSelf(); }
    };
    private final MediaProjection.Callback callback = new MediaProjection.Callback() {
        @Override public void onStop() { stopSelf(); }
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
        return new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.screen)
            .setContentTitle("Zilmivo Screen").setContentText(status)
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(null, "Stop sharing", stop).build()).build();
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        if (intent == null || STOP.equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
        if (bridge != null) return START_NOT_STICKY;
        try {
            NotificationManager notifications = getSystemService(NotificationManager.class);
            notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "Screen sharing", NotificationManager.IMPORTANCE_LOW));
            startForeground(71, notification("Waiting for Chrome to connect"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            Intent grant = intent.getParcelableExtra("permission");
            projection = getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK, grant);
            projection.registerCallback(callback, main);
            IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(lock, filter, RECEIVER_NOT_EXPORTED);
            else registerReceiver(lock, filter);
            listening = true;
            worker.start();
            frames = new Handler(worker.getLooper());
            bridge = new LocalBridge(() -> main.post(this::beginPreview), this::stopSelf);
            active = bridge;
            bridge.start();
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
            configure(size.x, size.y);
            getSystemService(NotificationManager.class).notify(71, notification("Sharing with Zilmivo in Chrome on this phone"));
        } catch (RuntimeException error) {
            message = "Couldn’t read that screen. Start a new session and choose another app.";
            stopSelf();
        }
    }

    private void configure(int width, int height) {
        double scale = Math.min(1, 1440.0 / Math.max(width, height));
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
                if (latest == null) frames.postDelayed(this::encode, 370);
                else latest.close();
                latest = next;
            } catch (IllegalStateException ignored) { /* The old reader was resized. */ }
        }, frames);
        if (display == null) {
            display = projection.createVirtualDisplay("Zilmivo Live", w, h, dpi,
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
            LocalBridge target = active;
            if (target == null || target != bridge || !target.isPaired()) return;
            Image.Plane plane = image.getPlanes()[0];
            int w = image.getWidth(), h = image.getHeight(), stride = plane.getRowStride();
            ByteBuffer pixels = plane.getBuffer();
            if (plane.getPixelStride() != 4) throw new IllegalStateException();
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
                if (bitmap.compress(Bitmap.CompressFormat.JPEG, 82, jpg)) target.setFrame(jpg.toByteArray());
            } finally { bitmap.recycle(); }
        } catch (RuntimeException error) { stopSelf(); }
    }

    @Override public void onDestroy() {
        active = null;
        if (bridge != null) bridge.close();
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
