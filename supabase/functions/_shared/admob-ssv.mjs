// Verify Google's ECDSA P-256/SHA-256 signature over the unmodified query.
const encoder=new TextEncoder();
function decode64(s){
  if(typeof s!=='string'||!s||! /^[A-Za-z0-9+/_-]+={0,2}$/.test(s))throw new Error('Invalid base64');
  return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
}
export function derToRaw(der){
  let i=0;const get=()=>{if(i>=der.length)throw new Error('Invalid DER');return der[i++];};
  if(get()!==0x30||get()!==der.length-2)throw new Error('Invalid DER sequence');
  const out=new Uint8Array(64);
  for(let offset of [0,32]){
    if(get()!==2)throw new Error('Invalid DER integer');
    let n=get();if(n<1||n>33||i+n>der.length)throw new Error('Invalid DER length');
    let b=der.slice(i,i+n);i+=n;
    if(b[0]&128)throw new Error('Negative DER integer');
    if(b.length>1&&b[0]===0){if(!(b[1]&128))throw new Error('Noncanonical DER integer');b=b.slice(1);}
    if(b.length>32||b.every(x=>x===0))throw new Error('Invalid DER value');
    out.set(b,offset+32-b.length);
  }
  if(i!==der.length)throw new Error('Trailing DER bytes');
  return out;
}
export async function verifyAdCallback(url,loadKey,allowedUnit){
  const raw=new URL(url).search.slice(1);
  if(!raw||raw.length>8192||typeof allowedUnit!=='string'||!allowedUnit)throw new Error('Invalid callback');
  const match=/^(.+)&signature=([A-Za-z0-9_-]+={0,2})&key_id=([0-9]{1,16})$/.exec(raw);
  if(!match)throw new Error('Invalid signature fields');
  const [,signed,sig,keyId]=match;
  const params=new URLSearchParams(signed);
  const seen=new Set();
  for(const [k] of params){if(seen.has(k)||k==='signature'||k==='key_id')throw new Error('Duplicate field');seen.add(k);}
  const key=await loadKey(keyId);
  if(!key)throw new Error('Unknown signing key');
  const ok=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,derToRaw(decode64(sig)),encoder.encode(signed));
  if(!ok)throw new Error('Invalid signature');
  const attempt=params.get('custom_data'),transaction=params.get('transaction_id'),stamp=params.get('timestamp');
  if(!attempt||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attempt)||
    !transaction||! /^[0-9a-f]{16,128}$/i.test(transaction)||!stamp||! /^\d{13}$/.test(stamp)||
    params.get('ad_unit')!==allowedUnit||params.get('reward_amount')!=='1'||params.get('reward_item')!=='wild_reward')
    throw new Error('Invalid reward fields');
  return {attempt,transaction:transaction.toLowerCase(),eventAt:new Date(Number(stamp)).toISOString()};
}
export function makeGoogleKeyLoader(fetcher=fetch,clock=Date.now){
  let keys=new Map(),expires=0,inflight=null;
  async function refresh(){
    if(inflight)return inflight;
    inflight=(async()=>{
      const res=await fetcher('https://www.gstatic.com/admob/reward/verifier-keys.json',{signal:AbortSignal.timeout(10000)});
      if(!res.ok)throw new Error('Key server unavailable');
      const data=await res.json(),next=new Map();
      if(!Array.isArray(data.keys)||!data.keys.length||data.keys.length>100)throw new Error('Invalid key list');
      for(const row of data.keys){
        const id=String(row.keyId);
        if(!/^\d{1,16}$/.test(id)||next.has(id))throw new Error('Invalid key ID');
        next.set(id,await crypto.subtle.importKey('spki',decode64(row.base64),{name:'ECDSA',namedCurve:'P-256'},false,['verify']));
      }
      keys=next;expires=clock()+60*60*1000;
    })();
    try{await inflight;}finally{inflight=null;}
  }
  return async id=>{
    if(clock()>=expires)await refresh();
    return keys.get(id)||null;
  };
}
