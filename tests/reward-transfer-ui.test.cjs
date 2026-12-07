const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ui = fs.readFileSync('wild-account550.js','utf8');
const native = fs.readFileSync('android/app/src/main/java/com/wildhelp/wildlife/WildAuth.java','utf8');
const bridgeSource = fs.readFileSync('android/app/src/main/java/com/wildhelp/wildlife/MainActivity.java','utf8');
const start = ui.indexOf('  function rewardTransferReady(a)');
const end = ui.indexOf('  const SAVE_KEY=',start);
assert.ok(start>=0 && end>start);
const readyState = {connected:true,busy:false,walletAvailable:true,walletBalance:100,cloudAvailable:true,cloudRevision:3,cloudPreviewRevision:3,cloudPreviewLevel:1};
function guard(bridge) {
 return vm.runInNewContext(ui.slice(start,end)+'\nrewardTransferReady',{bridge});
}
const enabled={rewardTransferAvailable:()=>true,transferGoogleReward:()=>{}};
test('disabled and absent native bridge never show reward action',()=>{
 for(const b of [{}, {...enabled,rewardTransferAvailable:()=>false},{...enabled,rewardTransferAvailable:()=>{throw Error('bridge')}}]) assert.equal(guard(b)(readyState),false);
});
test('only connected idle current preview with enough funds is eligible',()=>{
 const ready=guard(enabled);
 assert.equal(ready(readyState),true);
 for(const bad of [{connected:false},{busy:true},{walletAvailable:false},{walletBalance:99},{cloudAvailable:false},{cloudRevision:0},{cloudRevision:3.5},{cloudPreviewRevision:2},{cloudPreviewLevel:0}]) assert.equal(ready({...readyState,...bad}),false,JSON.stringify(bad));
});
test('confirmation passes captured save and native comparison precedes RPC',()=>{
 assert.match(ui,/JSON\.stringify\(s\)!==p\.live/);
 assert.match(ui,/bridge\.transferGoogleReward\(p\.revision,p\.raw\)/);
 assert.match(bridgeSource,/GOOGLE_REWARD_TRANSFER_ENABLED = false/);
 assert.match(bridgeSource,/auth\.transferGoogleReward\(expectedRevision,localRaw\)/);
 const handler=native.slice(native.indexOf('void transferGoogleReward('),native.indexOf('void prepareCloudRestore('));
 const comparison=handler.indexOf('!sameSaveValue(local,cloud)');
 const rpc=handler.indexOf('rpc/wild_transfer_google_reward');
 assert.ok(comparison>=0 && rpc>comparison);
 assert.match(handler,/remote\.getLong\("revision"\) != expectedRevision/);
 assert.match(handler,/transferred == replayed/);
});
