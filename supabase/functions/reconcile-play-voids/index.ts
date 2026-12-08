import { createClient } from "npm:@supabase/supabase-js@2";
import { googleAccessToken } from "../_shared/google-play-auth.ts";
import { reconcileVoids } from "../_shared/voided-purchases.mjs";

const PACKAGE_NAME="com.wildhelp.wildlife";
const reply=(body:unknown,status=200)=>Response.json(body,{status});
async function authorized(req:Request){
  const secret=Deno.env.get("WILD_VOID_RECONCILE_SECRET");
  const supplied=req.headers.get("Authorization");
  if(!secret||secret.length<32||!supplied?.startsWith("Bearer "))return false;
  const encoder=new TextEncoder();
  const [a,b]=await Promise.all([secret,supplied.slice(7)].map(s=>crypto.subtle.digest("SHA-256",encoder.encode(s))));
  const x=new Uint8Array(a),y=new Uint8Array(b);
  let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];
  return diff===0;
}
export async function handleReconciliation(req:Request){
  if(req.method!=="POST")return reply({error:"Method not allowed"},405);
  if(!await authorized(req))return reply({error:"Unauthorized"},401);
  if(Deno.env.get("WILD_PAID_WALLET_READY")!=="true"||Deno.env.get("WILD_VOID_RECONCILE_ENABLED")!=="true")return reply({error:"Reconciliation disabled"},503);
  try{
    const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
    const startedAt=new Date().toISOString();
    const accessToken=await googleAccessToken();
    const scan=await reconcileVoids({
      fetchPage:async(token?:string)=>{
        // Default rolling 30-day window from Google; type 0 = one-time products.
        const url=new URL("https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"+PACKAGE_NAME+"/purchases/voidedpurchases");
        url.searchParams.set("type","0");url.searchParams.set("maxResults","1000");
        if(token)url.searchParams.set("token",token);
        const res=await fetch(url,{headers:{Authorization:"Bearer "+accessToken},signal:AbortSignal.timeout(15000)});
        if(!res.ok)throw new Error("Publisher scan failed");
        return await res.json();
      },
      recordVoid:async(v:{token:string,voidedAt:string})=>{
        const {data,error}=await db.rpc("wild_void_paid_purchase",{p_purchase_token:v.token,p_voided_at:v.voidedAt});
        if(error)throw new Error("Void persistence failed");
        return data;
      }
    });
    const {error}=await db.rpc('wild_mark_void_scan_complete',{p_started_at:startedAt});
    if(error)throw new Error('Reconciliation heartbeat failed');
    return reply({success:true,...scan});
  }catch{return reply({error:"Incomplete reconciliation; retry"},503);}
}
if(import.meta.main)Deno.serve(handleReconciliation);
