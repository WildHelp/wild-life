Deno.test("webhook security and menu routing", async () => {
 const env:Record<string,string>={WILD_SUPPORT_WEBHOOK_SECRET:"test-secret-0123456789-abcdefghijklmnop",WILD_SUPPORT_BOT_TOKEN:"999:fake",WILD_SUPPORT_ADMIN_CHAT_ID:"100",SUPABASE_URL:"https://example.invalid",SUPABASE_SERVICE_ROLE_KEY:"fake-service-key"};
 for(const [k,v] of Object.entries(env)) Deno.env.set(k,v);
 const calls:{url:string,body:any}[]=[];
 const original=globalThis.fetch;

 globalThis.fetch=async (input,init)=>{
  const url=String(input),body=JSON.parse(String(init?.body??"{}"));
  calls.push({url,body});
  let result:unknown={ok:true};
  if(url.endsWith("/getMe")) result={ok:true,result:{username:"WildLegendSupportBot"}};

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
  const activation={operation:"register_wild_support_webhook"};
  assert((await handleWebhook(request(activation,"wrong"))).status===403,"Unauthorized activation accepted");
  assert(calls.length===0,"Unauthorized activation made network calls");
  const oldService=new Request("https://example.invalid",{method:"POST",headers:{"Authorization":"Bearer fake-service-key"},body:JSON.stringify(activation)});
  assert((await handleWebhook(oldService)).status===403,"Retired service route accepted");
  assert((await handleWebhook(request(activation))).status===200,"Unexpected retired operation response");
  assert(calls.length===0,"Retired activation made network calls");
  assert((await handleWebhook(request(message("/start")))).status===200,"Start failed");
  assert(calls.some(c=>c.url.endsWith("/sendMessage")&&c.body.chat_id===101&&c.body.text.includes("Вітаємо")),"Saved language ignored");
  calls.length=0;
  const menu={callback_query:{id:"menu",data:"uk:help",from:{id:101},message:{message_id:42,chat:{id:101,type:"private"}}}};
  assert((await handleWebhook(request(menu))).status===200,"Menu update failed");
  assert(calls.some(c=>c.url.endsWith("/editMessageText")&&c.body.message_id===42&&c.body.chat_id===101),"Existing menu not edited");
  assert(!calls.some(c=>c.url.endsWith("/sendMessage")),"Menu created duplicate message");

  calls.length=0;
  assert((await handleWebhook(request(message("/msg 123 чужий запит")))).status===200,"Ownership rejection failed");
  assert(calls.some(c=>c.url.endsWith("/wild_support_active_ticket")&&c.body.p_chat_id===101),"Owner not checked");
  assert(!calls.some(c=>c.url.endsWith("/sendMessage")&&c.body.chat_id===100),"Unauthorized detail forwarded");
  calls.length=0;
  const replyMessage={message:{...message("Тестове уточнення").message,reply_to_message:{from:{id:999,is_bot:true},text:"WILD SUPPORT — звернення\n#123\n\nReply to this message"}}};
  assert((await handleWebhook(request(replyMessage))).status===200,"Reply handling failed");
  assert(calls.some(c=>c.url.endsWith("/wild_support_active_ticket")&&c.body.p_chat_id===101&&c.body.p_ticket_id===123),"Reply owner not checked");
  assert(!calls.some(c=>c.url.endsWith("/sendMessage")&&c.body.chat_id===100),"Unowned reply forwarded");
  calls.length=0;
  replyMessage.message.reply_to_message.from.id=998;
  assert((await handleWebhook(request(replyMessage))).status===200,"Foreign reply handling failed");
  assert(!calls.some(c=>c.url.endsWith("/wild_support_active_ticket")),"Foreign reply treated as ticket");
  assert(!calls.some(c=>c.url.endsWith("/sendMessage")&&c.body.chat_id===100),"Foreign reply forwarded");
  calls.length=0;
  const callback={callback_query:{id:"cb",data:"close:123",from:{id:101},message:{chat:{id:101,type:"private"}}}};
  assert((await handleWebhook(request(callback))).status===200,"Close denial failed");
  assert(!calls.some(c=>c.url.endsWith("/wild_support_close_ticket")),"Non-admin closure attempted");
  assert(calls.some(c=>c.url.endsWith("/answerCallbackQuery")&&c.body.text==="Access denied"),"Missing denial");
 } finally {globalThis.fetch=original;for(const k of Object.keys(env))Deno.env.delete(k);}
});
