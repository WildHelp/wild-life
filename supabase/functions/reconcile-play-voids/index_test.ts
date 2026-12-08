import {handleReconciliation} from "./index.ts";
const secret="test-only-refund-reconcile-secret-not-for-production";
function request(token?:string,method="POST"){
  return new Request("https://example.invalid/reconcile-play-voids",{method,headers:token?{Authorization:"Bearer "+token}:{}});
}
function expect(value:boolean,message:string){if(!value)throw new Error(message);}
Deno.test("refund worker refuses public callers and stays disabled with valid scheduler secret",async()=>{
  const values:Record<string,string|undefined>={WILD_VOID_RECONCILE_SECRET:secret,WILD_PAID_WALLET_READY:"false",WILD_VOID_RECONCILE_ENABLED:"false",WILD_RTDN_PUSH_EMAIL:undefined,WILD_RTDN_AUDIENCE:undefined};
  const previous=new Map<string,string|undefined>();
  for(const [key,value] of Object.entries(values)){previous.set(key,Deno.env.get(key));if(value===undefined)Deno.env.delete(key);else Deno.env.set(key,value);}
  try{
    expect((await handleReconciliation(request(undefined,"GET"))).status===405,"wrong method accepted");
    expect((await handleReconciliation(request())).status===401,"anonymous caller accepted");
    expect((await handleReconciliation(request("incorrect"))).status===401,"wrong secret accepted");
    expect((await handleReconciliation(request(secret))).status===503,"disabled worker executed");
    Deno.env.set("WILD_PAID_WALLET_READY","true");
    expect((await handleReconciliation(request(secret))).status===503,"worker flag bypassed");
  }finally{for(const [key,value] of previous){if(value===undefined)Deno.env.delete(key);else Deno.env.set(key,value);}}
});
