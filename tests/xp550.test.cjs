'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {caps550} = require('../wild-xp550.js');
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
