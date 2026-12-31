package app.zilmivo.screen;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/** No device identifiers, session credentials or arbitrary update URLs. */
final class ScreenRelease {
    final int code;
    final String version;
    final String download;

    ScreenRelease(String json) throws Exception {
        JSONObject screen = new JSONObject(json).getJSONObject("screen");
        long value = screen.getLong("versionCode");
        version = screen.getString("version");
        String file = "muzamil-mir-screen-" + version + ".apk";
        if (value < 1 || value > Integer.MAX_VALUE || !version.matches("[0-9]{1,4}\\.[0-9]{1,4}")
                || !file.equals(screen.getString("file"))) throw new IOException("Invalid release");
        code = (int)value;
        download = LocalBridge.ORIGIN + "/" + file;
    }

    boolean shouldOffer(long installed, int dismissed, long later, long now, boolean manual) {
        return code > installed && (manual || dismissed != code || now >= later);
    }

    static ScreenRelease latest() throws Exception {
        HttpURLConnection http = (HttpURLConnection)new URL(LocalBridge.ORIGIN + "/android-releases.json").openConnection();
        http.setUseCaches(false);
        http.setInstanceFollowRedirects(false);
        http.setConnectTimeout(5000);
        http.setReadTimeout(5000);
        try {
            if (http.getResponseCode() != 200) throw new IOException("Release unavailable");
            try (InputStream stream = http.getInputStream()) {
                ByteArrayOutputStream data = new ByteArrayOutputStream();
                byte[] chunk = new byte[1024];
                int count;
                while ((count = stream.read(chunk)) != -1) {
                    if (data.size() + count > 4096) throw new IOException("Oversized release");
                    data.write(chunk, 0, count);
                }
                return new ScreenRelease(data.toString("UTF-8"));
            }
        } finally { http.disconnect(); }
    }
}
