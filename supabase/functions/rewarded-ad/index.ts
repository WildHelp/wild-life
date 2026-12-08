import {createClient} from "npm:@supabase/supabase-js@2";
import {internalTesterAllowed} from "../_shared/monetization-test-gate.mjs";
import {makeGoogleKeyLoader,verifyAdCallback} from "../_shared/admob-ssv.mjs";
const loadKey=makeGoogleKeyLoader();
const reply=(body:unknown,status=200)=>Response.json(body,{status});
function db(){return createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});}
export async function handleAdReward(req:Request){
  if(Deno.env.get("WILD_REWARDED_ADS_READY")!=="true")return reply({error:"Ads unavailable"},503);
  try{
    if(req.method==="GET"){
      const unit=Deno.env.get("WILD_ADMOB_SSV_UNIT");
      if(!unit)return reply({error:"Ads unavailable"},503);
      let event;
      try{event=await verifyAdCallback(req.url,loadKey,unit);}catch{return reply({error:"Callback verification failed"},400);}
      const {data,error}=await db().rpc("wild_ad_complete",{p_attempt_id:event.attempt,p_transaction_id:event.transaction,p_event_at:event.eventAt});
      if(error||!data)return reply({error:"Reward not recorded"},503);
      return reply({status:data.status});
    }
    if(req.method!=="POST")return reply({error:"Method not allowed"},405);
    const auth=req.headers.get("Authorization");
    if(!auth?.startsWith("Bearer "))return reply({error:"Unauthorized"},401);
    const client=db();
    const {data:{user},error:authError}=await client.auth.getUser(auth.slice(7));
    if(authError||!user)return reply({error:"Unauthorized"},401);
    if(!internalTesterAllowed(Deno.env.get("WILD_MONETIZATION_MODE"),Deno.env.get("WILD_MONETIZATION_TEST_USER_IDS"),user.id))return reply({error:"Internal test account required"},403);
    let body;
    try{body=await req.json();}catch{return reply({error:"Invalid request"},400);}
    if(!body||typeof body!=="object"||Array.isArray(body))return reply({error:"Invalid request"},400);
    if(body.action==="state"){
      const {data,error}=await client.rpc("wild_ad_state",{p_user_id:user.id});
      return error?reply({error:"State unavailable"},503):reply(data);
    }
    if(body.action==="issue"){
      const item=body.item??"";
      if(!["coins","golden","temporary"].includes(body.placement)||typeof item!=="string"||
        (body.placement==="temporary"?!["shoes","textbook","calculator","notebook","headphones","watch"].includes(item):item!==""))
        return reply({error:"Invalid placement"},400);
      const {data,error}=await client.rpc("wild_ad_issue",{p_user_id:user.id,p_placement:body.placement,p_item:item});
      return error?reply({error:"Attempt unavailable"},503):reply(data);
    }
    if(body.action==="deliver"){
      if(typeof body.attempt_id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.attempt_id)||
        !Number.isSafeInteger(body.revision)||body.revision<1||!body.payload||typeof body.payload!=="object"||Array.isArray(body.payload)||
        new TextEncoder().encode(JSON.stringify(body.payload)).length>262144)return reply({error:"Invalid delivery"},400);
      const {data,error}=await client.rpc("wild_ad_deliver",{p_user_id:user.id,p_attempt_id:body.attempt_id,p_revision:body.revision,p_payload:body.payload});
      return error?reply({error:"Reward delivery uncertain; retry the same request"},503):reply({result:data});
    }
    return reply({error:"Invalid action"},400);
  }catch{return reply({error:"Reward service unavailable"},503);}
}
if(import.meta.main)Deno.serve(handleAdReward);
