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
    private boolean closed, connecting, querying, recovering;
    private volatile String snapshot = "{}";

    WildBillingCatalog(Activity activity) {
        this.activity = activity;
        client = BillingClient.newBuilder(activity)
            .setListener((result, purchases) -> activity.runOnUiThread(() -> inspectPurchases(result, purchases)))
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection().build();
    }

    // Receipt inspection is native-only. No verification request or credit is
    // dispatched until the paid wallet rollout and account binding are ready.
    interface ReceiptReceiver {
        void accept(String accountId, String productId, String purchaseToken);
    }
    private ReceiptReceiver receiptReceiver;
    void setReceiptReceiver(ReceiptReceiver receiver) {
        if (!closed) receiptReceiver = receiver;
    }
    private void inspectPurchases(BillingResult result, List<Purchase> purchases) {
        if (closed || receiptReceiver == null || result == null || purchases == null
                || result.getResponseCode() != BillingClient.BillingResponseCode.OK) return;
        for (Purchase purchase : purchases) {
            if (purchase == null || purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED
                    || purchase.getQuantity() != 1 || purchase.getProducts().size() != 1) continue;
            String product = purchase.getProducts().get(0);
            boolean allowed = false;
            for (String id : IDS) if (id.equals(product)) allowed = true;
            AccountIdentifiers account = purchase.getAccountIdentifiers();
            String owner = account == null ? null : account.getObfuscatedAccountId();
            String token = purchase.getPurchaseToken();
            if (!allowed || owner == null || owner.trim().isEmpty() || owner.length() > 64
                    || token == null || token.trim().isEmpty() || token.length() > 4096) continue;
            receiptReceiver.accept(owner, product, token);
        }
    }

    String getSnapshot() { return snapshot; }
    void refresh() {
        activity.runOnUiThread(() -> {
            if (closed || connecting || querying) return;
            if (client.isReady()) { query(); recoverOwnedPurchases(); return; }
            connecting = true;
            client.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(BillingResult result) {
                    activity.runOnUiThread(() -> {
                        connecting = false;
                        if (closed) return;
                        if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) { query(); recoverOwnedPurchases(); }
                        else snapshot = "{}";
                    });
                }
                @Override public void onBillingServiceDisconnected() {
                    activity.runOnUiThread(() -> { connecting = false; snapshot = "{}"; });
                }
            });
        });
    }
    // Google Play retains completed, unconsumed purchases across app restarts.
    // Query again on connection/refresh; the server remains responsible for
    // verification and idempotency. Pending purchases are filtered by inspection.
    private void recoverOwnedPurchases() {
        if (closed || recovering || !client.isReady()) return;
        recovering = true;
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP).build(),
            (result, purchases) -> activity.runOnUiThread(() -> {
                recovering = false;
                if (!closed) inspectPurchases(result, purchases);
            }));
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
        receiptReceiver = null;
        snapshot = "{}";
        client.endConnection();
    }
}
