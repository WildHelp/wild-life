package com.wildhelp.wildlife;

import android.app.Activity;
import com.android.billingclient.api.*;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

// Catalog only. No purchase launch, acknowledgement, consumption or local credit.
final class WildBillingCatalog implements AutoCloseable {
    private static final String[] IDS = {"wild_coins_100","wild_coins_250","wild_coins_500","wild_coins_1650"};
    private final Activity activity;
    private final BillingClient client;
    private boolean closed, connecting, querying;
    private volatile String snapshot = "{}";

    WildBillingCatalog(Activity activity) {
        this.activity = activity;
        client = BillingClient.newBuilder(activity)
            .setListener((result, purchases) -> { /* Checkout is not enabled. */ })
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection().build();
    }

    String getSnapshot() { return snapshot; }
    void refresh() {
        activity.runOnUiThread(() -> {
            if (closed || connecting || querying) return;
            if (client.isReady()) { query(); return; }
            connecting = true;
            client.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(BillingResult result) {
                    activity.runOnUiThread(() -> {
                        connecting = false;
                        if (closed) return;
                        if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) query();
                        else snapshot = "{}";
                    });
                }
                @Override public void onBillingServiceDisconnected() {
                    activity.runOnUiThread(() -> { connecting = false; snapshot = "{}"; });
                }
            });
        });
    }
    private void query() {
        if (closed || querying) return;
        querying = true;
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String id : IDS) products.add(QueryProductDetailsParams.Product.newBuilder()
            .setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(products).build(),
            (result, details) -> activity.runOnUiThread(() -> {
                querying = false;
                if (closed) return;
                JSONObject prices = new JSONObject();
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && details != null) {
                    for (ProductDetails product : details.getProductDetailsList()) {
                        ProductDetails.OneTimePurchaseOfferDetails offer = product.getOneTimePurchaseOfferDetails();
                        if (offer == null) continue;
                        for (String id : IDS) if (id.equals(product.getProductId())) {
                            try { prices.put(id, offer.getFormattedPrice()); }
                            catch (org.json.JSONException ignored) {}
                        }
                    }
                }
                snapshot = prices.toString();
            }));
    }
    @Override public void close() {
        closed = true;
        snapshot = "{}";
        client.endConnection();
    }
}
