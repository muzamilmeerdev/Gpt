package app.zilmivo.screen;

import java.util.concurrent.TimeUnit;

interface ScreenChannel extends AutoCloseable {
    int PAIRING_SECONDS = 120;

    // Once paired, only loss of contact can time out a screen viewer.
    static boolean timedOut(boolean paired, long ageNanos, long idleNanos, int disconnectSeconds) {
        return paired ? idleNanos >= TimeUnit.SECONDS.toNanos(disconnectSeconds)
                      : ageNanos >= TimeUnit.SECONDS.toNanos(PAIRING_SECONDS);
    }

    String code();
    boolean expired();
    boolean isPaired();
    void setFrame(byte[] jpeg);
    void close();
    default boolean remote() { return false; }
    default String match() { return null; }
    default void approve() {}
    default String grant() { return null; }
}
