// Pure reconciliation engine: accept data only from the authenticated Google API.
const validToken = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 4096;
export function normalizeVoid(entry) {
  if (!entry || !validToken(entry.purchaseToken) ||
      typeof entry.voidedTimeMillis !== 'string' || !/^\d{1,15}$/.test(entry.voidedTimeMillis) ||
      (entry.voidedQuantity !== undefined && entry.voidedQuantity !== 1)) throw new Error('Invalid void record');
  const stamp = Number(entry.voidedTimeMillis);
  if (!Number.isSafeInteger(stamp) || stamp <= 0) throw new Error('Invalid void date');
  return {token:entry.purchaseToken,voidedAt:new Date(stamp).toISOString()};
}
export async function reconcileVoids({fetchPage,recordVoid,maxPages=100}) {
  let token, pages=0, recorded=0, alreadyRecorded=0;
  const seen=new Set();
  while (true) {
    if (++pages>maxPages) throw new Error('Incomplete scan');
    const response=await fetchPage(token);
    if (!response || typeof response !== 'object' || Array.isArray(response)) throw new Error('Invalid page');
    // Google may omit the list when empty; explicit null or malformed
    // pagination must not turn an incomplete scan into a fresh heartbeat.
    if(response.tokenPagination!==undefined&&(!response.tokenPagination||typeof response.tokenPagination!=='object'||Array.isArray(response.tokenPagination)))throw new Error('Invalid pagination');
    const entries=response.voidedPurchases===undefined?[]:response.voidedPurchases;
    if(!Array.isArray(entries)) throw new Error('Invalid void list');
    for(const entry of entries) {
      const v=normalizeVoid(entry);
      const result=await recordVoid(v);
      if(result?.status==='recorded') recorded++;
      else if(result?.status==='already_recorded') alreadyRecorded++;
      else throw new Error('Void persistence failed');
    }
    token=response.tokenPagination?.nextPageToken;
    if(token===undefined||token==='') return {pages,recorded,alreadyRecorded};
    if(!validToken(token)||seen.has(token))throw new Error('Invalid pagination');
    seen.add(token);
  }
}

// Authenticated Pub/Sub is only a scan trigger, never direct authority for a
// balance adjustment. Google publisher list remains the source of truth.
export function classifyRtdn(envelope,expectedSubscription,expectedPackage) {
  if (!envelope || envelope.subscription!==expectedSubscription ||
      !envelope.message || typeof envelope.message.data!=='string' ||
      envelope.message.data.length>65536 || !validToken(envelope.message.messageId))
    throw new Error('Invalid Pub/Sub envelope');
  let event;
  try { event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(envelope.message.data),c=>c.charCodeAt(0)))); }
  catch { throw new Error('Invalid Pub/Sub data'); }
  if (!event || event.packageName!==expectedPackage) throw new Error('Invalid package');
  if (event.testNotification) return 'test';
  const v=event.voidedPurchaseNotification;
  if (!v) return 'ignore';
  // 2 = one-time product. Both full and quantity refund notices trigger a scan;
  // our verified credit path permits only a single quantity.
  if (v.productType!==2) return 'ignore';
  if (!validToken(v.purchaseToken)||![1,2].includes(v.refundType))throw new Error('Invalid void notice');
  return 'scan';
}
