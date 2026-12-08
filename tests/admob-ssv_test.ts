import {assertEquals,assertRejects,assertThrows} from "jsr:@std/assert@1.0.14";
import {derToRaw,verifyAdCallback,makeGoogleKeyLoader} from "../supabase/functions/_shared/admob-ssv.mjs";
function encode(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function toDer(raw:Uint8Array){
 const int=(a:Uint8Array)=>{let i=0;while(i<a.length-1&&a[i]===0)i++;let n=Array.from(a.slice(i));if(n[0]&128)n.unshift(0);return [2,n.length,...n];};
 const body=[...int(raw.slice(0,32)),...int(raw.slice(32))];return new Uint8Array([48,body.length,...body]);
}
const payload="ad_network=123&ad_unit=123456&custom_data=00000000-0000-0000-0000-000000000001&reward_amount=1&reward_item=wild_reward&timestamp=1796688000000&transaction_id=abcdef1234567890";
Deno.test("SSV verifies exact signed bytes, rejects tampering, duplicates and wrong unit",async()=>{
 const keys=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const sign=async(s:string)=>{const raw=new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},keys.privateKey,new TextEncoder().encode(s)));return "https://example.invalid/?"+s+"&signature="+encode(toDer(raw))+"&key_id=123";};
 const lookup=async(id:string)=>id==="123"?keys.publicKey:null;
 const url=await sign(payload);
 assertEquals(await verifyAdCallback(url,lookup,"123456"),{attempt:"00000000-0000-0000-0000-000000000001",transaction:"abcdef1234567890",eventAt:new Date(1796688000000).toISOString()});
 await assertRejects(()=>verifyAdCallback(url.replace("reward_amount=1","reward_amount=2"),lookup,"123456"));
 await assertRejects(()=>verifyAdCallback(url,lookup,"999"));
 await assertRejects(()=>verifyAdCallback(url.replace("key_id=123","key_id=124"),lookup,"123456"));
 await assertRejects(()=>verifyAdCallback(url+"&extra=1",lookup,"123456"));
 await assertRejects(async()=>verifyAdCallback(await sign(payload+"&reward_amount=1"),lookup,"123456"));
 await assertRejects(async()=>verifyAdCallback(await sign(payload.replace("wild_reward","coins")),lookup,"123456"));
});
Deno.test("DER rejects truncation, negative integer and noncanonical encodings",()=>{
 for(const v of [[48,0],[48,6,2,1,128,2,1,1],[48,7,2,2,0,1,2,1,1],[48,6,2,1,1,2,1,0]])assertThrows(()=>derToRaw(new Uint8Array(v)));
});
Deno.test("Google key cache only accepts fixed key origin and refreshes after one hour",async()=>{
 const keys=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const base64=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("spki",keys.publicKey))));
 let now=0,calls=0;
 const load=makeGoogleKeyLoader(async(url:RequestInfo|URL)=>{assertEquals(String(url),"https://www.gstatic.com/admob/reward/verifier-keys.json");calls++;return Response.json({keys:[{keyId:123,base64}]});},()=>now);
 if(!await load("123"))throw Error("No key");await load("123");assertEquals(calls,1);now=3600001;await load("123");assertEquals(calls,2);
});
