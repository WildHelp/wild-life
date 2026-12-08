package com.wildhelp.wildlife;

import android.app.Activity;
import com.google.android.libraries.ads.mobile.sdk.MobileAds;
import com.google.android.libraries.ads.mobile.sdk.initialization.InitializationConfig;
import com.google.android.libraries.ads.mobile.sdk.common.*;
import com.google.android.libraries.ads.mobile.sdk.rewarded.*;
import com.google.android.ump.*;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

// Test IDs only. Do not enable before SSV, consent and device acceptance.
final class WildRewardedAds {
    private static final boolean ROLLOUT = false;
    private static final String INTERNAL_TEST_DEVICE_ID = "";
    private static final String APP_ID = "ca-app-pub-3940256099942544~3347511713";
    private static final String UNIT_ID = "ca-app-pub-3940256099942544/5224354917";
    private final Activity activity;
    private final ConsentInformation consent;
    private boolean closed, foreground, consentRequested, consentChecked, initializing, initialized, busy, testDevice;
    WildRewardedAds(Activity activity) {
        this.activity=activity;
        consent=UserMessagingPlatform.getConsentInformation(activity);
    }
    boolean available(){return ROLLOUT&&!closed;}
    private boolean active(){return available()&&!activity.isFinishing()&&!activity.isDestroyed();}
    private boolean canLoad(){return active()&&foreground&&consentChecked&&consent.canRequestAds()&&initialized&&testDevice;}
    void resume(){foreground=true;if(!consentRequested)start();}
    void pause(){foreground=false;}
    private void start(){
        if(!active()||!foreground||consentRequested)return;
        if(!INTERNAL_TEST_DEVICE_ID.matches("[0-9A-Fa-f]{32}"))return;
        // The declared audience is 13–15. Until a separately reviewed age flow exists,
        // apply under-age treatment conservatively to every test request.
        RequestConfiguration config=new RequestConfiguration.Builder()
            .setMaxAdContentRating(RequestConfiguration.MaxAdContentRating.MAX_AD_CONTENT_RATING_G)
            .setTagForUnderAgeOfConsent(RequestConfiguration.TagForUnderAgeOfConsent.TAG_FOR_UNDER_AGE_OF_CONSENT_TRUE)
            .setTestDeviceIds(java.util.Collections.singletonList(INTERNAL_TEST_DEVICE_ID)).build();
        if(!config.isTestDevice(activity))return;
        MobileAds.setRequestConfiguration(config);
        testDevice=true;
        consentRequested=true;
        consent.requestConsentInfoUpdate(activity,new ConsentRequestParameters.Builder().setTagForUnderAgeOfConsent(true).build(),
            ()->UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity,error->{
                if(!active())return;
                consentChecked=error==null;
                initializeIfAllowed();
            }),error->{consentChecked=false;});
    }
    private void initializeIfAllowed(){
        if(!active()||!consentChecked||!consent.canRequestAds()||initializing||initialized)return;
        initializing=true;
        new Thread(()->{
            try{
                MobileAds.initialize(activity,new InitializationConfig.Builder(APP_ID).build(),status->
                    activity.runOnUiThread(()->{initializing=false;if(active())initialized=true;}));
            }catch(Exception e){activity.runOnUiThread(()->initializing=false);}
        },"wild-ad-init").start();
    }
    boolean privacyRequired(){return available()&&consent.getPrivacyOptionsRequirementStatus()==ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;}
    void privacy(Consumer<String> result){
        if(!active()||!foreground||busy||!privacyRequired()){result.accept("unavailable");return;}
        busy=true;
        UserMessagingPlatform.showPrivacyOptionsForm(activity,error->{
            busy=false;
            consentChecked=error==null;
            initializeIfAllowed();
            result.accept(error==null?"privacy_updated":"unavailable");
        });
    }
    // Load only after an explicit tap. Issue the server attempt only when an ad
    // is ready; a failure/no fill cannot create an entitlement.
    interface AttemptIssuer {void issue(Consumer<String> attempt);}
    void watch(BooleanSupplier eligible,AttemptIssuer issuer,Consumer<String> status){
        if(!canLoad()||busy||!eligible.getAsBoolean()){status.accept("unavailable");return;}
        busy=true;
        status.accept("loading");
        try{
            RewardedAd.load(new AdRequest.Builder(UNIT_ID).build(),new AdLoadCallback<RewardedAd>(){
                @Override public void onAdLoaded(RewardedAd ad){
                    activity.runOnUiThread(()->{
                        if(!canLoad()||!eligible.getAsBoolean()){finish(status,"unavailable");return;}
                        issuer.issue(attempt->activity.runOnUiThread(()->{
                            if(!canLoad()||!eligible.getAsBoolean()||attempt==null||!attempt.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")){finish(status,"unavailable");return;}
                            show(ad,attempt,status);
                        }));
                    });
                }
                @Override public void onAdFailedToLoad(LoadAdError error){activity.runOnUiThread(()->finish(status,"no_fill"));}
            });
        }catch(Exception e){finish(status,"unavailable");}
    }
    private void show(RewardedAd ad,String attempt,Consumer<String> status){
        try{
            ad.setServerSideVerificationOptions(new ServerSideVerificationOptions("",attempt));
            ad.setAdEventCallback(new RewardedAdEventCallback(){
                @Override public void onAdDismissedFullScreenContent(){activity.runOnUiThread(()->finish(status,"dismissed"));}
                @Override public void onAdFailedToShowFullScreenContent(FullScreenContentError error){activity.runOnUiThread(()->finish(status,"unavailable"));}
            });
            // Native earned callback is informational ONLY: no local grant.
            ad.show(activity,reward->activity.runOnUiThread(()->{if(active())status.accept("awaiting_verification");}));
        }catch(Exception e){finish(status,"unavailable");}
    }
    private void finish(Consumer<String> status,String value){busy=false;if(active())status.accept(value);}
    void close(){closed=true;busy=false;}
}
