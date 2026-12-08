import test from 'node:test';
import assert from 'node:assert/strict';
import {internalTesterAllowed,internalReceiptAllowed} from '../supabase/functions/_shared/monetization-test-gate.mjs';
const a='00000000-0000-0000-0000-000000000001',b='00000000-0000-0000-0000-000000000002';
test('only explicit internal mode and authenticated allowlisted UUIDs pass',()=>{
 assert.equal(internalTesterAllowed('internal',a,a),true);
 assert.equal(internalTesterAllowed('internal',a+', '+b,b),true);
 for(const v of [[undefined,a,a],['production',a,a],['internal','',a],['internal',a,b],['internal',a+',*',a],['internal','*',a],['internal',a,'not-an-id']])assert.equal(internalTesterAllowed(...v),false);
});
test('only verified Google license-test receipts are credited',()=>{
 assert.equal(internalReceiptAllowed('internal',{purchaseType:0}),true);
 for(const v of [undefined,null,{}, {purchaseType:'0'},{purchaseType:1},{purchaseType:2}])assert.equal(internalReceiptAllowed('internal',v),false);
 assert.equal(internalReceiptAllowed('production',{purchaseType:0}),false);
});
