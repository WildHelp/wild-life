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
    const entries=response.voidedPurchases ?? [];
    if(!Array.isArray(entries)) throw new Error('Invalid void list');
    for(const entry of entries) {
      const v=normalizeVoid(entry);
      const result=await recordVoid(v);
      if(result?.status==='recorded') recorded++;
      else if(result?.status==='already_recorded') alreadyRecorded++;
      else throw new Error('Void persistence failed');
    }
    token=response.tokenPagination?.nextPageToken;
    if(token===undefined||token===null||token==='') return {pages,recorded,alreadyRecorded};
    if(!validToken(token)||seen.has(token))throw new Error('Invalid pagination');
    seen.add(token);
  }
}
