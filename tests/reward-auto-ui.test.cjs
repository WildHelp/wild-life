const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const journal=require('../wild-reward-journal550.js');
const ui=fs.readFileSync('wild-account550.js','utf8');
const start=ui.indexOf('  let autoInFlight='),end=ui.indexOf('  function refresh()',start);
assert.ok(start>=0&&end>start);
function fixture(options={}){
 const save={hero:0,level:1,coins:20,xp:5,...options.save};
 const map=new Map([['wildlife1',JSON.stringify(save)]]);
 const storage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const a={connected:true,busy:false,accountId:'account-a',walletAvailable:true,walletBalance:100,cloudAvailable:true,cloudRevision:0,...options.state};
 const calls=[],notices=[],timers=[];let renders=0,now=1000;
 const bridge={automaticRewardAvailable:()=>options.enabled!==false,requestAutomaticReward:(...args)=>calls.push(args)};
 const window={WildRewardJournal:journal,wildShowGoogleReward:n=>notices.push(n)};
 const ctx={bridge,window,s:save,localStorage:storage,SAVE_KEY:'wildlife1',state:()=>a,validRestore:()=>{},crypto:{randomUUID:()=>'00000000-0000-0000-0000-000000000001'},render:()=>renders++,Date:{now:()=>now},setTimeout:(fn,delay)=>timers.push({fn,delay})};
 const api=vm.runInNewContext(ui.slice(start,end)+'\n({tryAutomaticReward,scheduleAutomaticRetry})',ctx);
 function reply(extra={}){const p=journal.read(storage);window.wildReceiveAutomaticReward(JSON.stringify({accountId:p.account,deliveryId:p.delivery,status:'delivered',revision:2,payload:{...JSON.parse(p.raw),coins:120},...extra}));}
 return {save,storage,a,calls,notices,run:api.tryAutomaticReward,retry:api.scheduleAutomaticRetry,timers,advance:()=>{const t=timers.shift();now+=t.delay;t.fn();},reply,renders:()=>renders};
}
test('automatic delivery updates live coins and shows one notification',()=>{const f=fixture();f.run(f.a);assert.equal(f.calls.length,1);f.run(f.a);assert.equal(f.calls.length,1);f.reply();assert.equal(f.save.coins,120);assert.equal(f.save.xp,5);assert.equal(f.renders(),1);assert.deepEqual(f.notices,[100]);f.run(f.a);assert.equal(f.calls.length,1);});
test('disabled gate, guest, busy, and no hero never request',()=>{for(const opt of [{enabled:false},{state:{connected:false}},{state:{busy:true}},{save:{hero:null}}]){const f=fixture(opt);f.run(f.a);assert.equal(f.calls.length,0);}});
test('hero creation enables pending first reward',()=>{const f=fixture({save:{hero:null}});f.run(f.a);assert.equal(f.calls.length,0);f.save.hero=0;f.storage.setItem('wildlife1',JSON.stringify(f.save));f.run(f.a);assert.equal(f.calls.length,1);});
test('account switch or changed live progress blocks response',()=>{for(const mode of ['account','progress']){const f=fixture();f.run(f.a);if(mode==='account')f.a.accountId='account-b';else f.save.xp=6;f.reply();assert.equal(f.save.coins,20);assert.equal(f.notices.length,0);assert.ok(journal.read(f.storage));}});
test('mismatched operation or conflict never credits coins',()=>{for(const extra of [{deliveryId:'wrong'},{payload:{hero:0,level:1,coins:500,xp:5}}]){const f=fixture();f.run(f.a);f.reply(extra);assert.equal(f.save.coins,20);assert.ok(journal.read(f.storage));}});

test('transport retry reuses exact durable operation with bounded backoff',()=>{const f=fixture();f.run(f.a);const first=f.calls[0];for(const delay of [2000,4000,8000]){f.retry();assert.equal(f.timers[0].delay,delay);const count=f.calls.length;f.run(f.a);assert.equal(f.calls.length,count);f.advance();assert.deepEqual(f.calls.at(-1),first);}f.retry();assert.equal(f.timers.length,0);assert.equal(f.calls.length,4);assert.equal(f.save.coins,20);assert.ok(journal.read(f.storage));});
test('retry after temporary failure applies bonus once',()=>{const f=fixture();f.run(f.a);f.retry();f.advance();assert.deepEqual(f.calls[0],f.calls[1]);f.reply();assert.equal(f.save.coins,120);assert.deepEqual(f.notices,[100]);assert.equal(journal.read(f.storage),null);});

