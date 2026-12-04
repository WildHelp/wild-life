package com.wildhelp.wildlife;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.View;
import android.graphics.Color;

public class MainActivity extends Activity {

    private WebView game;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN |
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );

        game = new WebView(this);
        game.setBackgroundColor(Color.BLACK);
        game.getSettings().setJavaScriptEnabled(true);
        game.getSettings().setDomStorageEnabled(true);
        game.getSettings().setAllowFileAccess(false);
        game.getSettings().setAllowContentAccess(false);
        game.setWebViewClient(new WebViewClient());

        setContentView(game);

        game.loadUrl(
            "file:///android_asset/wild-life.html" + (BuildConfig.DEV_MODE ? "?dev=1" : "")
        );
    }

    @Override
    protected void onDestroy() {
        if (game != null) {
            game.destroy();
        }
        super.onDestroy();
    }
}
