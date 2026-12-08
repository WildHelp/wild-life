import { finalizePurchase } from "./finalize.ts";
function check(value: boolean, message: string) { if (!value) throw new Error(message); }
Deno.test("credit precedes consume and retries do not duplicate credit", async () => {
  let balance = 0;
  let credited = false;
  let attempts = 0;
  const credit = async () => {
    if (!credited) { balance += 250; credited = true; }
    return { data: balance, error: null };
  };
  const consume = async () => { check(credited, "consume before credit"); return ++attempts > 1; };
  const first = await finalizePurchase(credit, false, consume);
  check(first.status === 200 && first.body.retry_required === true, "retry required");
  const second = await finalizePurchase(credit, false, consume);
  check(second.body.consumed === true && balance === 250, "retry duplicated balance");
  const third = await finalizePurchase(credit, true, consume);
  check(third.body.consumed === true && attempts === 2, "already consumed called consume");
});
Deno.test("failed credit never consumes", async () => {
  const r = await finalizePurchase(async () => ({ data: null, error: "failed" }), false,
    async () => { throw new Error("must not consume"); });
  check(r.status === 500, "credit failure was not rejected");
});
Deno.test("lost consume response remains recoverable", async () => {
  const r = await finalizePurchase(async () => ({ data: 100, error: null }), false,
    async () => { throw new Error("network"); });
  check(r.body.retry_required === true && r.body.success === true, "credit lost on network failure");
});
