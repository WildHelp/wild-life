const test=require('node:test'),assert=require('node:assert/strict');
const j=require('../wild-reward-journal550.js');
const SAVE='wildlife1',KEY='wildlife1.google-reward-pending',account='user-a',id='00000000-0000-0000-0000-000000000001';
const base={hero:0,level:3,coins:250,xp:17,items:[{id:'a',level:2}]};
function fixture(data=base){const m=new Map([[SAVE,JSON.stringify(data)]]);return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
function response(revision=2){return {status:'delivered',revision,payload:{...base,coins:350}};}
test('fresh reward changes only coins and receipt',()=>{const s=fixture();j.begin(s,account,id,0);const r=j.apply(s,account,response());assert.equal(r.applied,true);assert.deepEqual(r.save,{...base,coins:350,googleRewardDelivery:{account,delivery:id}});assert.equal(j.read(s),null);assert.throws(()=>j.apply(s,account,response()));});
test('pending operation survives retry and blocks other accounts',()=>{const s=fixture();const p=j.begin(s,account,id,0);assert.deepEqual(j.begin(s,account,'00000000-0000-0000-0000-000000000002',9),p);assert.throws(()=>j.begin(s,'user-b',id,0));assert.throws(()=>j.apply(s,'user-b',response()));assert.equal(JSON.parse(s.getItem(SAVE)).coins,250);});
test('no hero, invalid balance and malformed receipt are rejected',()=>{for(const data of [{...base,hero:null},{...base,coins:-1},{...base,coins:1.2}])assert.throws(()=>j.begin(fixture(data),account,id,0));const s=fixture();j.begin(s,account,id,0);for(const r of [{...response(),revision:3},{...response(),payload:{...base,coins:450}},{...response(),payload:{...base,coins:350,xp:0}}])assert.throws(()=>j.apply(s,account,r));assert.equal(JSON.parse(s.getItem(SAVE)).coins,250);assert.ok(j.read(s));});
test('changed progress never overwritten',()=>{const s=fixture();j.begin(s,account,id,0);s.setItem(SAVE,JSON.stringify({...base,xp:18}));assert.throws(()=>j.apply(s,account,response()));assert.equal(JSON.parse(s.getItem(SAVE)).xp,18);assert.ok(j.read(s));});
test('interrupted journal cleanup does not credit twice',()=>{const s=fixture();j.begin(s,account,id,0);const remove=s.removeItem;s.removeItem=()=>{throw Error('interrupted');};assert.throws(()=>j.apply(s,account,response()));assert.equal(JSON.parse(s.getItem(SAVE)).coins,350);s.removeItem=remove;const r=j.apply(s,account,response());assert.equal(r.applied,false);assert.equal(r.recovered,true);assert.equal(r.save.coins,350);assert.equal(j.read(s),null);});
test('failed save write keeps pending operation',()=>{const s=fixture();j.begin(s,account,id,0);const set=s.setItem;s.setItem=(k,v)=>{if(k===SAVE)throw Error('quota');set(k,v);};assert.throws(()=>j.apply(s,account,response()));assert.ok(j.read(s));assert.equal(JSON.parse(s.getItem(SAVE)).coins,250);s.setItem=set;assert.equal(j.apply(s,account,response()).save.coins,350);});
test('existing cloud revision and object key order',()=>{const s=fixture();j.begin(s,account,id,7);const r=response(8);r.payload={coins:350,items:base.items,xp:17,level:3,hero:0};assert.equal(j.apply(s,account,r).save.coins,350);});

test('committed receipt survives later gameplay after interrupted cleanup',()=>{const s=fixture();j.begin(s,account,id,0);const remove=s.removeItem;s.removeItem=()=>{throw Error('interrupted');};assert.throws(()=>j.apply(s,account,response()));const saved=JSON.parse(s.getItem(SAVE));saved.coins=310;saved.xp=19;s.setItem(SAVE,JSON.stringify(saved));s.removeItem=remove;const r=j.apply(s,account,response());assert.equal(r.applied,false);assert.equal(r.recovered,true);assert.equal(r.save.coins,310);assert.equal(r.save.xp,19);assert.equal(j.read(s),null);});

test('recovery distinguishes verified original, committed marker and divergent progress',()=>{const s=fixture();j.begin(s,account,id,0);const r={...response(),accountId:account,deliveryId:id};assert.equal(j.recoveryState(s,account,r),'ready');assert.equal(j.recoveryState(s,account,{...r,deliveryId:'wrong'}),'unverified');s.setItem(SAVE,JSON.stringify({...base,xp:19}));assert.equal(j.recoveryState(s,account,r),'conflict');s.setItem(SAVE,JSON.stringify({...base,coins:310,googleRewardDelivery:{account,delivery:id}}));assert.equal(j.recoveryState(s,account,r),'committed');});

test('explicit recovery preserves changed progress and credits confirmed receipt once',()=>{const s=fixture();j.begin(s,account,id,0);const r={...response(),accountId:account,deliveryId:id};const changed=JSON.stringify({...base,coins:270,xp:19});s.setItem(SAVE,changed);assert.throws(()=>j.recoverCurrent(s,account,r,'stale'));const result=j.recoverCurrent(s,account,r,changed);assert.equal(result.save.coins,370);assert.equal(result.save.xp,19);assert.deepEqual(result.save.items,base.items);assert.equal(j.read(s),null);assert.throws(()=>j.recoverCurrent(s,account,r,changed));});

test('verified pending lineage preserves later gameplay while crediting once',()=>{const original={...base,googleRewardPending:{account,delivery:id}};const s=fixture(original);j.begin(s,account,id,0);const r={...response(),accountId:account,deliveryId:id,payload:{...original,coins:350}};s.setItem(SAVE,JSON.stringify({...original,coins:280,xp:19}));const result=j.recoverProgress(s,account,r);assert.equal(result.save.coins,380);assert.equal(result.save.xp,19);assert.equal(j.read(s),null);assert.throws(()=>j.recoverProgress(s,account,r));});
test('divergent save without matching lineage is never credited',()=>{const s=fixture();j.begin(s,account,id,0);s.setItem(SAVE,JSON.stringify({...base,xp:19}));assert.throws(()=>j.recoverProgress(s,account,{...response(),accountId:account,deliveryId:id}));assert.equal(JSON.parse(s.getItem(SAVE)).coins,250);assert.ok(j.read(s));});

test('local lineage leaves original server snapshot unchanged and recovers gameplay',()=>{const s=fixture();const p=j.begin(s,account,id,0);const local=j.attachLineage(s,account);assert.equal(j.read(s).raw,p.raw);assert.deepEqual(local.googleRewardPending,{account,delivery:id});s.setItem(SAVE,JSON.stringify({...local,coins:280,xp:19}));const r=j.recoverProgress(s,account,{...response(),accountId:account,deliveryId:id});assert.equal(r.save.coins,380);assert.equal(r.save.xp,19);assert.equal(r.save.googleRewardPending,undefined);assert.equal(j.read(s),null);});

test('confirmed pre-transfer conflict removes only its lineage and preserves gameplay',()=>{const s=fixture();j.begin(s,account,id,0);const local=j.attachLineage(s,account);s.setItem(SAVE,JSON.stringify({...local,coins:280,xp:19}));const r={status:'save_conflict',accountId:account,deliveryId:id};assert.throws(()=>j.releaseConflict(s,account,id,{...r,deliveryId:'wrong'}));assert.ok(j.read(s));assert.equal(j.releaseConflict(s,account,id,r),true);assert.deepEqual(JSON.parse(s.getItem(SAVE)),{...base,coins:280,xp:19});assert.equal(j.read(s),null);});

test('restoring an old save after completed delivery does not replay a receipt without a journal',()=>{
 const s=fixture();j.begin(s,account,id,1);
 const receipt={...response(2),accountId:account,deliveryId:id};
 assert.equal(j.apply(s,account,receipt).save.coins,350);
 s.setItem(SAVE,JSON.stringify(base));
 assert.throws(()=>j.apply(s,account,receipt));
 assert.equal(j.recoveryState(s,account,receipt),'unverified');
 assert.equal(JSON.parse(s.getItem(SAVE)).coins,250);
});
test('restoring a save without pending lineage cannot apply an outstanding receipt',()=>{
 const s=fixture();j.begin(s,account,id,1);j.attachLineage(s,account);
 s.setItem(SAVE,JSON.stringify({...base,coins:300,xp:25}));
 const receipt={...response(2),accountId:account,deliveryId:id};
 assert.throws(()=>j.recoverProgress(s,account,receipt));
 assert.equal(JSON.parse(s.getItem(SAVE)).coins,300);
 assert.ok(j.read(s));
});