test('already received clears only matching pending operation',()=>{const f=fixture();f.run(f.a);f.reply({status:'already_received'});assert.equal(journal.read(f.storage),null);assert.equal(f.save.coins,20);f.run(f.a);assert.equal(f.calls.length,1);});
test('recovery required retains pending operation and progress',()=>{const f=fixture();f.run(f.a);f.reply({status:'recovery_required'});assert.ok(journal.read(f.storage));assert.equal(f.save.coins,20);assert.equal(f.notices.length,0);});

test('confirmed pre-transfer conflict permits fresh attempt after cloud revision changes',()=>{const f=fixture();f.run(f.a);f.reply({status:'save_conflict'});assert.equal(journal.read(f.storage),null);assert.equal(f.save.coins,20);f.run(f.a);assert.equal(f.calls.length,1);f.a.cloudRevision=1;f.run(f.a);assert.equal(f.calls.length,2);assert.equal(f.calls[1][2],1);});

test('automatic reward preserves saved gameplay during server request',()=>{const f=fixture();f.run(f.a);assert.ok(f.save.googleRewardPending);assert.equal(JSON.parse(f.calls[0][3]).googleRewardPending,undefined);f.save.coins=35;f.save.xp=9;f.storage.setItem('wildlife1',JSON.stringify(f.save));f.reply();assert.equal(f.save.coins,135);assert.equal(f.save.xp,9);assert.equal(f.save.googleRewardPending,undefined);assert.equal(journal.read(f.storage),null);assert.deepEqual(f.notices,[100]);});

test('restart between journal creation and lineage attachment resumes original request',()=>{const f=fixture();const p=journal.begin(f.storage,f.a.accountId,'00000000-0000-0000-0000-000000000099',0);f.run(f.a);assert.equal(f.calls.length,1);assert.equal(f.calls[0][1],p.delivery);assert.equal(f.calls[0][3],p.raw);assert.ok(f.save.googleRewardPending);f.reply();assert.equal(f.save.coins,120);assert.equal(journal.read(f.storage),null);});
test('already received clears local lineage without changing gameplay',()=>{const f=fixture();f.run(f.a);f.save.xp=9;f.storage.setItem('wildlife1',JSON.stringify(f.save));f.reply({status:'already_received'});assert.equal(f.save.googleRewardPending,undefined);assert.equal(JSON.parse(f.storage.getItem('wildlife1')).googleRewardPending,undefined);assert.equal(f.save.xp,9);assert.equal(f.save.coins,20);assert.equal(journal.read(f.storage),null);});

test('paid snapshot validates premium ownership and never mutates local progress',()=>{
 const a={connected:true,accountId:'account-a',busy:false};
 const s={hero:0,coins:20,caseXP:5};
 const window={},bridge={paidCaseAvailable:()=>true,requestPaidCaseState:()=>{}};
 const document={getElementById:()=>null};
 const ctx={a,s,window,bridge,document,state:()=>a};
 const api=vm.runInNewContext(ui.slice(start,end)+'\n({snapshot:()=>paidSnapshot})',ctx);
 const id='00000000-0000-0000-0000-000000000001';
 const row={opening_id:id,equipped:false,sold_for:null,xp_delivered:false,effect:{opening_id:id,xp_credited:25,item:{kind:'premium',tier:2,item:'shoes'}}};
 const payload={accountId:a.accountId,wallet:{available:0,debt:0},batches:[],openings:[],claims:[row],limit:1000};
 const receive=()=>window.wildReceivePaidCaseState(JSON.stringify(payload));
 receive();assert.equal(api.snapshot().premium.length,1);assert.equal(api.snapshot().xp,25);assert.equal(s.caseXP,5);
 receive();assert.equal(api.snapshot().premium.length,1);assert.equal(s.caseXP,5);
 row.xp_delivered=true;receive();assert.equal(api.snapshot().xpRewards.length,0);assert.equal(api.snapshot().xp,25);
 row.xp_delivered=false;receive();assert.equal(api.snapshot().xpRewards.length,1);
 row.effect.item.tier=9;receive();assert.equal(api.snapshot(),null);
 row.effect.item.tier=2;payload.claims.push(row);receive();assert.equal(api.snapshot(),null);
 payload.claims=[row];payload.accountId='account-b';receive();assert.equal(api.snapshot(),null);
});

