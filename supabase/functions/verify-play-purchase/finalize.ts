// No credentials or raw purchase tokens are written to logs.
export async function finalizePurchase(
  credit: () => Promise<{ data: unknown; error: unknown }>,
  alreadyConsumed: boolean,
  consume: () => Promise<boolean>,
) {
  const { data: balance, error } = await credit();
  if (error) return { status: 500, body: { error: "Credit operation failed" } };
  let consumed = alreadyConsumed;
  if (!consumed) {
    try { consumed = await consume(); } catch { /* recover on retry */ }
  }
  return { status: 200, body: { success: true, balance, consumed, retry_required: !consumed } };
}
