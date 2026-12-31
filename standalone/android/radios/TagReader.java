package dev.bloodnative.tour;

import android.app.Activity;
import android.nfc.*;
import android.nfc.tech.Ndef;
import android.os.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;

final class TagReader {
    private final Activity activity;
    private final Engine engine;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile Job current;

    TagReader(Activity activity, Engine engine) {
        this.activity = activity;
        this.engine = engine;
    }

    void call(int token, String method, JSONArray args) {
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(activity);
        boolean available = adapter != null && adapter.isEnabled();
        if (method.equals("available") && args.length() == 0) {
            engine.reply(token,true,200,Boolean.toString(available)); return;
        }
        String text = args.opt(0) instanceof String ? args.optString(0) : "";
        boolean write = method.equals("write") && args.length() == 1 && !text.isEmpty() && text.getBytes(StandardCharsets.UTF_8).length <= 512;
        if (!write && !(method.equals("read") && args.length() == 0)) {
            engine.reply(token,false,400,"Invalid tag request"); return;
        }
        if (!available) { engine.reply(token,false,503,"NFC unavailable"); return; }
        if (current != null) { engine.reply(token,false,409,"Busy"); return; }
        current = new Job(adapter,token,write ? text : null);
        main.postDelayed(current.timeout,30000);
        try {
            adapter.enableReaderMode(activity,current,NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B |
                NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V,null);
        } catch (RuntimeException e) { current.finish(503,"Reader unavailable"); }
    }

    void cancel(int token) { if (current != null && current.token == token) current.stop(); }
    void pause() { if (current != null) current.finish(499,"Stopped"); }

    private final class Job implements NfcAdapter.ReaderCallback {
        final NfcAdapter adapter;
        final int token;
        final String text;
        final AtomicBoolean started = new AtomicBoolean();
        final Runnable timeout = () -> finish(408,"Timed out");

        Job(NfcAdapter adapter, int token, String text) {
            this.adapter = adapter;
            this.token = token;
            this.text = text;
        }

        void stop() {
            current = null;
            main.removeCallbacks(timeout);
            try { adapter.disableReaderMode(activity); } catch (RuntimeException ignored) {}
        }

        void finish(int status, String value) {
            if (current != this) return;
            stop();
            engine.reply(token,status == 200,status,value);
        }

        @Override public void onTagDiscovered(Tag tag) {
            if (current != this || !started.compareAndSet(false,true)) return;
            try (Ndef ndef = Ndef.get(tag)) {
                if (ndef == null) { main.post(() -> finish(415,"Expected NDEF")); return; }
                ndef.connect();
                if (text != null) {
                    NdefMessage message = new NdefMessage(NdefRecord.createTextRecord("en",text));
                    if (!ndef.isWritable() || message.getByteArrayLength() > ndef.getMaxSize()) {
                        main.post(() -> finish(422,"Tag cannot hold text")); return;
                    }
                    if (current != this) return;
                    ndef.writeNdefMessage(message);
                    main.post(() -> finish(200,""));
                    return;
                }
                NdefMessage message = ndef.getNdefMessage();
                if (message != null) for (NdefRecord record : message.getRecords()) {
                    if (record.getTnf() != NdefRecord.TNF_WELL_KNOWN || !Arrays.equals(record.getType(),NdefRecord.RTD_TEXT)) continue;
                    byte[] data = record.getPayload();
                    if (data.length == 0) continue;
                    int offset = 1 + (data[0] & 63);
                    if (offset > data.length) continue;
                    String value = new String(data,offset,data.length-offset,(data[0]&128)==0 ? StandardCharsets.UTF_8 : StandardCharsets.UTF_16);
                    main.post(() -> finish(200,value)); return;
                }
                main.post(() -> finish(404,"No text record"));
            } catch (Exception e) { main.post(() -> finish(503,"Tag unavailable")); }
        }
    }
}
