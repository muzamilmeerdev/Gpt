package app.zilmivo.screen;

import java.nio.file.Files;
import java.nio.file.Paths;

public final class ReleaseTest {
    public static void main(String[] args) throws Exception {
        String json = Files.readString(Paths.get("public/android-releases.json"));
        ScreenRelease r = new ScreenRelease(json);
        assert r.shouldOffer(r.code - 1, 0, 0, 100, false);
        assert !r.shouldOffer(r.code, 0, 0, 100, true);
        assert !r.shouldOffer(r.code + 1, 0, 0, 100, true);
        assert !r.shouldOffer(r.code - 1, r.code, 101, 100, false);
        assert r.shouldOffer(r.code - 1, r.code, 101, 100, true);
        assert r.shouldOffer(r.code - 1, r.code, 101, 102, false);
        assert r.shouldOffer(r.code - 1, r.code - 1, 101, 100, false);
        String file = r.download.substring(LocalBridge.ORIGIN.length() + 1);
        assert Files.isRegularFile(Paths.get("public", file));
        try {
            new ScreenRelease(json.replace(file, "https://example.invalid/file.apk"));
            throw new AssertionError("Unexpected download host");
        } catch (java.io.IOException expected) { }
        System.out.println("PASS upgrades, dismissal, expiry, manual override and download validation");
    }
}
