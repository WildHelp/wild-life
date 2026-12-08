import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeVoid,reconcileVoids} from '../supabase/functions/_shared/voided-purchases.mjs';
const entry=(token)=>({purchaseToken:token,voidedTimeMillis:'1796688000000'});
test('reconciles all pages and idempotent duplicate tokens',async()=>{
 const seen=new Set(),pages=[];
 const result=await reconcileVoids({fetchPage:async token=>{pages.push(token);return token?{voidedPurchases:[entry('a'),entry('b')]}:{voidedPurchases:[entry('a')],tokenPagination:{nextPageToken:'next'}};},recordVoid:async v=>{if(seen.has(v.token))return {status:'already_recorded'};seen.add(v.token);return {status:'recorded'};}});
 assert.deepEqual(pages,[undefined,'next']);assert.deepEqual(result,{pages:2,recorded:2,alreadyRecorded:1});
});
test('rejects malformed and unsupported quantity data',()=>{
 for(const value of [null,{}, {...entry(''),voidedQuantity:1}, {...entry('x'),voidedQuantity:2}, {...entry('x'),voidedTimeMillis:'abc'}])assert.throws(()=>normalizeVoid(value));
 assert.equal(normalizeVoid(entry('x')).token,'x');
});
test('fails incomplete scans and persistence errors; safely retries from start',async()=>{
 const seen=new Set();let fail=true;
 const opts={fetchPage:async token=>{if(token&&fail)throw Error('network');return token?{voidedPurchases:[entry('b')]}:{voidedPurchases:[entry('a')],tokenPagination:{nextPageToken:'next'}};},recordVoid:async v=>{const status=seen.has(v.token)?'already_recorded':'recorded';seen.add(v.token);return {status};}};
 await assert.rejects(reconcileVoids(opts));fail=false;assert.deepEqual(await reconcileVoids(opts),{pages:2,recorded:1,alreadyRecorded:1});
 await assert.rejects(reconcileVoids({...opts,recordVoid:async()=>null}));
 await assert.rejects(reconcileVoids({...opts,maxPages:1}));
 await assert.rejects(reconcileVoids({...opts,fetchPage:async()=>({tokenPagination:{nextPageToken:'repeat'}})}));
});
