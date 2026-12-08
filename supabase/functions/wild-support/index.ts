import { commands, parseCommand, response, type Lang, type Command } from "./messages.ts";

const secret = Deno.env.get("WILD_SUPPORT_WEBHOOK_SECRET") ?? "";
const admin = Number(Deno.env.get("WILD_SUPPORT_ADMIN_CHAT_ID") ?? "0");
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
 if(!res.ok || data.ok!==true) {
  if(method==="editMessageText" && data.error_code===400 && typeof data.description==="string" && data.description.includes("message is not modified")) return;
  throw new Error("Telegram request failed");
 }
}
// Server-side only: never send the service credential to Telegram or clients.
async function rpc(name:string, args:Record<string,unknown>){
 const url=Deno.env.get("SUPABASE_URL");
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key) throw new Error("Database not configured");
 const res=await fetch(url+"/rest/v1/rpc/"+name,{
  method:"POST",headers:{"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json"},
  body:JSON.stringify(args),signal:AbortSignal.timeout(10000)
 });
 if(!res.ok) throw new Error("Support database request failed");
 return await res.json();
}
export async function handleWebhook(req: Request): Promise<Response> {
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
  // Only the configured administrator may reply to an original bot ticket.
  if(!callback && Number.isSafeInteger(admin) && admin>0 && sender.id===admin && message.reply_to_message){
   const original=message.reply_to_message;
   const botId=Number(token.split(":")[0]);
   const ticket=typeof original.text==="string" && original.from?.id===botId && original.from?.is_bot===true
    ? /^WILD SUPPORT\nRequest #(\d+)\n(?:Account deletion \/ Видалення акаунта|General support \/ Підтримка)\nTelegram chat ID: (\d+)\nLanguage: (uk|en)\nContact via bot; ownership not verified\.(?:\n\n[\s\S]+)?$/.exec(original.text)
    : null;
   const target=Number(ticket?.[2]??0);
   const body=typeof message.text==="string"?message.text.trim():"";
   if(ticket && Number.isSafeInteger(target) && target>0 && target!==admin){
    const active=await rpc("wild_support_active_ticket",{p_ticket_id:Number(ticket[1]),p_chat_id:target});
    if(!active){await telegram("sendMessage",{chat_id:admin,text:"Звернення закрите або не знайдене."});return new Response("OK");}
    if(!body || body.length>3500){
     await telegram("sendMessage",{chat_id:admin,text:"Надішліть текстову відповідь до 3500 символів."});
     return new Response("OK");
    }
    await telegram("sendMessage",{chat_id:target,text:(ticket[3]==="uk"?"WILD SUPPORT — відповідь адміністратора":"WILD SUPPORT — administrator reply")+"\n#"+ticket[1]+"\n\n"+body,link_preview_options:{is_disabled:true}});
    await telegram("sendMessage",{chat_id:admin,text:"Відповідь на звернення #"+ticket[1]+" надіслано."});
    return new Response("OK");
   }
  }
  let lang:Lang=sender?.language_code?.startsWith("en")?"en":"uk";
  const savedLang=await rpc("wild_support_language",{p_chat_id:message.chat.id,p_lang:null});
  if(savedLang==="uk"||savedLang==="en") lang=savedLang;
  let command:Command|null=null;
  if(callback){
   const parts=typeof callback.data==="string"?callback.data.split(":"):[];
   if(parts[0]==="close"){
    if(sender.id!==admin || admin<=0 || parts.length!==2 || !/^\d+$/.test(parts[1])){
     await telegram("answerCallbackQuery",{callback_query_id:callback.id,text:"Access denied"});return new Response("OK");
    }
    const id=Number(parts[1]);
    if(!Number.isSafeInteger(id)||id<=0) return new Response("OK");
    const prior=await rpc("wild_support_active_ticket",{p_ticket_id:id,p_chat_id:null});
    const closed=await rpc("wild_support_close_ticket",{p_ticket_id:id});
    await telegram("answerCallbackQuery",{callback_query_id:callback.id,text:closed?"Звернення закрито":"Вже закрито або не знайдено"});
    if(Number.isSafeInteger(message.message_id)&&message.message_id>0) await telegram("editMessageReplyMarkup",{chat_id:admin,message_id:message.message_id,reply_markup:{inline_keyboard:[]}});
    if(closed){
     await telegram("sendMessage",{chat_id:closed.chat_id,text:(closed.lang==="uk"?"Звернення закрито. №":"Ticket closed. #")+id+(prior?.category==="delete"?(closed.lang==="uk"?"\nЦе не підтверджує видалення акаунта.":"\nThis does not confirm account deletion."):"")});
     if(closed.chat_id!==admin) await telegram("sendMessage",{chat_id:admin,text:"Звернення #"+id+" закрито."});
    }
    return new Response("OK");
   }
   if(parts.length===2 && (parts[0]==="uk"||parts[0]==="en") && commands.includes(parts[1] as Command)){
    lang=parts[0];command=parts[1] as Command;
    if(command==="start") await rpc("wild_support_language",{p_chat_id:message.chat.id,p_lang:lang});
   }
   if(typeof callback.id==="string") await telegram("answerCallbackQuery",{callback_query_id:callback.id});
   if(parts.length===2 && (parts[0]==="uk"||parts[0]==="en") && ["request_delete","request_support"].includes(parts[1])){
    lang=parts[0];
    if(!Number.isSafeInteger(admin)||admin<=0){
     await telegram("sendMessage",{chat_id:message.chat.id,text:lang==="uk"?"Передавання звернень ще не налаштовано. Зверніться до @wild1204.":"Ticket delivery is not configured. Contact @wild1204."});
     return new Response("OK");
    }
    const kind=parts[1]==="request_delete"?"delete":"support";
    const ticket=await rpc("wild_support_open_ticket",{p_chat_id:message.chat.id,p_category:kind,p_lang:lang});
    if(!Number.isSafeInteger(ticket?.id)||ticket.id<=0) throw new Error("Invalid ticket");
    const category=kind==="delete"?"Account deletion / Видалення акаунта":"General support / Підтримка";
    const attempt=crypto.randomUUID();
    const claimed=await rpc("wild_support_claim_notice",{p_ticket_id:ticket.id,p_attempt:attempt});
    if(claimed===true){
     try{
      await telegram("sendMessage",{chat_id:admin,text:"WILD SUPPORT\nRequest #"+ticket.id+"\n"+category+"\nTelegram chat ID: "+message.chat.id+"\nLanguage: "+lang+"\nContact via bot; ownership not verified.",reply_markup:{inline_keyboard:[[{text:"Закрити звернення",callback_data:"close:"+ticket.id}]]}});
     }catch(error){
      await rpc("wild_support_finish_notice",{p_ticket_id:ticket.id,p_attempt:attempt,p_sent:false});
      throw error;
     }
     const saved=await rpc("wild_support_finish_notice",{p_ticket_id:ticket.id,p_attempt:attempt,p_sent:true});
     if(saved!==true) throw new Error("Notification receipt not recorded");
    }
    await telegram("sendMessage",{chat_id:message.chat.id,text:(lang==="uk"?"WILD SUPPORT — звернення":"WILD SUPPORT — ticket")+"\n#"+ticket.id+"\n\n"+(lang==="uk"?"Звернення зареєстровано. Напишіть уточнення у відповідь на це повідомлення — текст буде передано адміністратору. Не надсилайте паролі або коди.":"Ticket registered. Reply to this message to send details to support. Never send passwords or codes."),reply_markup:{force_reply:true,input_field_placeholder:lang==="uk"?"Опишіть проблему":"Describe the issue"}});
    return new Response("OK");
   }
   if(!command) return new Response("OK");
  } else {
   const text=typeof message.text==="string"?message.text.trim():"";
   const original=message.reply_to_message;
   const botId=Number(token.split(":")[0]);
   const replyTicket=original?.from?.id===botId && original.from.is_bot===true && typeof original.text==="string"
    ? /^(?:WILD SUPPORT — звернення|WILD SUPPORT — ticket|WILD SUPPORT — відповідь адміністратора|WILD SUPPORT — administrator reply)\n#(\d+)(?:\n|$)/.exec(original.text) : null;
   const detail=/^\/msg(?:@WildLegendSupportBot)?\s+(\d+)\s+([\s\S]+)$/i.exec(text) ?? (replyTicket && text && !text.startsWith("/") ? ["",replyTicket[1],text] : null);
   if(detail){
    const id=Number(detail[1]), body=detail[2].trim();
    if(!Number.isSafeInteger(id)||id<=0||!body||body.length>3000){
     await telegram("sendMessage",{chat_id:message.chat.id,text:lang==="uk"?"Некоректне повідомлення. Максимум 3000 символів.":"Invalid message. Maximum 3000 characters."});return new Response("OK");
    }
    const active=await rpc("wild_support_active_ticket",{p_ticket_id:id,p_chat_id:message.chat.id});
    if(!active || !Number.isSafeInteger(admin)||admin<=0){
     await telegram("sendMessage",{chat_id:message.chat.id,text:lang==="uk"?"Активне звернення не знайдено або підтримка недоступна.":"Active ticket not found or support unavailable."});return new Response("OK");
    }
    const category=active.category==="delete"?"Account deletion / Видалення акаунта":"General support / Підтримка";
    await telegram("sendMessage",{chat_id:admin,text:"WILD SUPPORT\nRequest #"+id+"\n"+category+"\nTelegram chat ID: "+message.chat.id+"\nLanguage: "+active.lang+"\nContact via bot; ownership not verified.\n\n"+body,link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:[[{text:"Закрити звернення",callback_data:"close:"+id}]]}});
    await telegram("sendMessage",{chat_id:message.chat.id,text:(lang==="uk"?"Уточнення надіслано. №":"Message sent. #")+id});
    return new Response("OK");
   }
   if(/^\/tickets(?:@WildLegendSupportBot)?$/i.test(text)){
    const tickets=await rpc("wild_support_list_tickets",{p_chat_id:message.chat.id});
    const lines=Array.isArray(tickets)?tickets.map(t=>"#"+t.id+" — "+(t.category==="delete"?(lang==="uk"?"Видалення":"Deletion"):(lang==="uk"?"Підтримка":"Support"))):[];
    await telegram("sendMessage",{chat_id:message.chat.id,text:lines.length?lines.join("\n")+"\n\n"+(lang==="uk"?"Для уточнення: /msg НОМЕР текст. Не надсилайте паролі або коди.":"To send details: /msg NUMBER text. Never send passwords or codes."):(lang==="uk"?"Активних звернень немає.":"No active tickets.")});
    return new Response("OK");
   }
   command=typeof message.text==="string"?parseCommand(message.text):null;
   if(!command && text){
    await telegram("sendMessage",{chat_id:message.chat.id,text:lang==="uk"?"Щоб продовжити звернення, натисніть «Відповісти» на повідомленні з його номером або на відповіді адміністратора. Активні звернення: /tickets. Для нового звернення: /support. Не надсилайте паролі чи коди.":"To continue a ticket, reply to its numbered message or to an administrator reply. Active tickets: /tickets. New ticket: /support. Never send passwords or codes."});
    return new Response("OK");
   }
   if(!command) command="start";
  }
  const reply=response(lang,command);
  if(command==="support"||command==="delete"){
   reply.reply_markup.inline_keyboard.unshift([{text:lang==="uk"?"Підтверджую передачу Telegram ID":"Confirm sharing my Telegram ID",callback_data:lang+":"+(command==="delete"?"request_delete":"request_support")}]);
   reply.text=command==="delete"
    ? (lang==="uk"?"Подайте запит кнопкою нижче. Ваш Telegram ID буде передано адміністратору для зв’язку. Адміністратор перевірить власника через прив’язану пошту. Видалення незворотне; бот не видаляє акаунти. Не надсилайте паролі або коди входу.":"Submit a request below to share your Telegram ID with support. Support will verify ownership through your linked email. Deletion is irreversible; the bot does not delete accounts. Never send passwords or login codes.")+"\nhttps://wildhelp.github.io/wild-legend-studios/privacy.html"
    : (lang==="uk"?"Натискаючи кнопку, ви передаєте адміністратору свій Telegram ID для відповіді. Адміністратор отримає також текст, який ви надішлете у відповідь на повідомлення про звернення. Інші повідомлення не пересилаються.":"Press the button to share your Telegram ID with support so we can respond. Support also receives text you send in reply to the ticket message. Other messages are not forwarded.")+"\nhttps://wildhelp.github.io/wild-legend-studios/privacy.html";
  }
  if(callback && Number.isSafeInteger(message.message_id) && message.message_id>0){
   await telegram("editMessageText",{chat_id:message.chat.id,message_id:message.message_id,...reply,link_preview_options:{is_disabled:true}});
  } else {
   await telegram("sendMessage",{chat_id:message.chat.id,...reply,link_preview_options:{is_disabled:true}});
  }
  return new Response("OK");
 } catch {
  // Never log update contents, personal details or credentials.
  return new Response("Temporary error",{status:502});
 }
}
if (import.meta.main) Deno.serve(handleWebhook);