test('paid XP delivery preserves changed progress, rejects stale rollback, and resumes once',()=>{
 const id='00000000-0000-0000-0000-000000000002';
 function setup(){
  const s={hero:0,level:1,coins:20,caseXP:5};
  const a={connected:true,busy:false,accountId:'account-a',cloudAvailable:true,cloudRevision:1};
  const map=new Map([['wildlife1',JSON.stringify(s)]]);
  const localStorage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const calls=[],window={},bridge={paidCaseAvailable:()=>true,requestPaidCaseState:()=>{},requestPaidXpDelivery:(...v)=>calls.push(v)};
  const ctx={s,a,window,bridge,localStorage,SAVE_KEY:'wildlife1',RECOVERY_KEY:'insurance',document:{getElementById:()=>null},state:()=>a,validRestore:()=>{}};
  const api=vm.runInNewContext(ui.slice(start,end)+'\n({requestPaidXp,paidXpPending,paidXpBlocked,paidXpCanRestore})',ctx);
  window.wildReceivePaidCaseState(JSON.stringify({accountId:a.accountId,wallet:{available:0,debt:0},batches:[],openings:[],claims:[{opening_id:id,equipped:false,sold_for:null,xp_delivered:false,effect:{opening_id:id,xp_credited:25,item:null}}],limit:1000}));
  const reply=(extra={})=>window.wildReceivePaidXpDelivery(JSON.stringify({accountId:a.accountId,openingId:id,result:{status:'delivered',opening_id:id,revision:2,payload:{hero:0,level:1,coins:20,caseXP:30,paidXpRevision550:1,paidXpOwner550:a.accountId,paidXpLast550:id}},...extra}));
  return {s,a,calls,localStorage,api,reply};
 }
 const f=setup();f.api.requestPaidXp(id);assert.equal(f.calls.length,1);f.api.requestPaidXp();assert.deepEqual(f.calls[0],f.calls[1]);
 f.reply();assert.equal(f.s.caseXP,30);assert.equal(JSON.parse(f.localStorage.getItem('wildlife1')).caseXP,30);assert.equal(f.api.paidXpPending(f.a.accountId),null);
 f.reply();assert.equal(f.s.caseXP,30);
 assert.equal(f.s.paidXpRevision550,1);assert.equal(f.s.paidXpPending550,undefined);assert.equal(f.api.paidXpCanRestore(JSON.stringify({hero:0,level:1,coins:20,caseXP:5}),f.a.accountId),false);
 const g=setup();g.api.requestPaidXp(id);assert.equal(g.api.paidXpBlocked(),true);g.s.coins=21;g.s.caseXP=8;g.localStorage.setItem('wildlife1',JSON.stringify(g.s));g.reply();assert.equal(g.s.caseXP,33);assert.equal(g.s.coins,21);assert.equal(g.api.paidXpPending(g.a.accountId),null);assert.equal(g.api.paidXpBlocked(),false);g.reply();assert.equal(g.s.caseXP,33);
 const k=setup();k.api.requestPaidXp(id);delete k.s.paidXpPending550;k.s.coins=22;k.localStorage.setItem('wildlife1',JSON.stringify(k.s));k.reply();assert.equal(k.s.caseXP,5);assert.ok(k.api.paidXpPending(k.a.accountId));
 const h=setup();h.api.requestPaidXp(id);h.reply({result:{status:'save_conflict'}});assert.equal(h.s.caseXP,5);assert.equal(h.api.paidXpPending(h.a.accountId),null);assert.equal(h.s.paidXpPending550,undefined);
 const replay=setup();replay.api.requestPaidXp(id);
 const journalKey='wild.paid.xp.pending.v1.'+replay.a.accountId;
 const intent=replay.localStorage.getItem(journalKey);
 replay.reply();replay.localStorage.setItem(journalKey,intent);
 replay.s.caseXP=12;replay.s.coins=40;replay.localStorage.setItem('wildlife1',JSON.stringify(replay.s));
 replay.api.requestPaidXp();replay.reply();assert.equal(replay.s.caseXP,12);assert.equal(replay.s.coins,40);assert.equal(replay.api.paidXpPending(replay.a.accountId),null);
 const recovery=setup();recovery.api.requestPaidXp(id);recovery.reply({result:{status:'recovery_required',opening_id:id}});
 assert.equal(recovery.api.paidXpPending(recovery.a.accountId).recovery,true);
 assert.equal(recovery.api.paidXpBlocked(),true);assert.equal(recovery.s.caseXP,5);
 const recovered={hero:0,level:1,coins:22,caseXP:30,paidXpRevision550:1,paidXpOwner550:recovery.a.accountId,paidXpLast550:id};
 assert.equal(recovery.api.paidXpCanRestore(JSON.stringify(recovered),recovery.a.accountId),true);
 assert.equal(recovery.api.paidXpCanRestore(JSON.stringify({...recovered,paidXpLast550:'00000000-0000-0000-0000-000000000099'}),recovery.a.accountId),false);
 assert.equal(recovery.api.paidXpCanRestore(JSON.stringify({...recovered,paidXpRevision550:0}),recovery.a.accountId),false);
 assert.equal(recovery.api.paidXpCanRestore(JSON.stringify({...recovered,paidXpOwner550:'other'}),recovery.a.accountId),false);
 const bad=setup();bad.api.requestPaidXp(id);bad.reply({result:{status:'delivered',opening_id:id,revision:2,payload:{...recovered,coins:999}}});assert.equal(bad.s.caseXP,5);assert.ok(bad.api.paidXpPending(bad.a.accountId));
 const uncertain=setup();uncertain.api.requestPaidXp(id);uncertain.reply({rejected:true,reason:'XP requires reconciliation',result:null});assert.ok(uncertain.api.paidXpPending(uncertain.a.accountId));assert.equal(uncertain.s.caseXP,5);

});

