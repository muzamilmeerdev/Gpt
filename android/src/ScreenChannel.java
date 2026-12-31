package app.zilmivo.screen;

interface ScreenChannel extends AutoCloseable {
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
