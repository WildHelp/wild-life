import { commands, parseCommand, response, type Lang, type Command } from "./messages.ts";

const secret = Deno.env.get("WILD_SUPPORT_WEBHOOK_SECRET") ?? "";
const token = Deno.env.get("WILD_SUPPORT_BOT_TOKEN") ?? "";
function equal(a: string,b: string) {
 const x=new TextEncoder().encode(a), y=new TextEncoder().encode(b);
 let diff=x.length^y.length;
 for(let i=0;i<Math.max(x.length,y.length);i++) diff|=(x[i]??0)^(y[i]??0);
 return diff===0;
}
async function telegram(method: string, body: unknown) {
 const res=await fetch("https://api.telegram.org/bot"+token+"/"+method,{
 method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)
 });
 const data=await res.json();
 if(!res.ok || data.ok!==true) throw new Error("Telegram request failed");
}
Deno.serve(async req=>{
 if(req.method!=="POST") return new Response("Method not allowed",{status:405});
 if(!secret || !token) return new Response("Not configured",{status:503});
 if(!equal(req.headers.get("X-Telegram-Bot-Api-Secret-Token")??"",secret)) return new Response("Forbidden",{status:403});
 try {
  const raw=await req.text();
  if(raw.length>65536) return new Response("Too large",{status:413});
  const update=JSON.parse(raw);
  const callback=update?.callback_query;
  const message=callback?.message ?? update?.message;
  if(message?.chat?.type!=="private" || !Number.isSafeInteger(message.chat.id) || message.chat.id<=0) return new Response("OK");
  const sender=callback?.from ?? message.from;
  if(sender?.id!==message.chat.id || sender?.is_bot) return new Response("OK");
  let lang:Lang=sender?.language_code?.startsWith("en")?"en":"uk";
  let command:Command|null=null;
  if(callback){
   const parts=typeof callback.data==="string"?callback.data.split(":"):[];
   if(parts.length===2 && (parts[0]==="uk"||parts[0]==="en") && commands.includes(parts[1] as Command)){
    lang=parts[0];command=parts[1] as Command;
   }
   if(typeof callback.id==="string") await telegram("answerCallbackQuery",{callback_query_id:callback.id});
   if(!command) return new Response("OK");
  } else {
   command=typeof message.text==="string"?parseCommand(message.text):null;
   if(!command) command="start";
  }
  await telegram("sendMessage",{chat_id:message.chat.id,...response(lang,command),link_preview_options:{is_disabled:true}});
  return new Response("OK");
 } catch {
  // Never log update contents, personal details or credentials.
  return new Response("Temporary error",{status:502});
 }
});