test('server premium abilities apply actual effects and share existing limits',()=>{
 const stagedHandler=require('node:child_process').execFileSync('python3',['-c',"import sys;sys.path.insert(0,'tests');from xp550_stage_boot import stage_paid_premium;from pathlib import Path;s=stage_paid_premium(Path('wild-life.html').read_text(encoding='utf-8'));print('\\n'.join(l for l in s.splitlines() if l.startswith(('function effectivePremiumTier550(','function useItem(i)'))))"],{encoding:'utf8'});
 assert.ok(stagedHandler.includes('effectivePremiumTier550(i)'));
 const names=['shoes','textbook','calculator','notebook','headphones','watch'];
 function setup(i){
  const a={connected:true,accountId:'account-a',busy:false};
  const s={hero:0,level:1,coins:20,caseXP:5,correct:0,usedLevel:[0,0,0,0,0,0],skipUses:[0,0,0],bag:[0,0,0,0,0,0]};
  const map=new Map(),localStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const window={},bridge={paidCaseAvailable:()=>true,requestPaidCaseState:()=>{}},document={getElementById:()=>null};
  let renders=0,answers=0,makes=0;
  const ctx={a,s,window,bridge,document,localStorage,state:()=>a,uses504:t=>[0,1,3,4,2][t],q:Object.assign(['Question','right'],{options:['right','wrong1','wrong2','wrong3'],hard:false}),mode:0,locked:false,usedItem:false,hidden:[],retry:false,double:false,feedback:'✓ Правильно!',remaining:()=>5,save:()=>{},shuffle:v=>v,answer:()=>{answers++;s.correct++;},make:()=>{makes++;},render:()=>renders++};
  const staged=stagedHandler;
  const api=vm.runInNewContext(ui.slice(start,end)+'\n'+staged+'\n({useItem,effectivePremiumTier550})',ctx);
  const rows=[4,2].map((tier,j)=>{const id='00000000-0000-0000-0000-00000000000'+(j+1);return {opening_id:id,equipped:false,sold_for:null,xp_delivered:false,effect:{opening_id:id,xp_credited:5,item:{kind:'premium',tier,item:names[i]}}};});
  window.wildReceivePaidCaseState(JSON.stringify({accountId:a.accountId,wallet:{available:0,debt:0},batches:[],openings:[],claims:rows,limit:1000}));
  return {a,s,ctx,api,window,answers:()=>answers,makes:()=>makes,renders:()=>renders};
 }
 for(let i=0;i<6;i++){
  const f=setup(i);assert.equal(f.api.effectivePremiumTier550(i),2);assert.equal(f.ctx.uses504(f.api.effectivePremiumTier550(i)),3);
  f.api.useItem(i);assert.equal(f.s.usedLevel[i],1);assert.equal(f.ctx.usedItem,true);assert.equal(f.s.bag[i],0);
  if(i===0){assert.equal(f.answers(),1);assert.equal(f.s.correct,0);assert.equal(f.s.skipUses[0],1);}
  if(i===1||i===2)assert.equal(f.ctx.hidden.length,i===1?2:1);
  if(i===3)assert.equal(f.ctx.retry,true);
  if(i===4)assert.equal(f.makes(),1);
  if(i===5)assert.equal(f.ctx.double,true);
  f.api.useItem(i);assert.equal(f.s.usedLevel[i],1);
  f.ctx.usedItem=false;f.s.usedLevel[i]=3;f.api.useItem(i);assert.equal(f.s.usedLevel[i],3);
  f.s.usedLevel[i]=0;f.a.accountId='other';f.api.useItem(i);assert.equal(f.s.usedLevel[i],0);
 }
 const g=setup(2);g.ctx.mode=1;g.api.useItem(2);assert.equal(g.s.usedLevel[2],0);
});

