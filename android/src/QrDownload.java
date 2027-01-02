package app.zilmivo.screen;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import java.io.IOException;
import java.io.OutputStream;

/** Only the generated QR is exported. Never read pixels from the shared display. */
final class QrDownload {
    private String savedInvite;
    private Uri savedFile;

    synchronized Uri save(ContentResolver resolver, String invite) throws IOException {
        if (invite.equals(savedInvite)) {
            try (ParcelFileDescriptor opened = resolver.openFileDescriptor(savedFile, "r")) {
                if (opened != null) return savedFile;
            } catch (IOException | SecurityException ignored) { /* The user removed the saved image. */ }
        }
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, "Muzamil-Screen-" + System.currentTimeMillis() + ".png");
        values.put(MediaStore.MediaColumns.MIME_TYPE, "image/png");
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri file = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (file == null) throw new IOException();
        try {
            PairingQr qr = new PairingQr(invite, 768);
            Bitmap image = Bitmap.createBitmap(qr.pixels, qr.size, qr.size, Bitmap.Config.ARGB_8888);
            try (OutputStream out = resolver.openOutputStream(file)) {
                if (out == null || !image.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new IOException();
            } finally { image.recycle(); }
            values.clear();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (resolver.update(file, values, null, null) != 1) throw new IOException();
            savedInvite = invite;
            savedFile = file;
            return file;
        } catch (IOException | RuntimeException error) {
            resolver.delete(file, null, null);
            throw error;
        }
    }
}
