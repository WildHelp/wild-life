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
