import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCase, secureDraw, resolveServerCase} from '../supabase/functions/_shared/paid-case-candidate.mjs';
const run=(kind,values)=>resolveCase(kind,()=>values.shift()??0);
test('premium exhaustive probability buckets',()=>{
 const xp={}, tiers={};
 for(let i=0;i<10000;i++){const a=run('premium',[i,0,i,0]);xp[a.xp]=(xp[a.xp]??0)+1;tiers[a.tier]=(tiers[a.tier]??0)+1;}
 assert.deepEqual(xp,{1:5000,11:3000,21:1500,36:500});
 assert.deepEqual(tiers,{0:6500,1:2000,2:450,3:50,4:1000});
 assert.equal(run('premium',[9999,14,49,5]).xp,50);
 assert.equal(run('premium',[0,0,49,5]).item,'watch');
});
test('equipment exhaustive probability buckets',()=>{
 const counts={};
 for(let i=0;i<10000;i++){const a=run('equipment',[i,0]);const k=a.type+':'+a.rarity;counts[k]=(counts[k]??0)+1;}
 assert.deepEqual(counts,{'xp:0':3500,'coins:0':2000,'item:0':1500,'coins:1':1000,'item:1':1000,'coins:2':400,'item:2':500,'coins:3':50,'item:3':50});
 assert.equal(run('equipment',[0,125]).amount,150);
 assert.equal(run('equipment',[3500,25]).amount,75);
 assert.equal(run('equipment',[7000,100]).amount,200);
 assert.equal(run('equipment',[9999,6]).slot,6);
});
test('reject invalid input',()=>{
 assert.throws(()=>run('invalid',[0]));
 for(const x of [-1,10000,0.5,NaN])assert.throws(()=>run('premium',[x]));
});

test('secure random rejects biased tail',()=>{
 const values=[4294967295,4294967290,12345]; let calls=0;
 const random={getRandomValues(a){a[0]=values[calls++];return a;}};
 assert.equal(secureDraw(10000,random),2345);assert.equal(calls,3);
 for(const n of [0,-1,1.5,4294967297,NaN])assert.throws(()=>secureDraw(n,random));
 assert.equal(secureDraw(1,{getRandomValues(a){a[0]=4294967295;return a;}}),0);
});
test('server resolver smoke test',()=>{
 for(let i=0;i<100;i++){
 const a=resolveServerCase('premium');assert.ok(a.xp>=1&&a.xp<=50);assert.ok([0,1,2,3,4].includes(a.tier));
 const b=resolveServerCase('equipment');assert.ok(['xp','coins','item'].includes(b.type));
 }
});
