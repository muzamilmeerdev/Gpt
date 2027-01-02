package app.zilmivo.screen;

import android.content.Context;
import android.media.projection.MediaProjection;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONObject;
import org.webrtc.*;
import java.nio.ByteBuffer;
import java.util.*;
import java.util.function.Consumer;

/** Send-only video from the same user-approved projection as the preview. */
final class ScreenVideo implements PeerConnection.Observer {
    private static boolean initialized;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Consumer<String> send;
    private final Runnable fallback;
    private PeerConnectionFactory factory;
    private PeerConnection peer;
    private VideoSource source;
    private VideoTrack track;
    private PlaybackAudio audio;
    private JavaI420Buffer lastFrame;
    private long lastTime;
    private volatile boolean closed;
    private boolean answered, playing;
    private final List<IceCandidate> pending = new ArrayList<>();

    ScreenVideo(Consumer<String> send, Runnable fallback) {
        this.send = send;
        this.fallback = fallback;
    }

    void start(Context context, MediaProjection audioGrant) {
        if (!initialized) {
            PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(context.getApplicationContext())
                    .createInitializationOptions());
            initialized = true;
        }
        factory = PeerConnectionFactory.builder()
                .setVideoEncoderFactory(new DefaultVideoEncoderFactory(null, false, false))
                .setVideoDecoderFactory(new SoftwareVideoDecoderFactory())
                .createPeerConnectionFactory();
        PeerConnection.IceServer stun = PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer();
        PeerConnection.RTCConfiguration config = new PeerConnection.RTCConfiguration(Collections.singletonList(stun));
        config.sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN;
        peer = factory.createPeerConnection(config, this);
        if (peer == null) throw new IllegalStateException();
        peer.setAudioPlayout(false);
        peer.setAudioRecording(false);
        if (audioGrant != null) {
            DataChannel.Init options = new DataChannel.Init();
            options.maxRetransmits = 0;
            DataChannel channel = peer.createDataChannel("device-audio-v1", options);
            if (channel != null) audio = new PlaybackAudio(audioGrant, channel);
        }
        source = factory.createVideoSource(true);
        source.getCapturerObserver().onCapturerStarted(true);
        track = factory.createVideoTrack("screen", source);
        if (peer.addTransceiver(track, new RtpTransceiver.RtpTransceiverInit(
                RtpTransceiver.RtpTransceiverDirection.SEND_ONLY, Collections.singletonList("zilmivo"))) == null)
            throw new IllegalStateException();
        peer.setBitrate(120000, 850000, 2200000);
        peer.createOffer(new Sdp() {
            @Override public void onCreateSuccess(SessionDescription offer) {
                main.post(() -> {
                    if (closed) return;
                    peer.setLocalDescription(new Sdp() {
                        @Override public void onSetSuccess() {
                            main.post(() -> {
                                if (closed) return;
                                try { send.accept(new JSONObject().put("offer", offer.description).toString()); }
                                catch (Exception e) { fail(); }
                            });
                        }
                    }, offer);
                });
            }
        }, new MediaConstraints());
        main.postDelayed(() -> { if (!playing) fail(); }, 20000);
        main.postDelayed(repeat, 700);
    }

    void receive(String data) {
        if (closed) return;
        if ("playing".equals(data)) { playing = true; return; }
        if ("fallback".equals(data)) { fail(); return; }
        try {
            JSONObject msg = new JSONObject(data);
            if (msg.has("listen")) {
                if (playing && audio != null) audio.listen(msg.getBoolean("listen"));
            } else if (msg.has("answer") && !answered) {
                peer.setRemoteDescription(new Sdp() {
                    @Override public void onSetSuccess() {
                        main.post(() -> {
                            if (closed) return;
                            answered = true;
                            for (IceCandidate ice : pending) peer.addIceCandidate(ice);
                            pending.clear();
                            synchronized (ScreenVideo.this) { submit(); }
                        });
                    }
                }, new SessionDescription(SessionDescription.Type.ANSWER, msg.getString("answer")));
            } else if (msg.has("ice")) {
                IceCandidate ice = new IceCandidate(msg.getString("mid"), msg.getInt("line"), msg.getString("ice"));
                if (answered) peer.addIceCandidate(ice);
                else if (pending.size() < 64) pending.add(ice);
            }
        } catch (Exception error) { fail(); }
    }

    // ImageReader supplies RGBA bytes. libyuv calls this byte order ABGR on little-endian Android.
    synchronized void frame(ByteBuffer pixels, int stride, int w, int h) {
        if (closed || source == null) return;
        if (!pixels.isDirect() || stride < w * 4 || pixels.remaining() < (h - 1) * stride + 4 * w) {
            fail();
            return;
        }
        JavaI420Buffer next = JavaI420Buffer.allocate(w,h);
        YuvHelper.ABGRToI420(pixels, stride, next.getDataY(), next.getStrideY(), next.getDataU(),
                next.getStrideU(), next.getDataV(), next.getStrideV(), w,h);
        if (lastFrame != null) lastFrame.release();
        lastFrame = next;
        submit();
    }

    private void submit() {
        if (closed || lastFrame == null) return;
        lastTime = System.nanoTime();
        lastFrame.retain();
        VideoFrame image = new VideoFrame(lastFrame, 0, lastTime);
        try { source.getCapturerObserver().onFrameCaptured(image); }
        finally { image.release(); }
    }
    private final Runnable repeat = new Runnable() {
        @Override public void run() {
            synchronized (ScreenVideo.this) {
                if (closed) return;
                if (System.nanoTime() - lastTime > 600000000L) submit();
            }
            main.postDelayed(this, 700);
        }
    };

    private void fail() { main.post(() -> { if (!closed) fallback.run(); }); }

    synchronized void close() {
        if (closed) return;
        closed = true;
        main.removeCallbacksAndMessages(null);
        if (audio != null) audio.close();
        if (lastFrame != null) { lastFrame.release(); lastFrame = null; }
        if (peer != null) peer.dispose();
        if (track != null) track.dispose();
        if (source != null) {
            source.getCapturerObserver().onCapturerStopped();
            source.dispose();
        }
        if (factory != null) factory.dispose();
    }
    private class Sdp implements SdpObserver {
        public void onCreateSuccess(SessionDescription ignored) {}
        public void onSetSuccess() {}
        public void onCreateFailure(String error) { fail(); }
        public void onSetFailure(String error) { fail(); }
    }
    @Override public void onIceCandidate(IceCandidate ice) {
        if (closed) return;
        try {
            send.accept(new JSONObject().put("ice",ice.sdp).put("mid",ice.sdpMid == null ? "0" : ice.sdpMid)
                .put("line",ice.sdpMLineIndex).toString());
        } catch (Exception e) { fail(); }
    }
    private final Runnable connectionLost = this::fail;
    @Override public void onConnectionChange(PeerConnection.PeerConnectionState state) {
        main.post(() -> {
            if (closed) return;
            if (state == PeerConnection.PeerConnectionState.FAILED) fail();
            else if (state == PeerConnection.PeerConnectionState.DISCONNECTED) main.postDelayed(connectionLost, 4000);
            else if (state == PeerConnection.PeerConnectionState.CONNECTED) main.removeCallbacks(connectionLost);
        });
    }
    @Override public void onIceConnectionChange(PeerConnection.IceConnectionState state) {}
    @Override public void onIceGatheringChange(PeerConnection.IceGatheringState state) {}
    @Override public void onIceConnectionReceivingChange(boolean receiving) {}
    @Override public void onIceCandidatesRemoved(IceCandidate[] candidates) {}
    @Override public void onSignalingChange(PeerConnection.SignalingState state) {}
    @Override public void onAddStream(MediaStream stream) {}
    @Override public void onRemoveStream(MediaStream stream) {}
    @Override public void onDataChannel(DataChannel channel) {}
    @Override public void onRenegotiationNeeded() {}
}
