package com.wildhelp.wildlife;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.widget.Button;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.CustomCredential;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.ClearCredentialException;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import org.json.JSONObject;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

final class WildAuth {
    private static final String CLIENT = "64252430881-jcqr7eoam665u89d4urimhcjmmdfrptv.apps.googleusercontent.com";
    private static final String API = "https://jhtwsvutqglksgjkloiv.supabase.co/auth/v1/";
    private static final String KEY = "sb_publishable_wejBTzoZcfRDMW2YP6VOCA_JHCn0ODj";
    private static final String REST = "https://jhtwsvutqglksgjkloiv.supabase.co/rest/v1/";
    private static final String ALIAS = "wild_auth_session_v1";
    private final Activity activity;
    private final Button button;
    private final Runnable changed;
    private volatile String displayState = "{}";
    private String message = "";
    private final CredentialManager credentials;
    private final SharedPreferences prefs;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final CancellationSignal cancel = new CancellationSignal();
    private volatile boolean closed;
    private JSONObject session;
    private boolean busy;
    private long paidReceiptRevision = 0;
    WildAuth(Activity activity, Button button) { this(activity, button, null); }
    WildAuth(Activity activity, Button button, Runnable changed) {
        this.activity = activity;
        this.button = button;
        this.changed = changed;
        credentials = CredentialManager.create(activity);
        prefs = activity.getSharedPreferences("wild_auth_secure", Activity.MODE_PRIVATE);
        if (button != null) button.setOnClickListener(v -> account());
        label();
        if (prefs.contains("session")) restore();
    }
    private void label() {
        if (button != null) {
            button.setEnabled(!busy);
            button.setText(busy ? "..." : session == null ? "Google · Вхід" : "Акаунт");
        }
        JSONObject user = session == null ? null : session.optJSONObject("user");
        try {
            displayState = new JSONObject().put("busy",busy).put("connected",session != null)
                .put("email",user == null ? "" : user.optString("email", ""))
                .put("accountId",user == null ? "" : user.optString("id", ""))
                .put("walletAvailable",session != null && session.has("wild_wallet_balance"))
                .put("walletBalance",session == null ? 0L : session.optLong("wild_wallet_balance",0L))
                .put("rewardGranted",session != null && session.optBoolean("wild_reward_granted",false))
                .put("cloudAvailable",session != null && session.has("wild_cloud_revision"))
                .put("cloudRevision",session == null ? 0L : session.optLong("wild_cloud_revision",0L))
                .put("cloudPreviewLevel",session == null ? 0 : session.optInt("wild_cloud_preview_level",0))
                .put("cloudPreviewRevision",session == null ? 0L : session.optLong("wild_cloud_preview_revision",0L))
                .put("cloudRestoreReady",session != null && session.has("wild_cloud_restore_payload") && session.optLong("wild_cloud_restore_revision",-1)==session.optLong("wild_cloud_revision",0))
                .put("paidReceiptRevision",paidReceiptRevision)
                .put("message",message).toString();
        } catch (Exception ignored) { displayState = "{}"; }
        if (changed != null) changed.run();
        if (!busy && PAID_RECEIPT_ROLLOUT && !closed) activity.getWindow().getDecorView().post(this::drainPlayReceipts);
    }
    private void done(JSONObject value, String message) {
        activity.runOnUiThread(() -> {
            if (closed) return;
            session = value;
            busy = false;
            this.message = message == null ? "" : message;
            label();
            if (button != null && message != null) new AlertDialog.Builder(activity).setTitle("WILD LIFE")
                .setMessage(message).setPositiveButton("OK", null).show();
        });
    }
    private void account() {
        if (busy || closed) return;
        if (session != null) {
            JSONObject user = session.optJSONObject("user");
            String email = user == null ? "" : user.optString("email", "");
            new AlertDialog.Builder(activity).setTitle("Акаунт WILD LIFE")
                .setMessage(email + "\nАвторизація через Google. Ігровий прогрес поки зберігається на телефоні.")
                .setNegativeButton("Закрити", null).setPositiveButton("Вийти", (d,w) -> logout()).show();
        } else {
            new AlertDialog.Builder(activity).setTitle("Акаунт WILD LIFE")
                .setMessage("Увійдіть через Google або продовжуйте грати без облікового запису.")
                .setNegativeButton("Грати як гість", null).setPositiveButton("Увійти через Google", (d,w) -> signIn()).show();
        }
    }
    String getState() { return displayState; }
    void signIn() {
        if (busy || closed || session != null) return;
        message = "";
        busy = true; label();
        try {
            byte[] random = new byte[32]; new SecureRandom().nextBytes(random);
            final String nonce = Base64.encodeToString(random, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(nonce.getBytes(StandardCharsets.UTF_8));
            StringBuilder hash = new StringBuilder();
            for (byte b : digest) hash.append(String.format(java.util.Locale.US, "%02x", b & 255));
            GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(new GetSignInWithGoogleOption.Builder(CLIENT).setNonce(hash.toString()).build()).build();
            credentials.getCredentialAsync(activity, request, cancel, activity.getMainExecutor(),
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override public void onResult(GetCredentialResponse response) {
                        if (closed) return;
                        try {
                            if (!(response.getCredential() instanceof CustomCredential)) throw new Exception();
                            CustomCredential credential = (CustomCredential) response.getCredential();
                            if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) throw new Exception();
                            String token = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                            worker.execute(() -> {
                                try {
                                    JSONObject data = new JSONObject().put("provider","google").put("id_token",token).put("nonce",nonce);
                                    JSONObject result = post("token?grant_type=id_token",data,null);
                                    save(result);
                                    String note = claimGoogleReward(result,true);
                                    readCloudStatus(result);
                                    done(result,note);
                                } catch (HttpFailure e) {
                                    done(null,"Supabase відхилив вхід (HTTP "+e.status+").");
                                } catch (Exception e) {
                                    done(null,"Помилка обміну або збереження сесії ("+e.getClass().getSimpleName()+").");
                                }
                            });
                        } catch (Exception e) { done(null,"Не вдалося отримати обліковий запис Google."); }
                    }
                    @Override public void onError(GetCredentialException e) {
                        String kind=e.getClass().getSimpleName();
                        done(null,"Google: "+kind+". Перевірте підключення акаунта.");
                    }
                });
        } catch (Exception e) { done(null,"Не вдалося запустити Google-вхід."); }
    }
    // The server is the sole source of truth for the one-time reward.
    // A reward failure must never invalidate an otherwise valid Google session.
    private String claimGoogleReward(JSONObject value, boolean interactive) {
        try {
            JSONObject reward = sessionRpc(value,"rpc/wild_claim_google_login_reward",new JSONObject());
            boolean granted = reward.getBoolean("granted");
            long balance = reward.getLong("balance");
            int coins = reward.getInt("coins_added");
            if (balance < 0 || coins != (granted ? 100 : 0)) throw new Exception();
            value.put("wild_wallet_balance",balance);
            value.put("wild_reward_granted",granted);
            return granted ? "+100 монет у серверний гаманець." :
                interactive ? "Вхід виконано. Нагороду вже отримано." : null;
        } catch (Exception ignored) {
            return "Акаунт підключено. Гаманець недоступний; повторимо після наступного запуску.";
        }
    }
    // Read-only cloud backup check; never apply remote state or expose its payload.
    private void readCloudStatus(JSONObject value) {
        try {
            JSONObject remote = sessionRpc(value,"rpc/wild_get_game_save",new JSONObject());
            long revision = remote.getLong("revision");
            if (revision < 0) throw new Exception();
            value.put("wild_cloud_revision",revision);
        } catch (Exception ignored) {
            value.remove("wild_cloud_revision");
        }
    }
    // Manual, revision-checked backup of untrusted LOCAL game state.
    // Never transfer local coins to the authoritative server wallet.
    // Staging is session-scoped and does not write any local or remote game data.
    private void clearPreparedRestore(JSONObject value) {
        value.remove("wild_cloud_restore_payload");
        value.remove("wild_cloud_restore_revision");
    }
    // DEV candidate only: no WebView bridge or automatic invocation yet.
    // The server RPC must be deployed and explicitly enabled before use.
    // Never add coins locally from the response; restore through existing checks.
    private static boolean sameSaveValue(Object a, Object b) throws Exception {
        if (a == b) return true;
        if (a == null || b == null) return false;
        if (a instanceof JSONObject && b instanceof JSONObject) {
            JSONObject x=(JSONObject)a, y=(JSONObject)b;
            if (x.length()!=y.length()) return false;
            java.util.Iterator<String> keys=x.keys();
            while(keys.hasNext()) {
                String key=keys.next();
                if(!y.has(key)||!sameSaveValue(x.get(key),y.get(key))) return false;
            }
            return true;
        }
        if (a instanceof org.json.JSONArray && b instanceof org.json.JSONArray) {
            org.json.JSONArray x=(org.json.JSONArray)a, y=(org.json.JSONArray)b;
            if(x.length()!=y.length()) return false;
            for(int i=0;i<x.length();i++) if(!sameSaveValue(x.get(i),y.get(i))) return false;
            return true;
        }
        if(a instanceof Number && b instanceof Number)
            return new java.math.BigDecimal(a.toString()).compareTo(new java.math.BigDecimal(b.toString()))==0;
        return a.equals(b);
    }
    void transferGoogleReward(long expectedRevision, String localRaw) {
        if (closed || busy || session == null) return;
        final JSONObject current = session;
        if (expectedRevision <= 0
                || current.optLong("wild_cloud_revision",0) != expectedRevision
                || current.optLong("wild_cloud_preview_revision",0) != expectedRevision) {
            message = "Спочатку перевірте актуальну хмарну копію.";
            label(); return;
        }
        clearPreparedRestore(current);
        busy = true; message = ""; label();
        worker.execute(() -> {
            try {
                if (localRaw == null || localRaw.getBytes(StandardCharsets.UTF_8).length > 262144) throw new Exception();
                JSONObject local = new JSONObject(localRaw);
                JSONObject remote = sessionRpc(current,"rpc/wild_get_game_save",new JSONObject());
                JSONObject cloud = remote.optJSONObject("payload");
                // Compare recursively; PostgreSQL JSONB may reorder object keys.
                if (remote.getLong("revision") != expectedRevision || cloud == null
                        || !sameSaveValue(local,cloud)) {
                    current.remove("wild_cloud_preview_revision");
                    current.remove("wild_cloud_preview_level");
                    readCloudStatus(current);
                    done(current,"Локальний прогрес відрізняється від хмарної копії. Перенесення скасовано."); return;
                }
                JSONObject result = sessionRpc(current,"rpc/wild_transfer_google_reward",
                    new JSONObject().put("p_expected_revision",expectedRevision));
                boolean transferred = result.getBoolean("transferred");
                boolean replayed = result.getBoolean("replayed");
                long revision = result.getLong("transfer_revision");
                if (transferred == replayed || revision <= 0
                        || (transferred && revision != expectedRevision + 1)) throw new Exception();
                current.remove("wild_cloud_preview_revision");
                current.remove("wild_cloud_preview_level");
                current.remove("wild_wallet_balance");
                // Refresh authoritative balances without issuing a second transfer.
                claimGoogleReward(current,false);
                readCloudStatus(current);
                done(current,transferred
                    ? "Бонус додано до хмарної копії. Перевірте її перед відновленням."
                    : "Бонус уже перенесено. Перевірте актуальну хмарну копію.");
            } catch (Exception e) {
                clearPreparedRestore(current);
                current.remove("wild_cloud_revision");
                current.remove("wild_cloud_preview_revision");
                current.remove("wild_cloud_preview_level");
                current.remove("wild_wallet_balance");
                done(current,"Не вдалося підтвердити перенесення бонусу. Локальний прогрес не змінено. Перевірте хмарну копію.");
            }
        });
    }
    // Automatic reward transport candidate. No bridge or public RPC enabled yet.
    void deliverAutomaticReward(String accountId, String deliveryId, long expectedRevision, String raw,
            java.util.function.Consumer<String> delivery) {
        if (closed || busy || session == null || delivery == null) return;
        final JSONObject current = session;
        final JSONObject user = current.optJSONObject("user");
        if (accountId == null || accountId.isEmpty() || user == null
                || !accountId.equals(user.optString("id")) || expectedRevision < 0) return;
        final JSONObject payload;
        try {
            if (deliveryId == null || !java.util.UUID.fromString(deliveryId).toString().equalsIgnoreCase(deliveryId)
                    || raw == null || raw.getBytes(StandardCharsets.UTF_8).length > 262000) throw new Exception();
            payload = new JSONObject(raw);
        } catch (Exception e) { return; }
        clearPreparedRestore(current);
        busy = true; message = ""; label();
        worker.execute(() -> {
            try {
                JSONObject result = sessionRpc(current,"rpc/wild_auto_google_reward",
                    new JSONObject().put("p_delivery",deliveryId)
                    .put("p_expected_revision",expectedRevision).put("p_payload",payload));
                String status = result.getString("status");
                if (!java.util.Arrays.asList("delivered","already_received","save_conflict","recovery_required").contains(status))
                    throw new Exception();
                if ("delivered".equals(status)) {
                    JSONObject updated = result.getJSONObject("payload");
                    long revision = result.getLong("revision");
                    if (revision != (expectedRevision == 0 ? 2 : expectedRevision + 1)
                            || updated.toString().getBytes(StandardCharsets.UTF_8).length > 262144) throw new Exception();
                }
                result.put("accountId",accountId).put("deliveryId",deliveryId);
                final String response = result.toString();
                current.remove("wild_cloud_preview_revision");
                current.remove("wild_cloud_preview_level");
                // Refresh authoritative wallet after every reward outcome, including conflicts.
                current.remove("wild_wallet_balance");
                claimGoogleReward(current, false);
                readCloudStatus(current);
                activity.runOnUiThread(() -> {
                    if (closed || session != current || !busy) return;
                    JSONObject activeUser = current.optJSONObject("user");
                    if (activeUser == null || !accountId.equals(activeUser.optString("id"))) {
                        busy = false; label(); return;
                    }
                    busy = false; message = "";
                    delivery.accept(response);
                    label();
                });
            } catch (Exception e) {
                current.remove("wild_cloud_revision");
                done(current,"Не вдалося підтвердити бонус. Незавершену операцію можна повторити.");
            }
        });
    }
    void prepareCloudRestore(long expectedRevision) {
        if (closed || busy || session == null) return;
        final JSONObject current = session;
        clearPreparedRestore(current);
        if (expectedRevision <= 0 || current.optLong("wild_cloud_revision",0) != expectedRevision
                || current.optLong("wild_cloud_preview_revision",0) != expectedRevision) {
            message = "Спочатку перевірте актуальну хмарну копію.";
            label(); return;
        }
        busy = true; message = ""; label();
        worker.execute(() -> {
            try {
                JSONObject remote = sessionRpc(current,"rpc/wild_get_game_save",new JSONObject());
                long revision = remote.getLong("revision");
                if (revision < 0) throw new Exception();
                current.put("wild_cloud_revision",revision);
                if (revision != expectedRevision) {
                    done(current,"Хмарна копія змінилася. Перевірте її повторно."); return;
                }
                JSONObject payload = remote.optJSONObject("payload");
                if (payload == null || payload.isNull("hero") || payload.optInt("level",0)<1
                    || payload.optInt("level",0)!=current.optInt("wild_cloud_preview_level",0)
                    || payload.toString().getBytes(StandardCharsets.UTF_8).length > 262144) {
                    done(current,"Хмарна копія має некоректний формат."); return;
                }
                current.put("wild_cloud_restore_payload",payload);
                current.put("wild_cloud_restore_revision",revision);
                done(current,"Копію підготовлено. Локальний прогрес не змінено.");
            } catch (Exception e) {
                clearPreparedRestore(current);
                current.remove("wild_cloud_revision");
                done(current,"Не вдалося підготувати хмарну копію.");
            }
        });
    }
    // Recheck the prepared revision and fetch it again before handing it to the local game.
    // Delivery is on the UI thread and scoped to the active authenticated session.
    void deliverPreparedRestore(long expectedRevision, java.util.function.Consumer<String> delivery) {
        if (closed || busy || session == null || delivery == null) return;
        final JSONObject current = session;
        final JSONObject prepared = current.optJSONObject("wild_cloud_restore_payload");
        if (expectedRevision <= 0 || prepared == null
                || current.optLong("wild_cloud_restore_revision",0) != expectedRevision
                || current.optLong("wild_cloud_revision",0) != expectedRevision) {
            clearPreparedRestore(current);
            message = "Спочатку підготуйте актуальну копію.";
            label(); return;
        }
        busy = true; message = ""; label();
        worker.execute(() -> {
            try {
                JSONObject remote = sessionRpc(current,"rpc/wild_get_game_save",new JSONObject());
                long revision = remote.getLong("revision");
                JSONObject payload = remote.optJSONObject("payload");
                if (revision != expectedRevision || payload == null
                        || !payload.toString().equals(prepared.toString())) {
                    clearPreparedRestore(current);
                    current.remove("wild_cloud_revision");
                    done(current,"Копія змінилася. Перевірте її повторно."); return;
                }
                final String raw = payload.toString();
                if (raw.getBytes(StandardCharsets.UTF_8).length > 262144) throw new Exception();
                activity.runOnUiThread(() -> {
                    if (closed || session != current || !busy) return;
                    clearPreparedRestore(current);
                    busy = false;
                    message = "Копію передано для локальної перевірки.";
                    label();
                    delivery.accept(raw);
                });
            } catch (Exception e) {
                clearPreparedRestore(current);
                current.remove("wild_cloud_revision");
                done(current,"Не вдалося отримати актуальну копію. Локальний прогрес не змінено.");
            }
        });
    }
    // Preview only: never expose the full snapshot to the WebView or overwrite local progress.
    void previewCloudSave() {
        if (closed || busy || session == null) return;
        final JSONObject current = session;
        clearPreparedRestore(current);
        busy = true; message = ""; label();
        worker.execute(() -> {
            try {
                current.remove("wild_cloud_preview_level");
                current.remove("wild_cloud_preview_revision");
                JSONObject remote = sessionRpc(current,"rpc/wild_get_game_save",new JSONObject());
                long revision = remote.getLong("revision");
                if (revision < 0) throw new Exception();
                current.put("wild_cloud_revision",revision);
                if (revision == 0) { done(current,"Хмарної копії ще немає."); return; }
                JSONObject payload = remote.optJSONObject("payload");
                if (payload == null || payload.isNull("hero") || payload.optInt("level",0)<1)
                    { done(current,"Хмарна копія має некоректний формат."); return; }
                current.put("wild_cloud_preview_level",payload.getInt("level"));
                current.put("wild_cloud_preview_revision",revision);
                done(current,"Хмарну копію перевірено. Локальний прогрес не змінено.");
            } catch (Exception e) {
                current.remove("wild_cloud_revision");
                done(current,"Не вдалося перевірити хмарну копію. Локальний прогрес не змінено.");
            }
        });
    }
    void backupLocalGame(String raw, long expectedRevision) {
        if (closed || busy || session == null) return;
        clearPreparedRestore(session);
        if (!session.has("wild_cloud_revision") || expectedRevision < 0
                || session.optLong("wild_cloud_revision",-1) != expectedRevision) {
            message = "Стан копії змінився. Перевірте його перед збереженням.";
            label(); return;
        }
        final JSONObject payload;
        try {
            if (raw == null || raw.length() > 262144 ||
                raw.getBytes(StandardCharsets.UTF_8).length > 262144) throw new Exception();
            payload = new JSONObject(raw);
            if (payload.length() == 0 || !payload.has("hero") || payload.isNull("hero")
                    || payload.optInt("level",0) < 1) throw new Exception();
        } catch (Exception e) {
            message = "Немає коректного локального прогресу для копіювання.";
            label(); return;
        }
        final JSONObject current = session;
        busy = true; message = ""; label();
        worker.execute(() -> {
            try {
                JSONObject result = sessionRpc(current,"rpc/wild_put_game_save",
                    new JSONObject().put("p_expected_revision",expectedRevision).put("p_payload",payload));
                if (result.optBoolean("saved",false) && result.getLong("revision") == expectedRevision + 1) {
                    current.put("wild_cloud_revision",result.getLong("revision"));
                    done(current,"Прогрес збережено в хмарі.");
                } else {
                    // A conflict must never trigger an automatic overwrite.
                    current.remove("wild_cloud_revision");
                    done(current,"Копія змінилася. Натисніть «Перевірити хмарну копію» перед повторним збереженням.");
                }
            } catch (Exception e) {
                // A lost response may mean the server already committed the write.
                current.remove("wild_cloud_revision");
                done(current,"Не вдалося підтвердити збереження. Локальний прогрес не змінено. Натисніть «Перевірити хмарну копію» перед повторним збереженням.");
            }
        });
    }
    // All authenticated RPCs run on the single worker. Refresh before a request,
    // preserving the session object's identity and local cloud revision metadata.
    private void refreshActiveSession(JSONObject current) throws Exception {
        if (closed) throw new Exception("Session closed");
        String userId = current.getJSONObject("user").getString("id");
        JSONObject renewed = post("token?grant_type=refresh_token",
            new JSONObject().put("refresh_token",current.getString("refresh_token")),null);
        if (!userId.equals(renewed.getJSONObject("user").getString("id")))
            throw new Exception("Session identity changed");
        save(renewed);
        current.put("access_token",renewed.getString("access_token"));
        current.put("refresh_token",renewed.getString("refresh_token"));
        current.put("user",renewed.getJSONObject("user"));
        current.put("expires_at",renewed.optLong("expires_at",0));
    }
    private JSONObject sessionRpc(JSONObject current, String path, JSONObject data) throws Exception {
        return authenticatedPost(current, REST, path, data);
    }
    // Must be called on the UI thread. Reject receipts for a different account
    // or while authentication is changing. This does not authorize checkout.
    boolean matchesPlayReceiptOwner(String owner) {
        if (closed || busy || session == null || owner == null || owner.isEmpty()) return false;
        JSONObject user = session.optJSONObject("user");
        return user != null && owner.equals(user.optString("id", ""));
    }
    // Keep disabled until authoritative paid delivery and server rollout are ready.
    private static final boolean PAID_RECEIPT_ROLLOUT = false;
    // UI-thread queue; Google Play remains the durable source for unconsumed
    // receipts. Keep failed receipts for rediscovery on the next Play refresh,
    // rather than looping immediately or writing raw tokens to disk.
    private final java.util.LinkedHashMap<String, PlayReceipt> pendingPlayReceipts =
        new java.util.LinkedHashMap<>();
    private static final class PlayReceipt {
        final String owner, product, token;
        PlayReceipt(String owner, String product, String token) {
            this.owner=owner; this.product=product; this.token=token;
        }
    }
    void dispatchPlayReceipt(String owner, String product, String token) {
        if (!PAID_RECEIPT_ROLLOUT || closed || owner == null || owner.isEmpty()
                || token == null || token.isEmpty() || token.length() > 4096) return;
        if (!pendingPlayReceipts.containsKey(token) && pendingPlayReceipts.size() < 128)
            pendingPlayReceipts.put(token, new PlayReceipt(owner, product, token));
        drainPlayReceipts();
    }
    private void drainPlayReceipts() {
        if (!PAID_RECEIPT_ROLLOUT || closed || busy || session == null) return;
        PlayReceipt selected = null;
        for (PlayReceipt receipt : pendingPlayReceipts.values()) {
            if (matchesPlayReceiptOwner(receipt.owner)) { selected = receipt; break; }
        }
        if (selected == null) return;
        final PlayReceipt receipt = selected;
        final JSONObject current = session;
        busy = true; label();
        worker.execute(() -> {
            String note;
            try {
                JSONObject response = verifyPlayReceipt(current, receipt.product, receipt.token);
                if (response.optBoolean("rejected",false) && "receipt_voided".equals(response.optString("reason"))
                    && !response.optBoolean("retry_required",true)) {
                    note = "Покупку відкликано Google Play. Баланс перевірено сервером.";
                } else {
                    if (!response.optBoolean("success", false)) throw new Exception("Receipt rejected");
                    note = response.optBoolean("consumed", false)
                        && !response.optBoolean("retry_required", true)
                        ? "Покупку підтверджено сервером."
                        : "Покупку збережено. Потрібна повторна перевірка.";
                }
            } catch (Exception ignored) {
                note = "Покупку ще не підтверджено. Потрібна повторна перевірка.";
            }
            final String result = note;
            activity.runOnUiThread(() -> {
                if (closed || session != current) return;
                pendingPlayReceipts.remove(receipt.token);
                // The server may have credited or reversed coins even if the
                // final response was lost. Invalidate the WebView snapshot.
                paidReceiptRevision++;
                busy = false; message = result; label();
            });
        });
    }
    // Paid case state is separate from the mutable local save. No rollout yet.
    private static final boolean PAID_CASE_ROLLOUT = false;
    boolean paidCaseAvailable() { return PAID_CASE_ROLLOUT; }

    // Only the native account session can request a checkout readiness check.
    boolean checkoutRolloutEnabled() { return PAID_RECEIPT_ROLLOUT && PAID_CASE_ROLLOUT; }
    void checkCheckoutReady(String owner, java.util.function.Consumer<Boolean> delivery) {
        if (!checkoutRolloutEnabled() || !matchesPlayReceiptOwner(owner) || delivery == null) return;
        final JSONObject current=session;
        busy=true; label();
        worker.execute(() -> {
            boolean ready=false;
            try {
                JSONObject response=authenticatedPost(current,
                    "https://jhtwsvutqglksgjkloiv.supabase.co/functions/v1/",
                    "paid-case-action",new JSONObject().put("action","checkout_ready"));
                ready=response.optBoolean("ready",false);
            } catch(Exception ignored) {}
            final boolean result=ready;
            activity.runOnUiThread(() -> {
                if(closed||session!=current)return;
                busy=false;
                message=result?"":"Покупки тимчасово недоступні. Спробуйте пізніше.";
                label();
                if(matchesPlayReceiptOwner(owner))delivery.accept(result);
            });
        });
    }

    void requestPaidCaseState(String owner, java.util.function.Consumer<String> delivery) {
        if (!PAID_CASE_ROLLOUT || !matchesPlayReceiptOwner(owner) || delivery == null) return;
        final JSONObject current = session;
        busy = true; label();
        worker.execute(() -> {
            String raw = null;
            try {
                JSONObject result = authenticatedPost(current,
                    "https://jhtwsvutqglksgjkloiv.supabase.co/functions/v1/",
                    "paid-case-action", new JSONObject().put("action","state"));
                if (result.optJSONObject("wallet") == null || result.optJSONArray("batches") == null
                        || result.optJSONArray("openings") == null || result.optJSONArray("claims") == null)
                    throw new Exception("Invalid paid state");
                raw = result.put("accountId",owner).toString();
            } catch (Exception ignored) { }
            final String response = raw;
            activity.runOnUiThread(() -> {
                if (closed || session != current) return;
                busy = false;
                message = response == null ? "Серверні нагороди недоступні." : "";
                label();
                if (matchesPlayReceiptOwner(owner) && response != null) delivery.accept(response);
            });
        });
    }
    private static boolean validPaidId(String id) {
        return id != null && id.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    }
    void requestPaidCaseAction(String owner, String action, String operation, String target,
            int quantity, java.util.function.Consumer<String> delivery) {
        if (!PAID_CASE_ROLLOUT || !matchesPlayReceiptOwner(owner) || delivery == null
                || !validPaidId(operation)) return;
        final JSONObject payload = new JSONObject();
        try {
            payload.put("action",action);
            if ("buy".equals(action)) {
                if (!("premium".equals(target)||"equipment".equals(target))
                        || !(quantity==1||quantity==5||quantity==10)) return;
                payload.put("operation_id",operation).put("kind",target).put("quantity",quantity);
            } else if ("open".equals(action)) {
                if (!validPaidId(target)) return;
                payload.put("operation_id",operation).put("batch_id",target);
            } else if ("equip".equals(action)||"unequip".equals(action)) {
                if (!validPaidId(target)) return;
                payload.put("operation_id",operation).put("opening_id",target);
            } else if ("claim".equals(action)||"sell".equals(action)) {
                payload.put("opening_id",operation);
            } else return;
        } catch (Exception ignored) { return; }
        final JSONObject current=session;
        busy=true; label();
        worker.execute(() -> {
            String raw;
            try {
                JSONObject result=authenticatedPost(current,
                    "https://jhtwsvutqglksgjkloiv.supabase.co/functions/v1/",
                    "paid-case-action",payload);
                if(result.optBoolean("rejected",false)) {
                    raw=new JSONObject().put("ok",false).put("rejected",true).put("accountId",owner)
                        .put("operationId",operation).put("action",action).put("reason",result.optString("reason","")).toString();
                } else {
                    if(result.optJSONObject("result")==null)throw new Exception("Invalid paid response");
                    raw=new JSONObject().put("ok",true).put("accountId",owner)
                        .put("operationId",operation).put("action",action).put("result",result.getJSONObject("result")).toString();
                }
            } catch(Exception ignored) {
                try { raw=new JSONObject().put("ok",false).put("accountId",owner)
                    .put("operationId",operation).put("action",action).toString(); }
                catch(Exception impossible){raw="{}";}
            }
            final String response=raw;
            activity.runOnUiThread(() -> {
                if(closed||session!=current)return;
                busy=false; label();
                if(matchesPlayReceiptOwner(owner))delivery.accept(response);
            });
        });
    }
    // XP delivery is separately gated by the paid-case rollout and active account.
    void requestPaidXpDelivery(String owner, String opening, long revision, String localRaw,
            java.util.function.Consumer<String> delivery) {
        if (!PAID_CASE_ROLLOUT || !matchesPlayReceiptOwner(owner) || !validPaidId(opening)
                || revision < 1 || revision > 9007199254740991L || localRaw == null
                || localRaw.getBytes(StandardCharsets.UTF_8).length > 262144 || delivery == null) return;
        final JSONObject payload;
        try {
            payload = new JSONObject().put("action","deliver_xp").put("opening_id",opening)
                .put("revision",revision).put("payload",new JSONObject(localRaw));
        } catch (Exception ignored) { return; }
        final JSONObject current=session;
        busy=true; label();
        worker.execute(() -> {
            String raw;
            try {
                JSONObject response=authenticatedPost(current,
                    "https://jhtwsvutqglksgjkloiv.supabase.co/functions/v1/",
                    "paid-case-action",payload);
                JSONObject envelope=new JSONObject().put("accountId",owner).put("openingId",opening);
                if(response.optBoolean("rejected",false)) {
                    envelope.put("rejected",true).put("reason",response.optString("reason",""));
                } else {
                    JSONObject result=response.getJSONObject("result");
                    if(!opening.equals(result.optString("opening_id")))throw new Exception("XP identity mismatch");
                    String status=result.optString("status");
                    if(!("delivered".equals(status)||"save_conflict".equals(status)||"recovery_required".equals(status)))throw new Exception("Invalid XP status");
                    if("delivered".equals(status)) {
                        if(result.optLong("revision",0)<=revision||result.optJSONObject("payload")==null)throw new Exception("Invalid XP result");
                    }
                    envelope.put("result",result);
                }
                raw=envelope.toString();
            } catch(Exception ignored) {
                try { raw=new JSONObject().put("accountId",owner).put("openingId",opening).toString(); }
                catch(Exception impossible){raw="{}";}
            }
            try { readCloudStatus(current); } catch(Exception ignored) { }
            final String response=raw;
            activity.runOnUiThread(() -> {
                if(closed||session!=current)return;
                busy=false;
                if(matchesPlayReceiptOwner(owner))delivery.accept(response);
                label();
            });
        });
    }
    // Only the authenticated native session may issue or deliver ad rewards.
    void requestAdAction(String owner, JSONObject payload, java.util.function.Consumer<String> delivery) {
        if(delivery==null)return;
        if(!matchesPlayReceiptOwner(owner)||payload==null){delivery.accept("{}");return;}
        final JSONObject current=session;
        busy=true;label();
        worker.execute(()->{
            String raw="{}";
            try{
                JSONObject response=authenticatedPost(current,
                    "https://jhtwsvutqglksgjkloiv.supabase.co/functions/v1/",
                    "rewarded-ad",payload);
                raw=response.put("accountId",owner).toString();
                if("deliver".equals(payload.optString("action")))try{readCloudStatus(current);}catch(Exception ignored){}
            }catch(Exception ignored){}
            final String result=raw;
            activity.runOnUiThread(()->{
                if(closed||session!=current){delivery.accept("{}");return;}
                busy=false;
                if(matchesPlayReceiptOwner(owner))delivery.accept(result);else delivery.accept("{}");
                label();
            });
        });
    }
    // Native-only transport for a future verified purchase callback.
    // No WebView exposure, local credit or checkout activation.
    private JSONObject verifyPlayReceipt(JSONObject current, String product, String token) throws Exception {
        if (!("wild_coins_100".equals(product) || "wild_coins_250".equals(product)
                || "wild_coins_500".equals(product) || "wild_coins_1650".equals(product))
                || token == null || token.trim().isEmpty() || token.length() > 4096)
            throw new IllegalArgumentException("Invalid purchase receipt");
        return authenticatedPost(current, "https://jhtwsvutqglksgjkloiv.supabase.co/functions/v1/",
                "verify-play-purchase", new JSONObject().put("product_id", product).put("purchase_token", token));
    }
    private JSONObject authenticatedPost(JSONObject current, String base, String path, JSONObject data) throws Exception {
        long expires = current.optLong("expires_at",0);
        boolean refreshed = false;
        if (expires > 0 && expires <= System.currentTimeMillis()/1000L + 60L) {
            refreshActiveSession(current);
            refreshed = true;
        }
        try {
            return postTo(base,path,data,current.getString("access_token"));
        } catch (HttpFailure failure) {
            // Retry only an explicit authentication rejection, not timeouts or
            // ambiguous write failures. Revision checks still protect cloud writes.
            if (failure.status != 401 || refreshed) throw failure;
            refreshActiveSession(current);
            return postTo(base,path,data,current.getString("access_token"));
        }
    }
    private JSONObject post(String path, JSONObject data, String token) throws Exception {
        return postTo(API,path,data,token);
    }
    private JSONObject postTo(String base, String path, JSONObject data, String token) throws Exception {
        HttpsURLConnection c = (HttpsURLConnection) new URL(base + path).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000); c.setReadTimeout(15000);
            c.setRequestMethod("POST"); c.setDoOutput(true);
            c.setRequestProperty("apikey",KEY);
            c.setRequestProperty("Content-Type","application/json");
            if (token != null) c.setRequestProperty("Authorization","Bearer " + token);
            try (java.io.OutputStream out = c.getOutputStream()) { out.write(data.toString().getBytes(StandardCharsets.UTF_8)); }
            int status = c.getResponseCode();
            if (status < 200 || status >= 300) throw new HttpFailure(status);
            if (status == 204) return new JSONObject();
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[4096]; int n;
                while ((n=in.read(buf)) != -1) { out.write(buf,0,n); if (out.size()>1048576) throw new Exception(); }
                return new JSONObject(out.toString("UTF-8"));
            }
        } finally { c.disconnect(); }
    }
    private static final class HttpFailure extends Exception {
        final int status; HttpFailure(int status) { this.status=status; }
    }
    private SecretKey key() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore"); store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS,null);
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return generator.generateKey();
    }
    private void save(JSONObject value) throws Exception {
        if (value.getString("access_token").isEmpty() || value.getString("refresh_token").isEmpty() || value.getJSONObject("user").getString("id").isEmpty()) throw new Exception();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE,key());
        String iv=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP);
        String encrypted=Base64.encodeToString(cipher.doFinal(value.getString("refresh_token").getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
        if (!prefs.edit().putString("session",iv+":"+encrypted).commit()) throw new Exception();
    }
    private String refreshToken() throws Exception {
        String[] parts=prefs.getString("session","").split(":");
        if(parts.length!=2) throw new Exception();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
    }
    private void restore() {
        busy=true; label();
        worker.execute(() -> {
            try {
                JSONObject result=post("token?grant_type=refresh_token",new JSONObject().put("refresh_token",refreshToken()),null);
                save(result);
                String note = claimGoogleReward(result,false);
                readCloudStatus(result);
                done(result,note);
            } catch (Exception e) {
                if(e instanceof HttpFailure && (((HttpFailure)e).status==400 || ((HttpFailure)e).status==401)) prefs.edit().remove("session").commit();
                done(null,"Не вдалося відновити сесію. Перевірте інтернет або увійдіть ще раз.");
            }
        });
    }
    void logout() {
        if (busy || closed || session == null) return;
        message = "";
        busy=true; label();
        final JSONObject previous=session;
        worker.execute(() -> {
            // Do not report a successful local logout until the stored token is removed.
            try {
                if (!prefs.edit().remove("session").commit()) throw new Exception();
            } catch (Exception e) {
                done(previous,"Не вдалося видалити збережену сесію. Спробуйте вийти ще раз.");
                return;
            }
            try { post("logout?scope=local",new JSONObject(),previous.getString("access_token")); }
            catch(Exception ignored) { /* Local logout remains valid when offline. */ }
            activity.runOnUiThread(() -> {
                if(closed) return;
                try {
                    credentials.clearCredentialStateAsync(new ClearCredentialStateRequest(),cancel,activity.getMainExecutor(),
                        new CredentialManagerCallback<Void, ClearCredentialException>() {
                            @Override public void onResult(Void result) {}
                            @Override public void onError(ClearCredentialException e) {}
                        });
                } catch (Exception ignored) { /* Credential provider must not block local logout. */ }
                done(null,"Вихід на цьому пристрої виконано.");
            });
        });
    }
    void close() { closed=true; pendingPlayReceipts.clear(); cancel.cancel(); worker.shutdown(); }
}
