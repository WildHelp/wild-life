import { createClient } from "npm:@supabase/supabase-js@2";
import { resolveServerCase } from "../_shared/paid-case-candidate.mjs";

const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const reply = (body: unknown, status=200) => Response.json(body,{status});
Deno.serve(async (req) => {
  if(req.method !== "POST") return reply({error:"Method not allowed"},405);
  if(Deno.env.get("WILD_PAID_WALLET_READY") !== "true") return reply({error:"Paid wallet unavailable"},503);
  try {
    const auth = req.headers.get("Authorization");
    if(!auth?.startsWith("Bearer ")) return reply({error:"Unauthorized"},401);
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error:authError}=await db.auth.getUser(auth.slice(7));
    if(authError || !user) return reply({error:"Unauthorized"},401);
    let body;
    try { body=await req.json(); } catch { return reply({error:"Invalid request"},400); }
    if(!body || typeof body !== "object" || Array.isArray(body)) return reply({error:"Invalid request"},400);
    if(body.action === "state") {
      const [wallet,batches,openings,claims]=await Promise.all([
        db.from("wild_paid_wallets").select("available,debt").eq("user_id",user.id).maybeSingle(),
        db.from("wild_paid_case_batches").select("operation_id,kind,quantity,remaining").eq("user_id",user.id).order("operation_id").limit(1000),
        db.from("wild_paid_case_openings").select("opening_id,batch_id,outcome").eq("user_id",user.id).order("opening_id").limit(1000),
        db.from("wild_paid_case_claims").select("opening_id,effect").eq("user_id",user.id).order("opening_id").limit(1000),
      ]);
      if(wallet.error || batches.error || openings.error || claims.error) return reply({error:"State unavailable"},503);
      return reply({wallet:wallet.data??{available:0,debt:0},batches:batches.data,openings:openings.data,claims:claims.data,limit:1000});
    }
    // Only explicit database domain rejections are terminal. Return a structured
    // result over HTTP 200, never infer terminal status from a transport failure.
    const rejected = (error: {code?:string,message?:string}, messages:string[]) =>
      error.code==="P0001" && messages.includes(error.message??"")
        ? reply({rejected:true,reason:error.message})
        : reply({error:"Operation status uncertain; retry the same ID"},503);
    if(body.action === "buy") {
      if(!uuid(body.operation_id) || !["premium","equipment"].includes(body.kind) || ![1,5,10].includes(body.quantity)) return reply({error:"Invalid case selection"},400);
      const {data,error}=await db.rpc("wild_buy_paid_case_batch",{p_user_id:user.id,p_operation_id:body.operation_id,p_kind:body.kind,p_quantity:body.quantity});
      return error?rejected(error,["Insufficient paid balance","Invalid case selection","Operation conflict"]):reply({result:data});
    }
    if(body.action === "open") {
      if(!uuid(body.operation_id)||!uuid(body.batch_id)) return reply({error:"Invalid opening"},400);
      const {data:batch,error:readError}=await db.from("wild_paid_case_batches").select("kind").eq("user_id",user.id).eq("operation_id",body.batch_id).maybeSingle();
      if(readError) return reply({error:"Case unavailable"},503);
      if(!batch) return reply({rejected:true,reason:"Case unavailable"});
      const outcome={kind:batch.kind,reward:resolveServerCase(batch.kind)};
      const {data,error}=await db.rpc("wild_open_paid_case",{p_user_id:user.id,p_opening_id:body.operation_id,p_batch_id:body.batch_id,p_outcome:outcome});
      return error?rejected(error,["Case unavailable","Opening conflict"]):reply({result:data});
    }
    if(body.action === "claim") {
      if(!uuid(body.opening_id)) return reply({error:"Invalid claim"},400);
      const {data,error}=await db.rpc("wild_claim_paid_case",{p_user_id:user.id,p_opening_id:body.opening_id});
      return error?rejected(error,["Opening unavailable"]):reply({result:data});
    }
    return reply({error:"Unknown action"},400);
  } catch { return reply({error:"Service unavailable"},503); }
});
