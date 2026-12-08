import { createClient } from "npm:@supabase/supabase-js@2";
import { googleAccessToken } from "../_shared/google-play-auth.ts";

import { finalizePurchase } from "./finalize.ts";
import {internalTesterAllowed,internalReceiptAllowed} from "../_shared/monetization-test-gate.mjs";

const PACKAGE_NAME = "com.wildhelp.wildlife";
const PRODUCTS = new Set(["wild_coins_100", "wild_coins_250", "wild_coins_500", "wild_coins_1650"]);

function reply(data: unknown, status = 200) {
  return Response.json(data, { status });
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

    if (!internalTesterAllowed(Deno.env.get("WILD_MONETIZATION_MODE"),Deno.env.get("WILD_MONETIZATION_TEST_USER_IDS"),user.id)) return reply({error:"Internal test account required"},403);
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

    if (!internalReceiptAllowed(Deno.env.get("WILD_MONETIZATION_MODE"),purchase)) return reply({error:"Google license-test receipt required"},403);
    if (purchase.purchaseState !== 0) {
      return reply({ error: "Purchase not completed" }, 409);
    }

    if (purchase.obfuscatedExternalAccountId !== user.id) {
      return reply({ error: "Purchase ownership mismatch" }, 403);
    }

    if ((purchase.quantity ?? 1) !== 1 || (purchase.refundableQuantity !== undefined && purchase.refundableQuantity !== 1)) {
      return reply({ error: "Unsupported quantity" }, 400);
    }

    // Fail closed until the independent paid wallet and its spend/restore
    // contract are deployed. Never credit the legacy free-reward wallet.
    if (Deno.env.get("WILD_PAID_WALLET_READY") !== "true") {
      return reply({ error: "Paid wallet unavailable; retry later" }, 503);
    }

    if (purchase.consumptionState !== 0 && purchase.consumptionState !== 1) {
      return reply({ error: "Invalid purchase state" }, 502);
    }
    // An already-consumed token can only recover an existing authoritative
    // credit. It cannot create a new paid balance from a historical receipt.
    if (purchase.consumptionState === 1) {
      const { data: prior, error: priorError } = await supabase.from("wild_paid_receipts")
        .select("user_id,product_id").eq("purchase_token",purchase_token).maybeSingle();
      if (priorError) return reply({error:"Receipt recovery unavailable"},503);
      if (!prior || prior.user_id !== user.id || prior.product_id !== product_id)
        return reply({error:"Consumed receipt requires reconciliation"},409);
    }

    const result = await finalizePurchase(
      async () => await supabase.rpc("wild_credit_paid_purchase", {
        p_user_id: user.id, p_product_id: product_id, p_purchase_token: purchase_token,
      }),
      purchase.consumptionState === 1,
      async () => (await fetch(url + ":consume", {
        method: "POST", headers: { Authorization: `Bearer ${accessToken}` },
      })).ok,
    );
    return reply(result.body, result.status);

  } catch {
    return reply({ error: "Internal server error" }, 500);
  }
}

if (import.meta.main) Deno.serve(handlePurchase);
