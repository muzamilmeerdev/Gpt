package app.zilmivo.screen;

import io.nayuki.qrcodegen.QrCode;

/** One non-URL invitation, rendered identically for the display and PNG exports. */
final class PairingQr {
    final int size;
    final int[] pixels;

    PairingQr(String pin, int maxPixels) {
        if (!pin.matches("[A-Za-z0-9_-]{22}[.][0-9]{13}[.][A-Za-z0-9_-]{43}"))
            throw new IllegalArgumentException("Invalid invitation");
        QrCode qr = QrCode.encodeText("ZILMIVO:SCREEN:2:" + pin, QrCode.Ecc.MEDIUM);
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
