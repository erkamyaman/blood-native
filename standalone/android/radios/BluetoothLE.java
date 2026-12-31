package dev.bloodnative.tour;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.pm.PackageManager;
import android.os.*;
import android.util.Base64;
import java.util.Collections;
import java.util.UUID;
import org.json.JSONArray;

final class BluetoothLE {
    private static final int REQUEST = 1874;
    private final Activity activity;
    private final Engine engine;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final String[] permissions = scanPermissions();

    private static String[] scanPermissions() {
        if (Build.VERSION.SDK_INT < 31) return new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
        if (Kits.LOCATION) return new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT,
            Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION};
        return new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT};
    }
    private Job current;
    private boolean asking;

    BluetoothLE(Activity activity, Engine engine) {
        this.activity = activity;
        this.engine = engine;
    }

    private boolean granted() {
        for (String permission : permissions)
            if (activity.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }

    private UUID uuid(Object value) {
        UUID id = UUID.fromString(String.valueOf(value));
        if (!id.toString().equalsIgnoreCase(String.valueOf(value))) throw new IllegalArgumentException();
        return id;
    }

    void call(int token, String method, JSONArray args) {
        boolean available = activity.getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE);
        if (method.equals("available") && args.length() == 0) {
            engine.reply(token,true,200,Boolean.toString(available));
            return;
        }
        if (current != null || asking) { engine.reply(token,false,409,"Busy"); return; }
        boolean read = method.equals("read");
        if ((!read && !method.equals("scan")) || args.length() != (read ? 2 : 1)) {
            engine.reply(token,false,400,"Expected service UUID and optional characteristic UUID"); return;
        }
        try {
            current = new Job(token,uuid(args.opt(0)),read ? uuid(args.opt(1)) : null);
        } catch (IllegalArgumentException e) {
            engine.reply(token,false,400,"Invalid UUID"); return;
        }
        if (!available) { current.finish(503,"Bluetooth unavailable"); return; }
        if (granted()) current.start();
        else {
            asking = true;
            try { activity.requestPermissions(permissions,REQUEST); }
            catch (RuntimeException e) { asking = false; current.finish(403,"Permission unavailable"); }
        }
    }

    void permissionResult(int request) {
        if (!asking || request != REQUEST) return;
        asking = false;
        if (current == null) return;
        if (granted()) current.start();
        else current.finish(403,"Bluetooth permission denied");
    }

    void cancel(int token) { if (current != null && current.token == token) current.stop(); }
    void pause() { if (current != null) current.finish(499,"Stopped"); }

    private final class Job extends ScanCallback {
        final int token;
        final UUID service;
        final UUID characteristic;
        BluetoothLeScanner scanner;
        BluetoothGatt connection;
        final Runnable timeout = () -> finish(408,"Timed out");

        Job(int token, UUID service, UUID characteristic) {
            this.token = token;
            this.service = service;
            this.characteristic = characteristic;
        }

        void start() {
            try {
                BluetoothManager manager = activity.getSystemService(BluetoothManager.class);
                BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
                scanner = adapter == null ? null : adapter.getBluetoothLeScanner();
                if (scanner == null) { finish(503,"Bluetooth off"); return; }
                main.postDelayed(timeout,15000);
                ScanFilter filter = new ScanFilter.Builder().setServiceUuid(new ParcelUuid(service)).build();
                scanner.startScan(Collections.singletonList(filter),new ScanSettings.Builder().build(),this);
            } catch (RuntimeException e) { finish(503,"Scan unavailable"); }
        }

        void stopScan() {
            if (scanner == null) return;
            try { scanner.stopScan(this); } catch (RuntimeException ignored) {}
            scanner = null;
        }

        void stop() {
            current = null;
            main.removeCallbacks(timeout);
            stopScan();
            if (connection != null) {
                try { connection.close(); } catch (RuntimeException ignored) {}
                connection = null;
            }
        }

        void finish(int status, String text) {
            if (current != this) return;
            stop();
            engine.reply(token,status == 200,status,text);
        }

        @Override public void onScanFailed(int error) {
            if (scanner != null) finish(503,"Scan failed");
        }

        @Override public void onScanResult(int type, ScanResult result) {
            if (current != this || scanner == null) return;
            stopScan();
            if (characteristic == null) { finish(200,Integer.toString(result.getRssi())); return; }
            try {
                connection = result.getDevice().connectGatt(activity,false,callback,BluetoothDevice.TRANSPORT_LE);
                if (connection == null) finish(503,"Connection unavailable");
            } catch (RuntimeException e) { finish(503,"Connection unavailable"); }
        }

        final BluetoothGattCallback callback = new BluetoothGattCallback() {
            @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
                main.post(() -> {
                    if (g != connection) return;
                    try {
                        if (status != 0 || state != BluetoothProfile.STATE_CONNECTED || !g.discoverServices())
                            finish(503,"Connection failed");
                    } catch (RuntimeException e) { finish(503,"Discovery failed"); }
                });
            }

            @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
                main.post(() -> {
                    if (g != connection) return;
                    try {
                        BluetoothGattService found = g.getService(service);
                        BluetoothGattCharacteristic field = found == null ? null : found.getCharacteristic(characteristic);
                        if (status != 0 || field == null) finish(404,"Characteristic missing");
                        else if (!g.readCharacteristic(field)) finish(503,"Read unavailable");
                    } catch (RuntimeException e) { finish(503,"Read failed"); }
                });
            }

            @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic field, int status) {
                onCharacteristicRead(g,field,field.getValue(),status);
            }

            @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic field, byte[] value, int status) {
                main.post(() -> {
                    if (g != connection) return;
                    if (status == 0 && value != null) finish(200,Base64.encodeToString(value,Base64.NO_WRAP));
                    else finish(503,"Read failed");
                });
            }
        };
    }
}
