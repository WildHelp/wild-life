import test from 'node:test';
import assert from 'node:assert/strict';
import {rewardForVerifiedView,TEMP_ITEMS,COIN_LIMIT,GOLDEN_LIMIT,TEMP_ITEM_LIMIT} from '../supabase/functions/_shared/rewarded-ad-policy.mjs';
test('five coin ads grant exactly 50 free coins',()=>{
 let total=0;
 for(let n=0;n<COIN_LIMIT;n++)total+=rewardForVerifiedView('coins',n).coins;
 assert.equal(total,50);
 assert.throws(()=>rewardForVerifiedView('coins',5),/Daily limit/);
});
test('three independent golden views grant exactly one case',()=>{
 for(let n=0;n<2;n++)assert.deepEqual(rewardForVerifiedView('golden',n),{kind:'golden_progress',completed:n+1,required:GOLDEN_LIMIT});
 assert.deepEqual(rewardForVerifiedView('golden',2),{kind:'golden_case',quantity:1});
 assert.throws(()=>rewardForVerifiedView('golden',3),/Daily limit/);
});
test('each of six temporary items has its own five-view daily cap',()=>{
 let total=0;
 for(const item of TEMP_ITEMS){
  for(let n=0;n<TEMP_ITEM_LIMIT;n++){assert.deepEqual(rewardForVerifiedView('temporary',n,item),{kind:'temporary_item',item,tier:1,quantity:1});total++;}
  for(const n of [5,6,1000])assert.throws(()=>rewardForVerifiedView('temporary',n,item),/Daily limit/);
 }
 assert.equal(total,30);
 assert.equal(total+COIN_LIMIT+GOLDEN_LIMIT,38);
});
test('rejects invalid placement, counters, and item selection',()=>{
 for(const args of [['coins',-1],['golden',0.5],['temporary',0,'invalid'],['temporary',0],['coins',0,'shoes'],['golden',0,'shoes'],['unknown',0]])assert.throws(()=>rewardForVerifiedView(...args));
});
