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
    private android.speech.tts.TextToSpeech meganSpeech;
    private volatile boolean meganSpeechReady;
    private String meganRequest;
    private boolean meganPaused;

    private void initMeganSpeech() {
        try {
            meganSpeech = new android.speech.tts.TextToSpeech(this, status -> runOnUiThread(() -> {
                if (meganSpeech == null || status != android.speech.tts.TextToSpeech.SUCCESS) return;
                try {
                    java.util.Set<android.speech.tts.Voice> voices = meganSpeech.getVoices();
                    if (voices == null) return;
                    for (android.speech.tts.Voice voice : voices) {
                        if ("uk".equals(voice.getLocale().getLanguage()) && !voice.isNetworkConnectionRequired()
                            && !voice.getFeatures().contains(android.speech.tts.TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
                            && meganSpeech.setVoice(voice) == android.speech.tts.TextToSpeech.SUCCESS) {
                            meganSpeechReady = true;
                            break;
                        }
                    }
                    meganSpeech.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                        @Override public void onStart(String id) {}
                        @Override public void onDone(String id) { runOnUiThread(() -> finishMeganSpeech(id)); }
                        @Override public void onError(String id) { runOnUiThread(() -> finishMeganSpeech(id)); }
                        @Override public void onStop(String id, boolean interrupted) { runOnUiThread(() -> finishMeganSpeech(id)); }
                    });
                } catch (RuntimeException ignored) { meganSpeechReady = false; }
            }));
        } catch (RuntimeException ignored) { meganSpeechReady = false; }
    }

    private void finishMeganSpeech(String id) {
        if (!id.equals(meganRequest)) return;
        meganRequest = null;
        if (game != null && game.getUrl() != null &&
            (game.getUrl().equals("file:///android_asset/wild-life.html") ||
             game.getUrl().equals("file:///android_asset/wild-life.html?dev=1"))) {
            game.evaluateJavascript("if(window.wildMeganSpeechDone550)window.wildMeganSpeechDone550("
                + org.json.JSONObject.quote(id) + ");", null);
        }
    }

    private void stopMeganSpeech() {
        meganRequest = null;
        if (meganSpeech != null) meganSpeech.stop();
    }

    public class MeganBridge {
        @JavascriptInterface public boolean available() { return meganSpeechReady; }
        @JavascriptInterface public void greet(String id, String name, float volume) {
            if (id == null || !id.matches("[0-9]{1,12}") || name == null || name.trim().isEmpty()
                || name.length() > 100) return;
            runOnUiThread(() -> {
                stopMeganSpeech();
                meganRequest = id;
                if (!meganSpeechReady || meganPaused || meganSpeech == null) {
                    finishMeganSpeech(id); return;
                }
                Bundle params = new Bundle();
                params.putFloat(android.speech.tts.TextToSpeech.Engine.KEY_PARAM_VOLUME,
                    Math.max(0f, Math.min(1f, volume)));
                try {
                    int result = meganSpeech.speak("Вітаю, " + name.trim() + "!",
                        android.speech.tts.TextToSpeech.QUEUE_FLUSH, params, id);
                    if (result != android.speech.tts.TextToSpeech.SUCCESS) finishMeganSpeech(id);
                } catch (RuntimeException ignored) { finishMeganSpeech(id); }
            });
        }
        @JavascriptInterface public void stop() { runOnUiThread(() -> stopMeganSpeech()); }
    }
    private WildAuth auth;
    private WildBillingCatalog billingCatalog;
    public class BillingCatalogBridge {
        @JavascriptInterface public String getPrices() { return billingCatalog == null ? "{}" : billingCatalog.getSnapshot(); }
        @JavascriptInterface public void refresh() { runOnUiThread(() -> { if (billingCatalog != null && game != null && trustedGameUrl(game.getUrl())) billingCatalog.refresh(); }); }
        @JavascriptInterface public boolean checkoutAvailable() {
            return billingCatalog != null && billingCatalog.checkoutRolloutEnabled()
                && auth != null && auth.checkoutRolloutEnabled();
        }
        @JavascriptInterface public void buy(String productId,String owner) {
            runOnUiThread(() -> {
                if (!checkoutAvailable() || game == null || !trustedGameUrl(game.getUrl())
                        || isFinishing() || isDestroyed() || !auth.matchesPlayReceiptOwner(owner)) return;
                auth.checkCheckoutReady(owner,ready -> {
                    if (!ready || !checkoutAvailable() || game == null || !trustedGameUrl(game.getUrl())
                            || isFinishing() || isDestroyed() || !auth.matchesPlayReceiptOwner(owner)) return;
                    billingCatalog.prepareCheckout(productId,owner,() ->
                        checkoutAvailable() && game != null && trustedGameUrl(game.getUrl())
                        && !isFinishing() && !isDestroyed() && auth.matchesPlayReceiptOwner(owner));
                });
            });
        }
    }
    private static boolean trustedGameUrl(String url) {
        return ("file:///android_asset/wild-life.html" + (BuildConfig.DEV_MODE ? "?dev=1" : "")).equals(url);
    }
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

    private WildRewardedAds rewardedAds;
    private boolean adEligible(String owner){return auth!=null&&game!=null&&trustedGameUrl(game.getUrl())&&!isFinishing()&&!isDestroyed()&&auth.matchesPlayReceiptOwner(owner);}
    private static boolean validAdPlacement(String placement,String item){
        if(item==null)return false;
        if("coins".equals(placement)||"golden".equals(placement))return item.isEmpty();
        return "temporary".equals(placement)&&java.util.Arrays.asList("shoes","textbook","calculator","notebook","headphones","watch").contains(item);
    }
    private void adResponse(String owner,String function,String raw){
        if(!adEligible(owner))return;
        game.evaluateJavascript("if(typeof window."+function+"==='function')window."+function+"("+org.json.JSONObject.quote(raw)+");",null);
    }
    private void adEvent(String owner,String status){
        if(game==null||!trustedGameUrl(game.getUrl()))return;
        game.evaluateJavascript("if(typeof window.wildAdEvent550==='function')window.wildAdEvent550("+org.json.JSONObject.quote(owner)+","+org.json.JSONObject.quote(status)+");",null);
    }
    public class AccountBridge {
        @JavascriptInterface public boolean rewardedAdsAvailable(){return rewardedAds!=null&&rewardedAds.available();}
        @JavascriptInterface public boolean adPrivacyRequired(){return rewardedAds!=null&&rewardedAds.privacyRequired();}
        @JavascriptInterface public void openAdPrivacy(){runOnUiThread(()->{if(rewardedAdsAvailable()&&game!=null&&trustedGameUrl(game.getUrl()))rewardedAds.privacy(v->adEvent("privacy",v));});}
        @JavascriptInterface public void requestAdState(String owner){
            runOnUiThread(()->{
                if(!rewardedAdsAvailable()||!adEligible(owner))return;
                try{auth.requestAdAction(owner,new org.json.JSONObject().put("action","state"),raw->adResponse(owner,"wildReceiveAdState550",raw));}catch(Exception ignored){}
            });
        }
        @JavascriptInterface public void watchAd(String owner,String placement,String item){
            runOnUiThread(()->{
                if(!rewardedAdsAvailable()||!adEligible(owner)||!validAdPlacement(placement,item)){adEvent(owner,"unavailable");return;}
                rewardedAds.watch(()->adEligible(owner),callback->{
                    try{
                        org.json.JSONObject payload=new org.json.JSONObject().put("action","issue").put("placement",placement).put("item",item);
                        auth.requestAdAction(owner,payload,raw->{
                            String attempt=null;
                            try{org.json.JSONObject response=new org.json.JSONObject(raw);
                                if(owner.equals(response.optString("accountId"))&&"issued".equals(response.optString("status")))attempt=response.optString("attempt_id",null);
                            }catch(Exception ignored){}
                            callback.accept(attempt);
                        });
                    }catch(Exception ignored){callback.accept(null);}
                },status->adEvent(owner,status));
            });
        }
        @JavascriptInterface public void requestAdDelivery(String owner,String attempt,long revision,String localRaw){
            runOnUiThread(()->{
                if(!rewardedAdsAvailable()||!adEligible(owner)||attempt==null||
                    !attempt.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")||
                    revision<1||revision>9007199254740991L||localRaw==null||localRaw.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>262144)return;
                try{
                    org.json.JSONObject payload=new org.json.JSONObject().put("action","deliver").put("attempt_id",attempt)
                        .put("revision",revision).put("payload",new org.json.JSONObject(localRaw));
                    auth.requestAdAction(owner,payload,raw->adResponse(owner,"wildReceiveAdDelivery550",raw));
                }catch(Exception ignored){}
            });
        }
        @JavascriptInterface public boolean paidCaseAvailable() {
            return auth != null && auth.paidCaseAvailable();
        }
        @JavascriptInterface public void requestPaidCaseAction(String owner,String action,String operation,String target,int quantity) {
            runOnUiThread(() -> {
                if (auth == null || game == null || !trustedGameUrl(game.getUrl())) return;
                auth.requestPaidCaseAction(owner,action,operation,target,quantity,raw -> {
                    if (game == null || auth == null || !trustedGameUrl(game.getUrl())
                            || !auth.matchesPlayReceiptOwner(owner)) return;
                    game.evaluateJavascript("if(typeof window.wildReceivePaidCaseAction==='function')window.wildReceivePaidCaseAction("
                        + org.json.JSONObject.quote(raw) + ");", null);
                });
            });
        }
        @JavascriptInterface public void requestPaidXpDelivery(String owner,String opening,long revision,String localRaw) {
            runOnUiThread(() -> {
                if(auth == null || game == null || !trustedGameUrl(game.getUrl())) return;
                auth.requestPaidXpDelivery(owner,opening,revision,localRaw,raw -> {
                    if(game == null || auth == null || !trustedGameUrl(game.getUrl())
                        || !auth.matchesPlayReceiptOwner(owner)) return;
                    game.evaluateJavascript("if(typeof window.wildReceivePaidXpDelivery==='function')window.wildReceivePaidXpDelivery("
                        + org.json.JSONObject.quote(raw) + ");",null);
                });
            });
        }
        @JavascriptInterface public void requestPaidCaseState(String owner) {
            runOnUiThread(() -> {
                if (auth == null || game == null || !trustedGameUrl(game.getUrl())) return;
                auth.requestPaidCaseState(owner, raw -> {
                    if (game == null || auth == null || !trustedGameUrl(game.getUrl())
                            || !auth.matchesPlayReceiptOwner(owner)) return;
                    game.evaluateJavascript("if(typeof window.wildReceivePaidCaseState==='function')window.wildReceivePaidCaseState("
                        + org.json.JSONObject.quote(raw) + ");", null);
                });
            });
        }

        @JavascriptInterface public void openAccountDeletion() {
            runOnUiThread(() -> {
                if (game == null || !trustedGameUrl(game.getUrl())) return;
                try {
                    startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,
                        android.net.Uri.parse("https://wildhelp.github.io/wild-legend-studios/delete-account.html")));
                } catch (android.content.ActivityNotFoundException e) {
                    android.widget.Toast.makeText(MainActivity.this,
                        "Не вдалося відкрити браузер. Скористайтеся сайтом WILD LEGEND STUDIOS.",
                        android.widget.Toast.LENGTH_LONG).show();
                }
            });
        }
        @JavascriptInterface public String getState() {
            return auth == null ? "{}" : auth.getState();
        }
        @JavascriptInterface public void signIn() {
            runOnUiThread(() -> { if (auth != null) auth.signIn(); });
        }
        @JavascriptInterface public void signOut() {
            runOnUiThread(() -> { if (auth != null) auth.logout(); });
        }
        @JavascriptInterface public void deliverPreparedRestore(long expectedRevision) {
            runOnUiThread(() -> {
                if (auth == null || game == null ||
                    !trustedGameUrl(game.getUrl())) return;
                auth.deliverPreparedRestore(expectedRevision, raw -> {
                    if (game == null || !trustedGameUrl(game.getUrl())) return;
                    game.evaluateJavascript(
                        "if(typeof window.wildReceiveCloudRestore==='function')window.wildReceiveCloudRestore("
                        + expectedRevision + "," + org.json.JSONObject.quote(raw) + ");", null);
                });
            });
        }
        // Keep the transfer unavailable until the server contract and rollout are approved.
        private static final boolean GOOGLE_REWARD_TRANSFER_ENABLED = false;
        @JavascriptInterface public boolean rewardTransferAvailable() {
            return GOOGLE_REWARD_TRANSFER_ENABLED;
        }
        @JavascriptInterface public void transferGoogleReward(long expectedRevision, String localRaw) {
            if (!GOOGLE_REWARD_TRANSFER_ENABLED) return;
            runOnUiThread(() -> { if (auth != null) auth.transferGoogleReward(expectedRevision,localRaw); });
        }
        // Test only in the developer flavor. Player releases remain disabled until hosted rollout and acceptance.
        // Server rollout and authenticated account eligibility remain authoritative.
        private static final boolean GOOGLE_REWARD_AUTO_ENABLED = true;
        @JavascriptInterface public boolean automaticRewardAvailable() {
            return GOOGLE_REWARD_AUTO_ENABLED;
        }
        @JavascriptInterface public void requestAutomaticReward(String accountId, String deliveryId,
                long expectedRevision, String localRaw) {
            if (!GOOGLE_REWARD_AUTO_ENABLED) return;
            runOnUiThread(() -> {
                if (auth == null || game == null ||
                    !trustedGameUrl(game.getUrl())) return;
                auth.deliverAutomaticReward(accountId, deliveryId, expectedRevision, localRaw, raw -> {
                    if (game == null || !trustedGameUrl(game.getUrl())) return;
                    game.evaluateJavascript(
                        "if(typeof window.wildReceiveAutomaticReward==='function')window.wildReceiveAutomaticReward("
                        + org.json.JSONObject.quote(raw) + ");", null);
                });
            });
        }
        @JavascriptInterface public void prepareCloudRestore(long expectedRevision) {
            runOnUiThread(() -> { if (auth != null) auth.prepareCloudRestore(expectedRevision); });
        }
        @JavascriptInterface public void previewCloudSave() {
            runOnUiThread(() -> { if (auth != null) auth.previewCloudSave(); });
        }
        @JavascriptInterface public void backupLocalGame(String payload, long expectedRevision) {
            runOnUiThread(() -> { if (auth != null) auth.backupLocalGame(payload, expectedRevision); });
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
        if (billingCatalog != null) billingCatalog.refresh();
        if (rewardedAds != null) rewardedAds.resume();
        meganPaused = false;
        if (sensors != null) startCounter();
    }

    @Override protected void onPause() {
        if (rewardedAds != null) rewardedAds.pause();
        meganPaused = true;
        String id = meganRequest;
        stopMeganSpeech();
        if (id != null) { meganRequest = id; finishMeganSpeech(id); }
        super.onPause();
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
        // Megan's local, prerecorded tutorial must continue between game screens without a second tap.
        game.getSettings().setMediaPlaybackRequiresUserGesture(false);
        game.getSettings().setAllowFileAccess(false);
        game.getSettings().setAllowContentAccess(false);
        game.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (view == game && url.equals("file:///android_asset/wild-life.html" +
                        (BuildConfig.DEV_MODE ? "?dev=1" : ""))) {
                    view.evaluateJavascript("requestAnimationFrame(function(){requestAnimationFrame(function(){if(window.WildStartup)WildStartup.painted()})})", null);
                }

                if (view == game && trustedGameUrl(url)) {
                    if (billingCatalog != null) view.evaluateJavascript("(function(){if(window.__wildCatalog550||!window.WildBillingCatalog)return;window.__wildCatalog550=true;var packs={'89 грн':'wild_coins_100','150 грн':'wild_coins_250','300 грн':'wild_coins_500','900 грн':'wild_coins_1650'},active=false,ticks=0;function update(){var root=document.querySelector('#app[data-view54=\"coins\"]');if(!root){active=false;return;}if(!active){active=true;ticks=0;try{WildBillingCatalog.refresh()}catch(e){}}if(++ticks%60===0){try{WildBillingCatalog.refresh()}catch(e){}}var prices={};try{prices=JSON.parse(WildBillingCatalog.getPrices())||{}}catch(e){}root.querySelectorAll('button').forEach(function(b){var label=b.dataset.playFallback550||b.textContent.trim();if(!Object.prototype.hasOwnProperty.call(packs,label))return;b.dataset.playFallback550=label;var p=prices[packs[label]],priced=typeof p==='string'&&p.length>0&&p.length<100,next=priced?p:label;if(b.textContent!==next)b.textContent=next;var st={};try{st=JSON.parse(WildAccount.getState())||{}}catch(e){}var ready=false;try{ready=priced&&WildBillingCatalog.checkoutAvailable()&&!!st.connected&&!st.busy&&!!st.accountId}catch(e){}b.disabled=!ready;b.onclick=function(){if(b.disabled)return;var a={};try{a=JSON.parse(WildAccount.getState())||{};if(a.connected&&!a.busy&&a.accountId)WildBillingCatalog.buy(packs[label],a.accountId)}catch(e){}};});}setInterval(update,500);update();})();", null);
                    view.evaluateJavascript(
                    "(function(){\n" +
                    "  if(!window.WildAccount || window.wildStartAccount550) return;\n" +
                    "  window.wildStartAccount550=true;\n" +
                    "  var css=document.createElement('style');\n" +
                    "  css.textContent='#app.new54.approvedSelect54 .approvedRoot54.wildAccountRoot550{grid-template-rows:clamp(95px,14dvh,142px) minmax(0,1fr) auto!important} @media(max-height:720px){#app.new54.approvedSelect54 .approvedRoot54.wildAccountRoot550{grid-template-rows:86px minmax(0,1fr) auto!important}} #app.new54.approvedSelect54 .wildAccountRoot550 .approvedStatus54{bottom:47px} .wildAccountRow550{display:flex;align-items:center;justify-content:center;gap:7px;min-width:0;padding:3px 0;flex-wrap:wrap} .wildAccountRow550 .wildGoogle550{display:inline-flex!important;align-items:center;justify-content:center;gap:7px;width:auto!important;min-height:36px!important;max-width:100%;margin:0!important;padding:5px 12px!important;border:1px solid #c79b55!important;border-radius:8px!important;background:linear-gradient(180deg,#39291e,#151015 65%,#251710)!important;color:#ffe5b0!important;font:700 12px system-ui,sans-serif!important;box-shadow:inset 0 1px #f3ce8155,0 2px 5px #0008!important;text-shadow:none!important} .wildGoogle550:disabled{opacity:.65} .wildGoogle550:focus-visible{outline:2px solid #fff0bd;outline-offset:2px} .wildGoogleMark550{background:#fff;border-radius:50%;color:#4285f4;font:bold 15px Arial;display:inline-grid;place-items:center;width:20px;height:20px;flex:none} .wildAccountHint550{font:11px system-ui,sans-serif;color:#dfcbb0;text-align:center;max-width:100%;overflow-wrap:anywhere} .wildAccountHint550:empty{display:none}';\n" +
                    "  document.head.append(css);\n" +
                    "  function state(){try{return JSON.parse(WildAccount.getState())||{};}catch(e){return {};}}\n" +
                    "  function sync(){\n" +
                    "    var st=state();\n" +
                    "    document.querySelectorAll('.wildAccountRow550').forEach(function(row){\n" +
                    "      var b=row.querySelector('button'),t=row.querySelector('.wildGoogleText550'),hint=row.querySelector('.wildAccountHint550');\n" +
                    "      var label=st.busy?'Підключення…':st.connected?'Акаунт Google':'Увійти через Google';\n" +
                    "      if(t.textContent!==label)t.textContent=label;\n" +
                    "      b.disabled=!!st.busy || (!!st.connected && typeof window.wildOpenAccount550!=='function');\n" +
                    "      var note=st.busy?'':st.connected?'Google підключено':'Вхід необов’язковий';\n" +
                    "      if(hint.textContent!==note)hint.textContent=note;\n" +
                    "    });\n" +
                    "  }\n" +
                    "  function mount(target,isStart){\n" +
                    "    if(!target||target.querySelector(':scope > .wildAccountRow550'))return;\n" +
                    "    var row=document.createElement('div');row.className='wildAccountRow550';\n" +
                    "    var b=document.createElement('button');b.type='button';b.className='wildGoogle550';\n" +
                    "    var g=document.createElement('span');g.className='wildGoogleMark550';g.setAttribute('aria-hidden','true');g.textContent='G';\n" +
                    "    var t=document.createElement('span');t.className='wildGoogleText550';\n" +
                    "    b.append(g,t);b.addEventListener('click',function(){if(b.disabled)return;if(typeof window.wildOpenAccount550==='function')window.wildOpenAccount550();else WildAccount.signIn();});\n" +
                    "    var hint=document.createElement('span');hint.className='wildAccountHint550';hint.setAttribute('role','status');\n" +
                    "    row.append(b,hint);if(isStart)target.classList.add('wildAccountRoot550');target.append(row);\n" +
                    "  }\n" +
                    "  function refresh(){\n" +
                    "    mount(document.querySelector('#app.approvedSelect54 .approvedRoot54'),true);\n" +
                    "    mount(document.querySelector('.welcome525 article'),false);\n" +
                    "    sync();\n" +
                    "  }\n" +
                    "  window.wildStartAccountChanged550=refresh;\n" +
                    "  var queued=false;\n" +
                    "  new MutationObserver(function(){if(!queued){queued=true;requestAnimationFrame(function(){queued=false;refresh();});}}).observe(document.body,{childList:true,subtree:true});\n" +
                    "  refresh();\n" +
                    "})();\n", null);
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) {
                return true;
            }
        });
        game.addJavascriptInterface(new StepBridge(), "WildSteps");
        game.addJavascriptInterface(new MeganBridge(), "WildMeganSpeech");
        initMeganSpeech();
        if (!BuildConfig.DEV_MODE) {
            billingCatalog = new WildBillingCatalog(this);
            game.addJavascriptInterface(new BillingCatalogBridge(), "WildBillingCatalog");
        }

        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.addView(game, new android.widget.FrameLayout.LayoutParams(-1, -1));
        // Keep native artwork visible until the packaged web page paints its loading screen.
        android.widget.FrameLayout startup = new android.widget.FrameLayout(this);
        startup.setBackgroundColor(Color.rgb(16, 11, 17));
        android.widget.ImageView logo = new android.widget.ImageView(this);
        logo.setImageResource(R.drawable.wild_splash550);
        // Fill the portrait screen without stretching the artwork.
        logo.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);
        android.widget.FrameLayout.LayoutParams logoParams =
            new android.widget.FrameLayout.LayoutParams(-1, -1, android.view.Gravity.CENTER);
        startup.addView(logo, logoParams);
        // Native loading is indeterminate until the web readiness handshake.
        float density = getResources().getDisplayMetrics().density;
        android.widget.FrameLayout track = new android.widget.FrameLayout(this);
        android.graphics.drawable.GradientDrawable trackBg = new android.graphics.drawable.GradientDrawable();
        trackBg.setColor(Color.rgb(25, 11, 19));
        trackBg.setCornerRadius(7 * density);
        trackBg.setStroke(Math.max(1, Math.round(2 * density)), Color.rgb(217, 173, 88));
        track.setBackground(trackBg);
        track.setPadding(Math.round(3 * density), Math.round(3 * density), Math.round(3 * density), Math.round(3 * density));
        android.widget.ProgressBar loading = new android.widget.ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        loading.setIndeterminate(true);
        loading.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(Color.rgb(220, 38, 48)));
        loading.setContentDescription("Завантаження гри");
        track.addView(loading, new android.widget.FrameLayout.LayoutParams(-1, -1));
        int trackWidth = Math.min(Math.round(350 * density), Math.round(getResources().getDisplayMetrics().widthPixels * .76f));
        android.widget.FrameLayout.LayoutParams trackParams =
            new android.widget.FrameLayout.LayoutParams(trackWidth, Math.round(15 * density), android.view.Gravity.BOTTOM | android.view.Gravity.CENTER_HORIZONTAL);
        trackParams.bottomMargin = Math.round(70 * density);
        startup.addView(track, trackParams);
        root.addView(startup, new android.widget.FrameLayout.LayoutParams(-1, -1));
        game.addJavascriptInterface(new Object() {
            @JavascriptInterface public void painted() {
                runOnUiThread(() -> {
                    if (game == null || game.getUrl() == null ||
                        !game.getUrl().equals("file:///android_asset/wild-life.html" +
                            (BuildConfig.DEV_MODE ? "?dev=1" : ""))) return;
                    if (Build.VERSION.SDK_INT >= 23) {
                        game.postVisualStateCallback(1L, new WebView.VisualStateCallback() {
                            @Override public void onComplete(long id) {
                                root.removeView(startup);
                            }
                        });
                    } else root.removeView(startup);
                });
            }
        }, "WildStartup");

        {
            auth = new WildAuth(this, null, () -> {
                if (game != null) game.evaluateJavascript(
                    "try{if(window.wildAccountChanged)window.wildAccountChanged()}finally{if(window.wildStartAccountChanged550)window.wildStartAccountChanged550()}", null);
            });
            if (billingCatalog != null) billingCatalog.setReceiptReceiver((owner, product, token) -> {
                if (auth != null) auth.dispatchPlayReceipt(owner, product, token);
            });
            rewardedAds=new WildRewardedAds(this);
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
        if (billingCatalog != null) { billingCatalog.close(); billingCatalog = null; }
        if (rewardedAds != null) { rewardedAds.close(); rewardedAds=null; }
        if (auth != null) auth.close();
        meganSpeechReady = false;
        stopMeganSpeech();
        if (meganSpeech != null) { meganSpeech.shutdown(); meganSpeech = null; }
        if (game != null) {
            game.removeJavascriptInterface("WildBillingCatalog");
            game.removeJavascriptInterface("WildStartup");
            game.removeJavascriptInterface("WildSteps");
            game.removeJavascriptInterface("WildMeganSpeech");
            game.removeJavascriptInterface("WildAccount");
            game.destroy();
            game = null;
        }
        super.onDestroy();
    }
}
