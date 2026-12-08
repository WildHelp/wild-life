// No credentials or raw purchase tokens are written to logs.
export async function finalizePurchase(
  credit: () => Promise<{ data: unknown; error: unknown }>,
  alreadyConsumed: boolean,
  consume: () => Promise<boolean>,
) {
  const { data: balance, error } = await credit();
  if (error) {
    // A verified server-side tombstone is terminal. Never consume or re-credit
    // a revoked receipt; generic failures stay retryable.
    const e = error as { code?: string; message?: string };
    if (e?.code === "P0001" && e.message === "Receipt voided") {
      return { status: 200, body: { success: false, rejected: true, reason: "receipt_voided", retry_required: false } };
    }
    return { status: 500, body: { error: "Credit operation failed" } };
  }
  if (typeof balance !== "number" || !Number.isSafeInteger(balance) || balance < 0) {
    return { status: 503, body: { error: "Invalid credit result; retry" } };
  }
  let consumed = alreadyConsumed;
  if (!consumed) {
    try { consumed = await consume(); } catch { /* recover on retry */ }
  }
  return { status: 200, body: { success: true, balance, consumed, retry_required: !consumed } };
}
