package com.wildhelp.wildlife;

import android.app.Activity;
import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.webkit.JavascriptInterface;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.View;
import android.graphics.Color;

public class MainActivity extends Activity implements SensorEventListener {

    private WebView game;
    private WildAuth auth;
    private SensorManager sensors;
    private Sensor counter;
    private SharedPreferences steps;
    private volatile boolean registered;
    private static final int STEP_PERMISSION = 501;

    private String day() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private boolean permitted() {
        return Build.VERSION.SDK_INT < 29 ||
            checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
    }

    private void startCounter() {
        if (counter != null && permitted() && !registered) {
            registered = sensors.registerListener(this, counter, SensorManager.SENSOR_DELAY_NORMAL);
        }
    }

    public class StepBridge {
        @JavascriptInterface public String getDate() { return day(); }
        @JavascriptInterface public int getSteps() {
            return day().equals(steps.getString("day", "")) ? steps.getInt("count", 0) : 0;
        }
        @JavascriptInterface public String getStatus() {
            if (counter == null) return "unsupported";
            if (!permitted()) return "permission";
            return registered ? "active" : "unavailable";
        }
        @JavascriptInterface public void requestPermission() {
            runOnUiThread(() -> {
                if (counter != null && !permitted() && Build.VERSION.SDK_INT >= 29)
                    requestPermissions(new String[]{Manifest.permission.ACTIVITY_RECOGNITION}, STEP_PERMISSION);
                else startCounter();
            });
        }
    }

    public class AccountBridge {
        @JavascriptInterface public String getState() {
            return auth == null ? "{}" : auth.getState();
        }
        @JavascriptInterface public void signIn() {
            runOnUiThread(() -> { if (auth != null) auth.signIn(); });
        }
        @JavascriptInterface public void signOut() {
            runOnUiThread(() -> { if (auth != null) auth.logout(); });
        }
    }

    @Override public void onSensorChanged(SensorEvent event) {
        if (event.sensor.getType() != Sensor.TYPE_STEP_COUNTER || event.values.length == 0) return;
        long raw = (long) event.values[0];
        String today = day();
        String previousDay = steps.getString("day", "");
        long previous = steps.getLong("raw", -1);
        int count = today.equals(previousDay) ? steps.getInt("count", 0) : 0;
        if (today.equals(previousDay) && previous >= 0 && raw >= previous) {
            count = (int) Math.min(Integer.MAX_VALUE, count + raw - previous);
        }
        steps.edit().putString("day", today).putLong("raw", raw).putInt("count", count).apply();
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == STEP_PERMISSION) startCounter();
    }

    @Override protected void onResume() {
        super.onResume();
        if (sensors != null) startCounter();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN |
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );

        steps = getSharedPreferences("wildlife_steps", MODE_PRIVATE);
        sensors = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        counter = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);

        game = new WebView(this);
        game.setBackgroundColor(Color.BLACK);
        game.getSettings().setJavaScriptEnabled(true);
        game.getSettings().setDomStorageEnabled(true);
        game.getSettings().setAllowFileAccess(false);
        game.getSettings().setAllowContentAccess(false);
        game.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) {
                return true;
            }
        });
        game.addJavascriptInterface(new StepBridge(), "WildSteps");

        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.addView(game, new android.widget.FrameLayout.LayoutParams(-1, -1));
        if (!BuildConfig.DEV_MODE) {
            auth = new WildAuth(this, null, () -> {
                if (game != null) game.evaluateJavascript(
                    "if(window.wildAccountChanged)window.wildAccountChanged()", null);
            });
            game.addJavascriptInterface(new AccountBridge(), "WildAccount");
        }
        setContentView(root);

        game.loadUrl(
            "file:///android_asset/wild-life.html" + (BuildConfig.DEV_MODE ? "?dev=1" : "")
        );
    }

    @Override
    protected void onDestroy() {
        if (sensors != null && registered) {
            sensors.unregisterListener(this);
            registered = false;
        }
        if (auth != null) auth.close();
        if (game != null) {
            game.removeJavascriptInterface("WildSteps");
            game.removeJavascriptInterface("WildAccount");
            game.destroy();
            game = null;
        }
        super.onDestroy();
    }
}
