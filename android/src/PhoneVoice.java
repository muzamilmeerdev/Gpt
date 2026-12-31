package app.zilmivo.screen;

import android.content.Intent;
import android.os.*;
import android.speech.*;
import android.speech.tts.*;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** One explicit microphone action starts a short conversation, never a permanent listener. */
final class PhoneVoice implements RecognitionListener {
    private final ScreenService service;
    private final String language;
    private final Locale locale;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SpeechRecognizer mic;
    private TextToSpeech speaker;
    private volatile HttpURLConnection connection;
    private volatile byte[] frame;
    private volatile int round;
    private volatile boolean closed;
    private boolean talking, listening, speechReady;
    private int remaining;
    private String previous = "", goal = "";

    PhoneVoice(ScreenService owner, String selected) {
        service = owner;
        language = selected;
        locale = Locale.forLanguageTag(language.equals("Hindi") ? "hi-IN" : language.equals("Urdu") ? "ur-PK" : "en-IN");
        speaker = new TextToSpeech(owner, result -> main.post(() -> {
            if (closed) return;
            speechReady = result == TextToSpeech.SUCCESS && speaker.setLanguage(locale) >= 0;
            if (!speechReady) status("Voice missing. Install a speech voice for " + language + ".");
        }));
        speaker.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) {
                main.post(() -> {
                    if (!talking || !id.equals(String.valueOf(round))) return;
                    if (remaining > 0) main.postDelayed(() -> {
                        if (talking && id.equals(String.valueOf(round))) listen();
                    }, 550);
                    else pause("Tap Ask to start another conversation.");
                });
            }
            @Override public void onError(String id) {
                main.post(() -> { if (id.equals(String.valueOf(round))) pause("Couldn’t speak. Check speech settings."); });
            }
        });
    }

    void update(byte[] jpeg) { if (!closed) frame = jpeg; }
    boolean active() { return talking; }
    private void status(String text) { if (!closed) service.voiceStatus(text); }

    void toggle() {
        if (closed) return;
        if (talking) { pause("Paused. Tap Ask to speak."); return; }
        if (!speechReady) { status("Check Android text-to-speech for " + language + "."); return; }
        if (!SpeechRecognizer.isRecognitionAvailable(service)) { status("No Android speech service available."); return; }
        talking = true;
        remaining = 3;
        int current = ++round;
        status("Listening shortly. Return to the app you want to ask about.");
        main.postDelayed(() -> { if (talking && round == current) listen(); }, 1100);
        main.postDelayed(() -> {
            if (talking && round == current) pause("Voice paused after one minute. Tap Ask again.");
        }, 60000);
    }

    private void listen() {
        if (closed || !talking) return;
        try {
            if (mic == null) {
                mic = SpeechRecognizer.createSpeechRecognizer(service);
                mic.setRecognitionListener(this);
            }
            Intent options = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale.toLanguageTag())
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            listening = true;
            status("Listening… Ask about the screen.");
            mic.startListening(options);
        } catch (RuntimeException e) { pause("Couldn’t start the microphone. Tap Ask to retry."); }
    }

    private void pause(String text) {
        ++round;
        talking = listening = false;
        if (mic != null) { mic.cancel(); mic.destroy(); mic = null; }
        if (speaker != null) speaker.stop();
        HttpURLConnection call = connection;
        if (call != null) worker.execute(call::disconnect);
        status(text);
    }

    @Override public void onResults(Bundle data) {
        if (closed || !listening) return;
        listening = false;
        ArrayList<String> results = data.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (results == null || results.isEmpty()) { pause("No speech heard. Tap Ask again."); return; }
        String question = results.get(0).trim();
        if (question.isEmpty() || question.length() > 800) { pause("Try a shorter question."); return; }
        int current = round;
        status("Checking the current screen…");
        main.postDelayed(() -> {
            if (current != round || closed) return;
            byte[] image = frame;
            if (image == null) { pause("Open the selected app before asking."); return; }
            String grant = ScreenService.active == null ? null : ScreenService.active.grant();
            String context = goal, last = previous;
            worker.execute(() -> {
                try {
                    String answer = ask(image, question, grant, context, last, current);
                    main.post(() -> {
                        if (current != round || closed) return;
                        if (goal.isEmpty()) goal = question;
                        previous = answer;
                        remaining--;
                        status(remaining > 0 ? "Speaking. You can ask a follow-up after the answer." : "Speaking…");
                        if (speaker.speak(answer, TextToSpeech.QUEUE_FLUSH, null, String.valueOf(current)) == TextToSpeech.ERROR)
                            pause("Check your text-to-speech settings.");
                    });
                } catch (Exception ex) {
                    main.post(() -> { if (current == round && !closed) pause("No answer. Check your connection and shared AI limit."); });
                } finally { connection = null; }
            });
        }, 350);
    }
    private String ask(byte[] image, String question, String grant, String context, String last, int current) throws Exception {
        if (closed || grant == null || current != round) throw new IOException();
        HttpURLConnection http = (HttpURLConnection)new URL(LocalBridge.ORIGIN + "/api/live").openConnection();
        connection = http;
        String separator = "Zilmivo" + UUID.randomUUID();
        try {
            http.setInstanceFollowRedirects(false);
            http.setDoOutput(true);
            http.setConnectTimeout(9000);
            http.setReadTimeout(40000);
            http.setRequestMethod("POST");
            http.setRequestProperty("X-Zilmivo-Live", "1");
            http.setRequestProperty("X-Zilmivo-Voice", grant);
            http.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + separator);
            try (OutputStream out = http.getOutputStream()) {
                if (closed || current != round) throw new IOException();
                for (String[] field : new String[][]{{"question",question},{"language",language},{"goal",context},{"previous",last}}) {
                    out.write(("--"+separator+"\r\nContent-Disposition: form-data; name=\""+field[0]+"\"\r\n\r\n"+field[1]+"\r\n").getBytes(UTF_8));
                }
                out.write(("--"+separator+"\r\nContent-Disposition: form-data; name=\"frame\"; filename=\"screen.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n").getBytes(UTF_8));
                out.write(image);
                out.write(("\r\n--"+separator+"--\r\n").getBytes(UTF_8));
            }
            try (BufferedReader input = new BufferedReader(new InputStreamReader(http.getInputStream(), UTF_8))) {
                return new JSONObject(input.readLine()).getString("instruction");
            }
        } finally { http.disconnect(); }
    }
    @Override public void onError(int error) {
        if (listening) pause(error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
            ? "No speech heard. Tap Ask to try again." : "Microphone unavailable. Check Android speech permissions.");
    }
    @Override public void onReadyForSpeech(Bundle data) {}
    @Override public void onBeginningOfSpeech() {}
    @Override public void onEndOfSpeech() {}
    @Override public void onRmsChanged(float rms) {}
    @Override public void onBufferReceived(byte[] bytes) {}
    @Override public void onPartialResults(Bundle data) {}
    @Override public void onEvent(int event, Bundle data) {}

    void close() {
        closed = true;
        pause("");
        frame = null;
        main.removeCallbacksAndMessages(null);
        if (speaker != null) speaker.shutdown();
        worker.shutdown();
    }
}
