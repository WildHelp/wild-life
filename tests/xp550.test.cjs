'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {caps550,migrateXP550,levelComplete550,allocateReserve550} = require('../wild-xp550.js');
test('all game thresholds split equally across five disciplines', () => {
  for (const n of [100,250,400,600,850,1100,1400,1750,2150,2600,3050]) {
    assert.deepEqual(caps550(n), Array(5).fill(n/5));
  }
});
test('nondivisible thresholds preserve every XP', () => {
  for (let n=0; n<=1000; n++) {
    const a=caps550(n);
    assert.equal(a.length,5);
    assert.equal(a.reduce((x,y)=>x+y,0),n);
    assert.ok(Math.max(...a)-Math.min(...a)<=1);
  }
  assert.deepEqual(caps550(101),[21,20,20,20,20]);
});
test('invalid thresholds rejected', () => {
  for (const n of [-1,1.5,NaN,Infinity,'100',null,Number.MAX_SAFE_INTEGER+1]) {
    assert.throws(()=>caps550(n),RangeError);
  }
});

test('legacy migration preserves XP, reserve and unrelated state without double credit', () => {
  for (const total of [100,250,400,600,850,1100,1400,1750,2150,2600]) {
    for (let n=0;n<=total;n++) {
      const q=Math.floor(n/4);
      const s={level:5,catXP:[q,n-2*q,q],caseXP:37,knowledge550:{xp:[10,12]},coins:55};
      const t=migrateXP550(s,total);
      assert.equal(t.xp,n);
      assert.equal(t.catXP.reduce((a,b)=>a+b,0),n);
      assert.ok(t.catXP.every((v,i)=>v<=caps550(total)[i]));
      assert.equal(t.level,s.level);
      assert.equal(t.caseXP,s.caseXP);
      assert.equal(t.coins,s.coins);
      assert.equal(t.knowledge550,s.knowledge550);
      assert.equal(migrateXP550(t,total),t);
      assert.equal(s.catXP.length,3);
    }
  }
});
test('migration rejects corrupt or unknown legacy schema', () => {
  for(const s of [{catXP:[1,2]},{catXP:[-1,2,3]},{catXP:[100,100,100]},{xpSchema550:2,catXP:[1,2,3]}]) {
    assert.throws(()=>migrateXP550(s,100),RangeError);
  }
});

test('all five disciplines are required for level completion',()=>{
  for(const n of [100,250,400,600,850,1100,1400,1750,2150,2600]){
    const caps=caps550(n);
    assert.equal(levelComplete550(caps,n),true);
    for(let i=0;i<5;i++){const a=caps.slice();a[i]--;assert.equal(levelComplete550(a,n),false);}
  }
});
test('reserve conserves XP, respects half-level budget and leaves final XP',()=>{
  for(const n of [100,250,400,600,850,1100,1400,1750,2150,2600]){
    const caps=caps550(n);
    for(let p=0;p<=n;p++){
      const a=caps550(p),s={level:3,catXP:a,caseXP:n+10,caseLevel42:3,caseUsed42:Math.floor(n/4)};
      const t=allocateReserve550(s,n);
      assert.equal(t.total,s.caseXP-t.state.caseXP);
      assert.equal(t.state.xp,p+t.total);
      assert.ok(t.state.caseUsed42<=Math.floor(n/2));
      assert.ok(t.state.catXP.every((v,i)=>v<=Math.max(a[i],caps[i]-1)));
      assert.equal(a.reduce((x,y)=>x+y,0),p);
      assert.equal(allocateReserve550(t.state,n).total,0);
    }
  }
});
test('reserve budget resets on new level',()=>{
  const s={level:2,catXP:[0,0,0,0,0],caseXP:200,caseLevel42:1,caseUsed42:50};
  const t=allocateReserve550(s,250);
  assert.deepEqual(t.parts,[25,25,25,25,25]);
  assert.equal(t.state.caseXP,75);
  assert.equal(t.state.caseLevel42,2);
});

