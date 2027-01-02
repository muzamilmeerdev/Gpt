package app.zilmivo.screen;

import android.media.*;
import android.media.projection.MediaProjection;
import org.webrtc.DataChannel;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Optional playback only. A missing or revoked grant must never fall back to a microphone. */
final class PlaybackAudio {
    private static final int RATE = 24000, SAMPLES = RATE / 50;
    private final MediaProjection projection;
    private final DataChannel channel;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile int generation;
    private boolean listening, closed;

    PlaybackAudio(MediaProjection projection, DataChannel channel) {
        this.projection = projection;
        this.channel = channel;
    }

    synchronized void listen(boolean enabled) {
        if (closed || enabled == listening) return;
        listening = enabled;
        int id = ++generation;
        if (enabled) worker.execute(() -> stream(id));
    }

    private void stream(int id) {
        if (id != generation) return;
        AudioRecord reader = null;
        try {
            AudioPlaybackCaptureConfiguration media = new AudioPlaybackCaptureConfiguration.Builder(projection)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                .addMatchingUsage(AudioAttributes.USAGE_GAME)
                .build();
            AudioFormat format = new AudioFormat.Builder().setSampleRate(RATE)
                .setChannelMask(AudioFormat.CHANNEL_IN_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build();
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            reader = new AudioRecord.Builder().setAudioPlaybackCaptureConfig(media).setAudioFormat(format)
                .setBufferSizeInBytes(Math.max(min, SAMPLES * 8)).build();
            if (id != generation) return;
            reader.startRecording();
            if (reader.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) return;
            short[] samples = new short[SAMPLES];
            // One 20 ms PCM frame per message. Drop congested frames instead of queuing stale audio.
            ByteBuffer packet = ByteBuffer.allocate(4 + SAMPLES * 2).order(ByteOrder.LITTLE_ENDIAN);
            int seq = 0;
            while (id == generation) {
                int n = reader.read(samples, 0, SAMPLES, AudioRecord.READ_BLOCKING);
                if (n != SAMPLES) break;
                packet.clear();
                packet.putInt(seq++);
                packet.asShortBuffer().put(samples);
                packet.rewind();
                synchronized (this) {
                    if (id != generation || channel.state() != DataChannel.State.OPEN) break;
                    if (channel.bufferedAmount() < 6000)
                        channel.send(new DataChannel.Buffer(packet, true));
                }
            }
        } catch (RuntimeException unsupported) {
            // Close the audio channel below. The approved video can continue independently.
        } finally {
            if (reader != null) reader.release();
            synchronized (this) {
                if (id == generation) close();
            }
        }
    }

    synchronized void close() {
        if (closed) return;
        closed = true;
        generation++;
        worker.shutdownNow();
        channel.close();
        channel.dispose();
    }
}
