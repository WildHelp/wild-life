import { createClient } from "npm:@supabase/supabase-js@2";
import { SignJWT, importPKCS8 } from "npm:jose@5";

const PACKAGE_NAME = "com.wildhelp.wildlife";
const PRODUCTS = new Set(["wild_coins_100", "wild_coins_250", "wild_coins_500", "wild_coins_1650"]);

function reply(data: unknown, status = 200) {
  return Response.json(data, { status });
}

async function googleAccessToken() {
  const raw = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON");
  if (!raw) throw new Error("Missing Google configuration");

  const account = JSON.parse(raw);
  const key = await importPKCS8(account.private_key, "RS256");

  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/androidpublisher",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);

  const response = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      body: new URLSearchParams({
        grant_type:
          "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
    },
  );

  if (!response.ok) {
    throw new Error("Google authorization failed");
  }

  const data = await response.json();
  return data.access_token;
}

export async function handlePurchase(req: Request) {
  if (req.method !== "POST") {
    return reply({ error: "Method not allowed" }, 405);
  }

  try {
    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return reply({ error: "Unauthorized" }, 401);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const jwt = authorization.slice(7);

    const { data: { user }, error: authError } =
      await supabase.auth.getUser(jwt);

    if (authError || !user) {
      return reply({ error: "Unauthorized" }, 401);
    }

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return reply({ error: "Invalid purchase data" }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "Invalid purchase data" }, 400);
    const { product_id, purchase_token } = body;

    if (
      typeof product_id !== "string" ||
      typeof purchase_token !== "string" ||
      !PRODUCTS.has(product_id) ||
      !purchase_token.trim() || purchase_token.length > 4096
    ) {
      return reply({ error: "Invalid purchase data" }, 400);
    }

    const { data: product, error: productError } =
      await supabase
        .from("wild_products")
        .select("product_id")
        .eq("product_id", product_id)
        .single();

    if (productError || !product) {
      return reply({ error: "Unknown product" }, 400);
    }

    const accessToken = await googleAccessToken();

    const url =
      "https://androidpublisher.googleapis.com/androidpublisher/v3" +
      `/applications/${PACKAGE_NAME}/purchases/products/` +
      `${encodeURIComponent(product_id)}/tokens/` +
      encodeURIComponent(purchase_token);

    const googleResponse = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!googleResponse.ok) {
      return reply({ error: "Purchase verification failed" }, 502);
    }

    const purchase = await googleResponse.json();

    if (purchase.purchaseState !== 0) {
      return reply({ error: "Purchase not completed" }, 409);
    }

    if (purchase.obfuscatedExternalAccountId !== user.id) {
      return reply({ error: "Purchase ownership mismatch" }, 403);
    }

    if ((purchase.quantity ?? 1) !== 1) {
      return reply({ error: "Unsupported quantity" }, 400);
    }

    const { data: balance, error: creditError } =
      await supabase.rpc("wild_credit_purchase", {
        p_user_id: user.id,
        p_product_id: product_id,
        p_purchase_token: purchase_token,
      });

    if (creditError) {
      return reply({ error: "Credit operation failed" }, 500);
    }

    // Credit is durable and idempotent before consumption. A failed or lost
    // consume response must not undo credit; retry the same token safely.
    let consumed = purchase.consumptionState === 1;
    if (!consumed) {
      try {
        const result = await fetch(url + ":consume", {
          method: "POST", headers: { Authorization: `Bearer ${accessToken}` },
        });
        consumed = result.ok;
      } catch { /* retry on next recovery */ }
    }
    return reply({ success: true, balance, consumed, retry_required: !consumed });

  } catch {
    return reply({ error: "Internal server error" }, 500);
  }
}

if (import.meta.main) Deno.serve(handlePurchase);
