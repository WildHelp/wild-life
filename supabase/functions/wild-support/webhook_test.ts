Deno.test("webhook security and menu routing", async () => {
 const env:Record<string,string>={WILD_SUPPORT_WEBHOOK_SECRET:"test-secret-0123456789-abcdefghijklmnop",WILD_SUPPORT_BOT_TOKEN:"999:fake",WILD_SUPPORT_ADMIN_CHAT_ID:"100",SUPABASE_URL:"https://example.invalid",SUPABASE_SERVICE_ROLE_KEY:"fake-service-key"};
 for(const [k,v] of Object.entries(env)) Deno.env.set(k,v);
 const calls:{url:string,body:any}[]=[];
 const original=globalThis.fetch;
 let validProofHash=""; let used=false;
 globalThis.fetch=async (input,init)=>{
  const url=String(input),body=JSON.parse(String(init?.body??"{}"));
  calls.push({url,body});
  let result:unknown={ok:true};
  if(url.endsWith("/getMe")) result={ok:true,result:{username:"WildLegendSupportBot"}};
  else if(url.endsWith("/wild_support_consume_activation")) {result=!used && body.p_hash===validProofHash; if(result) used=true;}
  else if(url.includes("/rpc/wild_support_language")) result="uk";
  else if(url.includes("/rpc/wild_support_active_ticket")) result=null;
  else if(url.includes("/rpc/")) throw new Error("Unexpected RPC");
  return new Response(JSON.stringify(result),{headers:{"Content-Type":"application/json"}});
 };
 try {
  const {handleWebhook}=await import("./index.ts");
  const assert=(condition:boolean,message:string)=>{if(!condition) throw new Error(message);};
  const request=(body:unknown,secret="test-secret-0123456789-abcdefghijklmnop")=>new Request("https://example.invalid",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":secret},body:JSON.stringify(body)});
  const message=(text:string)=>({message:{chat:{id:101,type:"private"},from:{id:101,language_code:"en"},text}});
  assert((await handleWebhook(request(message("/start"),"wrong"))).status===403,"Invalid secret accepted");
  assert(calls.length===0,"Unauthorized request performed network calls");
  const activation={operation:"register_wild_support_webhook",url:"https://untrusted.invalid"};
  const proof="a".repeat(64);
  validProofHash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(proof))),b=>b.toString(16).padStart(2,"0")).join("");
  const proofRequest=(body:unknown,p:string)=>new Request("https://example.invalid",{method:"POST",headers:{"X-Wild-Support-Activation":p},body:JSON.stringify(body)});
  assert((await handleWebhook(proofRequest(message("/start"),proof))).status===403,"Proof accepted for regular update");
  assert(calls.length===0,"Regular update called network");
  assert((await handleWebhook(proofRequest(activation,"b".repeat(64)))).status===403,"Wrong proof accepted");
  assert(!calls.some(c=>c.url.endsWith("/setWebhook")),"Wrong proof registered webhook");
  calls.length=0;
  assert((await handleWebhook(proofRequest(activation,proof))).status===200,"One-time activation failed");
  assert(calls.some(c=>c.url.endsWith("/setWebhook")),"No registration");
  calls.length=0;
  assert((await handleWebhook(proofRequest(activation,proof))).status===403,"Reused proof accepted");
  assert(!calls.some(c=>c.url.endsWith("/setWebhook")),"Reused proof registered webhook");
  calls.length=0;

  const serviceRequest=(body:unknown,key:string)=>new Request("https://example.invalid",{method:"POST",headers:{"Authorization":"Bearer "+key},body:JSON.stringify(body)});
  assert((await handleWebhook(serviceRequest(activation,"fake-anon-key"))).status===403,"Non-service key accepted");
  assert((await handleWebhook(serviceRequest(message("/start"),"fake-service-key"))).status===403,"Service key accepted for regular updates");
  assert(calls.length===0,"Denied service requests made network calls");
  assert((await handleWebhook(serviceRequest(activation,"fake-service-key"))).status===200,"Service activation failed");
  assert(calls.some(c=>c.url.endsWith("/setWebhook")),"Service activation did not register");
  calls.length=0;

  assert((await handleWebhook(request(activation,"wrong"))).status===403,"Unauthorized activation accepted");
  assert(calls.length===0,"Unauthorized activation made network calls");
  assert((await handleWebhook(request(activation))).status===200,"Activation failed");
  assert(calls.some(c=>c.url.endsWith("/getMe")),"Bot identity not checked");
  const registration=calls.find(c=>c.url.endsWith("/setWebhook"));
  assert(registration?.body.url==="https://jhtwsvutqglksgjkloiv.supabase.co/functions/v1/wild-support","Webhook destination not fixed");
  assert(registration?.body.secret_token===env.WILD_SUPPORT_WEBHOOK_SECRET,"Webhook secret not set");
  calls.length=0;

  assert((await handleWebhook(request(message("/start")))).status===200,"Start failed");
  assert(calls.some(c=>c.url.endsWith("/sendMessage")&&c.body.chat_id===101&&c.body.text.includes("Вітаємо")),"Saved language ignored");
  calls.length=0;
  assert((await handleWebhook(request(message("/msg 123 чужий запит")))).status===200,"Ownership rejection failed");
  assert(calls.some(c=>c.url.endsWith("/wild_support_active_ticket")&&c.body.p_chat_id===101),"Owner not checked");
  assert(!calls.some(c=>c.url.endsWith("/sendMessage")&&c.body.chat_id===100),"Unauthorized detail forwarded");
  calls.length=0;
  const callback={callback_query:{id:"cb",data:"close:123",from:{id:101},message:{chat:{id:101,type:"private"}}}};
  assert((await handleWebhook(request(callback))).status===200,"Close denial failed");
  assert(!calls.some(c=>c.url.endsWith("/wild_support_close_ticket")),"Non-admin closure attempted");
  assert(calls.some(c=>c.url.endsWith("/answerCallbackQuery")&&c.body.text==="Access denied"),"Missing denial");
 } finally {globalThis.fetch=original;for(const k of Object.keys(env))Deno.env.delete(k);}
});
