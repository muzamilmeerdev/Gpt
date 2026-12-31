package app.zilmivo.screen;

import io.nayuki.qrcodegen.QrCode;

/** A local, non-URL representation of the existing temporary remote code. */
final class PairingQr {
    final int size;
    final int[] pixels;

    PairingQr(String pin, int maxPixels) {
        if (!pin.matches("[0-9]{8}")) throw new IllegalArgumentException("Invalid pairing code");
        QrCode qr = QrCode.encodeText("ZILMIVO:SCREEN:1:" + pin, QrCode.Ecc.MEDIUM);
        // Four white modules on every edge. Each module occupies whole pixels.
        int modules = qr.size + 8;
        int scale = Math.max(1, maxPixels / modules);
        size = modules * scale;
        pixels = new int[size * size];
        for (int y = 0; y < size; y++) {
            for (int x = 0; x < size; x++) {
                pixels[y * size + x] = qr.getModule(x / scale - 4, y / scale - 4)
                    ? 0xff000000 : 0xffffffff;
            }
        }
    }
}