const fs = require('node:fs');
const vm = require('node:vm');
const accountSource = fs.readFileSync(require('node:path').join(__dirname,'../wild-account550.js'),'utf8');
const start = accountSource.indexOf('  function validRestore(raw,level){');
const end = accountSource.indexOf('  function restoreMessage(',start);
assert.ok(start>=0 && end>start,'restore validator must exist');
const restore = vm.runInNewContext(accountSource.slice(start,end)+'\nvalidRestore;', {TextEncoder});
const oldSave = {v2:true,hero:1,level:2,catXP:[10,20,30],counts:[1,2,3],specialAt:[0,0,0],coins:55,xp:60,correct:6,caseXP:37};
const newSave = {...oldSave,xpSchema550:1,catXP:[12,12,12,12,12]};
test('restore accepts legacy and versioned five-track progress without mutation',()=>{
  for(const data of [oldSave,{...oldSave,xpSchema550:0},{...oldSave,xpSchema550:null},newSave]){
    const raw=JSON.stringify(data);
    assert.equal(JSON.stringify(restore(raw,2)),raw);
  }
});
test('restore rejects mismatched schemas, malformed tracks and unrelated array changes',()=>{
  for(const data of [{...oldSave,xpSchema550:1},{...newSave,xpSchema550:0},{...newSave,xpSchema550:2},{...newSave,xpSchema550:'1'},{...newSave,catXP:[1,2,3,4,-1]},{...newSave,catXP:[1,2,3,4,0.5]},{...newSave,counts:[1,2,3,4,5]},{...newSave,specialAt:[0,0,0,0,0]}]){
    assert.throws(()=>restore(JSON.stringify(data),2),/progress|XP schema/);
  }
});
test('restore retains size, level and unsafe content guards',()=>{
  assert.throws(()=>restore(JSON.stringify(newSave),3),/core/);
  assert.throws(()=>restore(JSON.stringify({...newSave,name:'<img>'}),2),/text/);
  assert.throws(()=>restore(JSON.stringify({...newSave,name:'x'.repeat(262144)}),2),/size/);
  assert.throws(()=>restore(JSON.stringify(newSave).replace(/}$/,',"__proto__":{}}'),2),/key/);
});

test('boot migration requires legacy normalization and preserves valid saved progress',()=>{
  const {prepareXPBoot550}=require('../wild-xp550.js');
  const legacy={v2:true,level:1,catXP:[10,20,10],xp:40,coins:55,caseXP:37};
  const next=prepareXPBoot550(legacy,100);
  assert.deepEqual(next.catXP,[8,8,8,8,8]);
  assert.equal(next.xp,40);
  assert.equal(next.coins,55);
  assert.equal(next.caseXP,37);
  assert.equal(prepareXPBoot550(next,100),next);
  assert.deepEqual(legacy.catXP,[10,20,10]);
  assert.throws(()=>prepareXPBoot550({...legacy,v2:false},100),/normalization/);
  assert.throws(()=>prepareXPBoot550({...next,xp:41},100),/Inconsistent/);
  assert.throws(()=>prepareXPBoot550({...next,catXP:[21,0,0,0,0],xp:21},100),/Invalid discipline/);
});

test('approved level coin reward follows completed XP threshold and highest level guard',()=>{
  const {levelCoins550}=require('../wild-xp550.js');
  for(const [xp,level,coins] of [[100,2,30],[250,3,38],[600,5,55],[2150,10,133],[6650,20,358],[8900,25,470],[20150,50,1033],[42650,100,2158]]){
    assert.equal(levelCoins550(xp,level,level-1),coins);
    assert.equal(levelCoins550(xp,level,level),0);
    assert.equal(levelCoins550(xp,level,level+1),0);
  }
  assert.throws(()=>levelCoins550(-1,2,1),RangeError);
  assert.throws(()=>levelCoins550(100,1,1),RangeError);
});

test('direct discipline XP is capped, isolated and requires all five for completion',()=>{
  const {applyDisciplineXP550}=require('../wild-xp550.js');
  const s={xpSchema550:1,level:1,catXP:[20,20,20,19,0],xp:79,coins:55,caseXP:37};
  const geo=applyDisciplineXP550(s,100,3,8);
  assert.equal(geo.applied,1);
  assert.equal(geo.complete,false);
  assert.equal(geo.state.xp,80);
  assert.equal(geo.state.caseXP,37);
  const memory=applyDisciplineXP550(geo.state,100,4,25);
  assert.equal(memory.applied,20);
  assert.equal(memory.complete,true);
  assert.equal(memory.state.coins,55);
  assert.equal(memory.state.level,1);
  assert.equal(applyDisciplineXP550(memory.state,100,4,5).applied,0);
  const wrong=applyDisciplineXP550(memory.state,100,4,-25);
  assert.equal(wrong.applied,-20);
  assert.equal(wrong.complete,false);
  assert.deepEqual(s.catXP,[20,20,20,19,0]);
  for(const i of [-1,5,1.5]) assert.throws(()=>applyDisciplineXP550(s,100,i,5),RangeError);
  assert.throws(()=>applyDisciplineXP550(s,100,4,1.5),RangeError);
});

