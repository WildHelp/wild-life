/* DEV candidate: durable automatic free-reward journal. No network or UI side effects. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.WildRewardJournal=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const SAVE='wildlife1', KEY='wildlife1.google-reward-pending', MARK='googleRewardDelivery';
function parse(raw){const x=JSON.parse(raw);if(!x||typeof x!=='object'||Array.isArray(x))throw Error('invalid save');return x;}
function valid(x){return Number.isSafeInteger(x.coins)&&x.coins>=0&&x.coins<=Number.MAX_SAFE_INTEGER-100&&Number.isInteger(x.hero)&&x.hero>=0&&x.hero<=5&&Number.isSafeInteger(x.level)&&x.level>=1;}
function equal(a,b){if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const k=Object.keys(a);return k.length===Object.keys(b).length&&k.every(x=>Object.prototype.hasOwnProperty.call(b,x)&&equal(a[x],b[x]));}
function read(storage){const raw=storage.getItem(KEY);return raw===null?null:parse(raw);}
function begin(storage,account,delivery,revision){
 if(typeof account!=='string'||!account||typeof delivery!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(delivery)||!Number.isSafeInteger(revision)||revision<0)throw Error('invalid delivery');
 const old=read(storage);if(old){if(old.account!==account)throw Error('pending other account');return old;}
 const raw=storage.getItem(SAVE),data=parse(raw);if(!valid(data))throw Error('hero or balance not ready');
 const p={account,delivery,revision,raw};const encoded=JSON.stringify(p);storage.setItem(KEY,encoded);if(storage.getItem(KEY)!==encoded)throw Error('journal write failed');return p;
}
// A lineage marker is created by the game before a fresh automatic request.
function recoverProgress(storage,account,response){
 const p=read(storage);
 if(recoveryState(storage,account,response)!=='conflict')throw Error('not a verified conflict');
 const current=parse(storage.getItem(SAVE)),original=parse(p.raw);
 const lineage=current.googleRewardPending,prior=p.lineage||original.googleRewardPending;
 if(!lineage||!prior||lineage.account!==account||lineage.delivery!==p.delivery||
    !equal(lineage,prior)||!valid(current)||current[MARK]&&current[MARK].account===account)
   throw Error('unverified local lineage');
 const next={...current,coins:current.coins+100,[MARK]:{account,delivery:p.delivery}};
 delete next.googleRewardPending;
 const encoded=JSON.stringify(next);
 storage.setItem(SAVE,encoded);
 if(storage.getItem(SAVE)!==encoded)throw Error('save write failed');
 storage.removeItem(KEY);
 return {applied:true,recovered:true,save:next};
}
function apply(storage,account,response){
 const p=read(storage);if(!p||p.account!==account)throw Error('account changed');
 if(!response||response.status!=='delivered'||!Number.isSafeInteger(response.revision)||response.revision!==(p.revision===0?2:p.revision+1))throw Error('invalid receipt');
 const before=parse(p.raw);if(!valid(before))throw Error('invalid original');
 const expected={...before,coins:before.coins+100};
 if(!equal(expected,response.payload))throw Error('unexpected reward payload');
 const currentRaw=storage.getItem(SAVE),current=parse(currentRaw);
 const marked={...expected,[MARK]:{account,delivery:p.delivery}};
 if(currentRaw!==p.raw){
   // A committed local receipt survives later legitimate gameplay and cleanup interruption.
   const receipt=current[MARK];
   if(equal(current,marked)||(receipt&&receipt.account===account&&receipt.delivery===p.delivery)){
     storage.removeItem(KEY);return {applied:false,recovered:true,save:current};
   }
   throw Error('local progress changed');
 }
 const encoded=JSON.stringify(marked);
 storage.setItem(SAVE,encoded);
 if(storage.getItem(SAVE)!==encoded)throw Error('save write failed');
 storage.removeItem(KEY);
 return {applied:true,recovered:false,save:marked};
}
// Release only a server-confirmed pre-transfer conflict, never an uncertain delivery.
function releaseConflict(storage,account,delivery,response){
 const p=read(storage);
 if(!p||p.account!==account||p.delivery!==delivery||!response||
    response.accountId!==account||response.deliveryId!==delivery||!['save_conflict','already_received'].includes(response.status))
   throw Error('unconfirmed conflict');
 const raw=storage.getItem(SAVE),current=parse(raw);
 const marker=current.googleRewardPending;
 if(marker&&marker.account===account&&marker.delivery===delivery){
   delete current.googleRewardPending;
   const encoded=JSON.stringify(current);
   storage.setItem(SAVE,encoded);
   if(storage.getItem(SAVE)!==encoded)throw Error('lineage cleanup failed');
 }
 storage.removeItem(KEY);
 if(read(storage)!==null)throw Error('journal cleanup failed');
 return true;
}
// Recover a confirmed receipt only against the unchanged original save or a
// save already carrying its marker. Never infer nonpayment from missing markers.
function recoveryState(storage,account,response){
 const p=read(storage);
 if(!p||p.account!==account||!response||response.accountId!==account||
    response.deliveryId!==p.delivery||response.status!=='delivered'||
    response.revision!==(p.revision===0?2:p.revision+1))return 'unverified';
 const before=parse(p.raw);
 if(!valid(before)||!equal({...before,coins:before.coins+100},response.payload))return 'unverified';
 const raw=storage.getItem(SAVE),current=parse(raw),mark=current[MARK];
 if(mark&&mark.account===account&&mark.delivery===p.delivery)return 'committed';
 if(raw===p.raw)return 'ready';
 return 'conflict';
}
// Explicit recovery preserves current gameplay; allowed only with a matching
// confirmed original receipt and an intact journal. Offline rollback remains untrusted.
function recoverCurrent(storage,account,response,confirmedRaw){
 if(recoveryState(storage,account,response)!=='conflict')throw Error('not recoverable conflict');
 const p=read(storage),raw=storage.getItem(SAVE);
 if(raw!==confirmedRaw)throw Error('progress changed after confirmation');
 const current=parse(raw);
 if(!valid(current)||current[MARK])throw Error('existing receipt or invalid save');
 const before=parse(p.raw);
 if(current.hero!==before.hero)throw Error('hero changed');
 const marked={...current,coins:current.coins+100,[MARK]:{account,delivery:p.delivery}};
 const encoded=JSON.stringify(marked);
 storage.setItem(SAVE,encoded);
 if(storage.getItem(SAVE)!==encoded)throw Error('save write failed');
 storage.removeItem(KEY);
 return {applied:true,recovered:true,save:marked};
}
// Persist lineage locally without changing the exact payload sent to cloud.
function attachLineage(storage,account){
 const p=read(storage);
 if(!p||p.account!==account)throw Error('account changed');
 const raw=storage.getItem(SAVE),current=parse(raw);
 if(!valid(current)||current[MARK]&&current[MARK].account===account)throw Error('invalid lineage');
 const lineage={account,delivery:p.delivery};
 if(p.lineage){
   if(!equal(p.lineage,lineage))throw Error('invalid pending lineage');
   if(equal(current.googleRewardPending,lineage))return current;
 }
 if(raw!==p.raw)throw Error('original save changed');
 const record=JSON.stringify({...p,lineage});
 storage.setItem(KEY,record);
 if(storage.getItem(KEY)!==record)throw Error('lineage journal write failed');
 const next={...current,googleRewardPending:lineage},encoded=JSON.stringify(next);
 storage.setItem(SAVE,encoded);
 if(storage.getItem(SAVE)!==encoded)throw Error('lineage save write failed');
 return next;
}
return {begin,apply,read,releaseConflict,recoveryState,recoverCurrent,recoverProgress,attachLineage};
});
