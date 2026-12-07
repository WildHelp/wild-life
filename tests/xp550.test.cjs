'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {caps550,migrateXP550} = require('../wild-xp550.js');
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