test('native receipt attempt invalidates paid snapshot and forces fresh balance',()=>{
 const a={connected:true,accountId:'account-a',busy:false,paidReceiptRevision:0};
 const calls=[],timers=[],window={},bridge={paidCaseAvailable:()=>true,requestPaidCaseState:owner=>calls.push(owner)};
 const ctx={a,window,bridge,document:{getElementById:()=>null},state:()=>a,Date:{now:()=>1000},setTimeout:fn=>timers.push(fn)};
 const api=vm.runInNewContext(ui.slice(start,end)+'\n({refreshPaidSnapshot,snapshot:()=>paidSnapshot})',ctx);
 const receive=()=>window.wildReceivePaidCaseState(JSON.stringify({accountId:a.accountId,wallet:{available:250,debt:0},batches:[],openings:[],claims:[],limit:1000}));
 api.refreshPaidSnapshot(a);timers.shift()();receive();assert.equal(api.snapshot().balance,250);
 api.refreshPaidSnapshot(a);assert.equal(timers.length,0);
 a.paidReceiptRevision=1;api.refreshPaidSnapshot(a);assert.equal(api.snapshot(),null);assert.equal(timers.length,1);
 a.busy=true;timers.shift()();assert.equal(calls.length,1);a.busy=false;api.refreshPaidSnapshot(a);timers.shift()();assert.equal(calls.length,2);receive();assert.equal(api.snapshot().balance,250);
 a.accountId='account-b';api.refreshPaidSnapshot(a);assert.equal(api.snapshot(),null);timers.shift()();assert.deepEqual(calls,['account-a','account-a','account-b']);
});