test('shared level transition pays once, resets only level resources and preserves reserve',()=>{
  const {finishLevel550}=require('../wild-xp550.js');
  const s={xpSchema550:1,hero:1,level:1,highestLevel:1,coins:55,catXP:[20,20,20,20,20],xp:100,caseXP:37,caseLevel42:1,caseUsed42:50,counts:[4,5,6],specialAt:[25,25,25]};
  const incomplete={...s,catXP:[20,20,20,20,19],xp:99};
  assert.equal(finishLevel550(incomplete,100,10).state,incomplete);
  const t=finishLevel550(s,100,10);
  assert.equal(t.advanced,true);
  assert.equal(t.base,30);
  assert.equal(t.bonus,8);
  assert.equal(t.coins,38);
  assert.equal(t.state.coins,93);
  assert.equal(t.state.level,2);
  assert.equal(t.state.highestLevel,2);
  assert.deepEqual(t.state.catXP,[0,0,0,0,0]);
  assert.equal(t.state.xp,0);
  assert.equal(t.state.caseXP,37);
  assert.equal(t.state.caseUsed42,0);
  assert.equal(t.state.caseLevel42,2);
  assert.deepEqual(t.state.usedLevel,Array(6).fill(0));
  assert.deepEqual(t.state.itemUses,[0,0,0]);
  assert.deepEqual(t.state.skipUses,[0,0,0]);
  assert.equal(t.state.counts,s.counts);
  assert.equal(t.state.specialAt,s.specialAt);
  assert.equal(finishLevel550(t.state,250,10).advanced,false);
  assert.equal(finishLevel550({...s,highestLevel:5},100,10).coins,0);
  assert.equal(s.coins,55);
  assert.equal(s.level,1);
});

test('atomic answer transition credits level reward only once across all five disciplines',()=>{
  const {resolveXPAnswer550}=require('../wild-xp550.js');
  for(let i=0;i<5;i++){
    const catXP=Array(5).fill(20);catXP[i]=19;
    const s={xpSchema550:1,hero:1,level:1,highestLevel:1,coins:55,catXP,xp:99,caseXP:37};
    const wrong=resolveXPAnswer550(s,100,i,-1,10);
    assert.equal(wrong.advanced,false);
    assert.equal(wrong.state.coins,55);
    const t=resolveXPAnswer550(s,100,i,5,10);
    assert.equal(t.applied,1);
    assert.equal(t.advanced,true);
    assert.equal(t.coins,38);
    assert.equal(t.state.coins,93);
    assert.equal(t.state.caseXP,37);
    const next=resolveXPAnswer550(t.state,250,i,5,10);
    assert.equal(next.advanced,false);
    assert.equal(next.coins,0);
    assert.equal(next.state.coins,93);
    assert.equal(resolveXPAnswer550({...s,highestLevel:2},100,i,5,10).coins,0);
  }
});

test('cloud restore followed by XP boot preserves legacy and new saves across repeated reloads',()=>{
  const {prepareXPBoot550}=require('../wild-xp550.js');
  for(const saved of [oldSave,newSave]){
    const restored=restore(JSON.stringify(saved),2);
    const migrated=prepareXPBoot550(JSON.parse(JSON.stringify(restored)),250);
    assert.deepEqual(migrated.catXP,[12,12,12,12,12]);
    for(const field of ['level','hero','coins','xp','caseXP','correct']) assert.equal(migrated[field],saved[field]);
    const reloaded=restore(JSON.stringify(migrated),2);
    assert.equal(JSON.stringify(prepareXPBoot550(JSON.parse(JSON.stringify(reloaded)),250)),JSON.stringify(migrated));
  }
});

// Multiple case/step/manual claims share one level budget and cannot finish a track.
test('repeated reserve claims from different reward sources share the same cap',()=>{
  let state={level:1,catXP:[0,0,0,0,0],xp:0,caseXP:0,caseLevel42:1,caseUsed42:0};
  for(const reward of [17,23,100]) {
    state={...state,caseXP:state.caseXP+reward};
    const result=allocateReserve550(state,100);
    assert.equal(result.parts.length,5);
    assert.equal(result.parts.reduce((a,b)=>a+b,0),result.total);
    state=result.state;
  }
  assert.equal(state.xp,50);
  assert.equal(state.caseUsed42,50);
  assert.equal(state.caseXP,90);
  assert.ok(state.catXP.every(v=>v<20));
  assert.equal(allocateReserve550(state,100).total,0);
});

// Level coin bonuses retain legacy hero and financial asset semantics, without double payout.
test('level reward bonus matrix preserves rounding and highest-level protection',()=>{
  const {finishLevel550}=require('../wild-xp550.js');
  for(const total of [100,250,2150,42650]) for(const hero of [0,1,2,3,4,5]) for(const assetBonus of [0,5,10,25,50]) {
    const s={xpSchema550:1,hero,level:9,highestLevel:9,coins:100,catXP:caps550(total),xp:total,caseXP:37};
    const base=25+Math.round(total/20), bonus=Math.round(base*((hero===1?15:0)+assetBonus)/100);
    const t=finishLevel550(s,total,assetBonus);
    assert.equal(t.base,base); assert.equal(t.bonus,bonus); assert.equal(t.coins,base+bonus);
    assert.equal(t.state.coins,100+base+bonus); assert.equal(t.state.caseXP,37);
    const replay=finishLevel550({...s,highestLevel:10},total,assetBonus);
    assert.equal(replay.coins,0); assert.equal(replay.state.coins,100);
  }
});