function adFixture(effect){
 const id='00000000-0000-0000-0000-000000000123';
 const s={hero:0,level:1,coins:20,cases:2,temp510:Array.from({length:6},()=>[0,0,0,0,0])};
 const a={connected:true,accountId:'account-a',busy:false,cloudAvailable:true,cloudRevision:1};
 const map=new Map([['wildlife1',JSON.stringify(s)]]),calls=[],timers=[];
 const localStorage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const window={},bridge={rewardedAdsAvailable:()=>true,requestAdState:()=>{},requestAdDelivery:(...v)=>calls.push(v)};
 const ctx={s,a,window,bridge,localStorage,SAVE_KEY:'wildlife1',document:{getElementById:()=>null},state:()=>a,validRestore:()=>{},setTimeout:f=>timers.push(f)};
 const api=vm.runInNewContext(ui.slice(start,end)+'\n({adRequestDelivery,adPending,adExpected,adRewardCanRestore,adRewardBlocked,adRewardRecovery,snapshot:()=>adSnapshot})',ctx);
 const receive=(extra={})=>window.wildReceiveAdState550(JSON.stringify({accountId:a.accountId,day:'2026-12-08',counts:{coins:1,golden:3,shoes:1},pending:null,rewards:[{id,effect}],...extra}));
 receive();
 const reply=(extra={})=>{const p=api.adPending(a.accountId);window.wildReceiveAdDelivery550(JSON.stringify({accountId:a.accountId,result:{status:'delivered',attempt_id:id,revision:2,payload:api.adExpected(p)},...extra}));};
 return {id,s,a,localStorage,api,window,calls,timers,receive,reply};
}
test('verified ad entitlements credit actual game fields exactly once',()=>{
 const names=['shoes','textbook','calculator','notebook','headphones','watch'];
 const rewards=[{kind:'free_coins',coins:10},{kind:'golden_case',quantity:1},...names.map(item=>({kind:'temporary_item',item,tier:1,quantity:1}))];
 for(const e of rewards){
  const f=adFixture(e);
  f.api.adRequestDelivery(f.id);assert.equal(f.calls.length,1);assert.equal(f.api.adRewardBlocked(),true);
  f.api.adRequestDelivery();assert.deepEqual(f.calls[0],f.calls[1]);
  f.s.coins=21;f.localStorage.setItem('wildlife1',JSON.stringify(f.s));f.reply();
  assert.equal(f.s.coins,e.kind==='free_coins'?31:21);
  assert.equal(f.s.cases,e.kind==='golden_case'?3:2);
  assert.equal(f.s.temp510.reduce((n,r)=>n+r[1],0),e.kind==='temporary_item'?1:0);
  if(e.kind==='temporary_item')assert.equal(f.s.temp510[names.indexOf(e.item)][1],1);
  assert.equal(f.s.adRewardRevision550,1);assert.equal(f.api.adPending(f.a.accountId),null);
  assert.equal(f.api.adRewardCanRestore(JSON.stringify({hero:0,level:1,coins:20}),f.a.accountId),false);
  const saved=JSON.stringify(f.s);f.window.wildReceiveAdDelivery550('{}');assert.equal(JSON.stringify(f.s),saved);
 }
});
test('earned native event never grants, invalid snapshots and wrong account fail closed',()=>{
 const f=adFixture({kind:'free_coins',coins:10});
 const queued=f.timers.length;f.window.wildAdEvent550(f.a.accountId,'awaiting_verification');assert.equal(f.s.coins,20);assert.equal(f.timers.length,queued+1);
 f.receive({counts:{coins:6}});assert.equal(f.api.snapshot(),null);f.api.adRequestDelivery(f.id);assert.equal(f.calls.length,0);
 f.receive({accountId:'other'});assert.equal(f.api.snapshot(),null);
 f.receive();f.api.adRequestDelivery(f.id);f.s.coins=22;delete f.s.adRewardPending550;f.localStorage.setItem('wildlife1',JSON.stringify(f.s));f.reply();assert.equal(f.s.coins,22);assert.ok(f.api.adPending(f.a.accountId));
});
test('ad save conflict clears pending marker; confirmed recovery permits only current lineage',()=>{
 const f=adFixture({kind:'golden_case',quantity:1});
 f.api.adRequestDelivery(f.id);f.reply({result:{status:'save_conflict',attempt_id:f.id}});
 assert.equal(f.s.cases,2);assert.equal(f.api.adPending(f.a.accountId),null);assert.equal(f.s.adRewardPending550,undefined);
 const g=adFixture({kind:'free_coins',coins:10});g.api.adRequestDelivery(g.id);
 g.reply({result:{status:'recovery_required',attempt_id:g.id}});assert.ok(g.api.adRewardRecovery(g.a));
 const p=g.api.adPending(g.a.accountId);assert.equal(g.api.adRewardCanRestore(p.raw,g.a.accountId),false);
 assert.equal(g.api.adRewardCanRestore(JSON.stringify(g.api.adExpected(p)),g.a.accountId),true);
});

test('verified state auto-claims once without overwriting conflicting cloud progress',()=>{
 const f=adFixture({kind:'free_coins',coins:10});
 assert.equal(f.s.coins,20);assert.equal(f.calls.length,0);assert.equal(f.timers.length,1);
 f.timers.shift()();assert.equal(f.calls.length,1);assert.equal(f.s.coins,20);
 f.receive();while(f.timers.length)f.timers.shift()();assert.equal(f.calls.length,1);
 f.reply({result:{status:'save_conflict',attempt_id:f.id}});
 f.receive();while(f.timers.length)f.timers.shift()();assert.equal(f.calls.length,1);assert.equal(f.s.coins,20);
 f.a.cloudRevision=2;f.receive();f.timers.shift()();assert.equal(f.calls.length,2);
});
