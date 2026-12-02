import { createClient } from "npm:@supabase/supabase-js@2.100.0";
import { corsHeaders as supabaseCorsHeaders } from "npm:@supabase/supabase-js@2.100.0/cors";
import { createSupabaseContext } from "npm:@supabase/server@1";
import { formatPostcode, validatePostcode } from "../../../src/lib/ukPostcode.ts";
const origins = new Set(["https://stmmotors.com","https://www.stmmotors.com","https://stmmotors.co.uk","https://www.stmmotors.co.uk","http://localhost:5173","http://127.0.0.1:5173"]);
const base="https://services.postcodeanywhere.co.uk/Capture/Interactive";
const key=Deno.env.get("LOQATE_API_KEY")?.trim()??"";
const supabaseUrl=Deno.env.get("SUPABASE_URL")?.trim()??"";
const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim()??"";
const db=supabaseUrl&&serviceKey?createClient(supabaseUrl,serviceKey,{auth:{autoRefreshToken:false,persistSession:false}}):null;
type Item=Record<string,unknown>;
const isRecord=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==="object"&&!Array.isArray(v);
const str=(v:unknown)=>typeof v==="string"?v.trim():"";
const failure=(error:string)=>({success:false,error});
function cors(origin:string|null){const h=new Headers(supabaseCorsHeaders);h.set("Access-Control-Allow-Methods","POST, OPTIONS");h.set("Vary","Origin");h.delete("Access-Control-Allow-Origin");if(origin&&origins.has(origin))h.set("Access-Control-Allow-Origin",origin);return h;}
function json(req:Request,status:number,body:unknown,extra:HeadersInit={}){const h=cors(req.headers.get("origin"));h.set("Content-Type","application/json");new Headers(extra).forEach((v,k)=>h.set(k,v));return new Response(JSON.stringify(body),{status,headers:h});}
async function limited(req:Request){if(!db)throw new Error("Rate limiter unavailable");const ip=req.headers.get("cf-connecting-ip")??req.headers.get("x-real-ip")??req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()??"unknown";const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(serviceKey+":loqate:"+ip));const hash=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");const {data,error}=await db.rpc("consume_dvsa_lookup_rate_limit",{p_ip_hash:hash,p_limit:40,p_window_seconds:900});if(error)throw new Error("Rate limiter unavailable");return data!==true;}
async function provider(url:URL,retry:boolean):Promise<unknown>{for(let n=0;n<(retry?2:1);n++){const c=new AbortController(),timer=setTimeout(()=>c.abort(),7000);try{const r=await fetch(url,{headers:{Accept:"application/json"},signal:c.signal});if(!r.ok){const e=Object.assign(new Error("provider"),{status:r.status});if(retry&&n===0&&r.status>=500)continue;throw e;}const d:unknown=await r.json();if(!isRecord(d)||!Array.isArray(d.Items)||d.Items.some(x=>isRecord(x)&&x.Error))throw new Error("invalid provider response");return d;}catch(e){const s=e&&typeof e==="object"&&"status"in e?Number((e as {status:unknown}).status):0;if(retry&&n===0&&(!s||s>=500))continue;throw e;}finally{clearTimeout(timer);}}throw new Error("provider retry exhausted");}
async function findAddresses(postcode:string){
  const queue:Array<{id:string;depth:number}>=[];
  const visited=new Set<string>();
  const found=new Map<string,{id:string;text:string;description:string}>();
  const session=crypto.randomUUID();
  let requests=0;
  const find=async(container?:string):Promise<Item[]>=>{
    const u=new URL(base+"/Find/v1.20/json3ex.ws");
    const p:Record<string,string>={
      Key:key,
      Text:postcode,
      Container:container??"",
      Origin:"GBR",
      Countries:"",
      Datasets:"",
      Limit:"100",
      Filter:"",
      Language:"en",
      "$block":"true",
      "$cache":"true",
      SOURCE:"PCA-SCRIPT",
      SESSION:session,
    };
    u.search=new URLSearchParams(p).toString();
    const d=await provider(u,true);
    requests++;
    return(d as{Items:Item[]}).Items;
  };
  const collect=(items:Item[],depth:number)=>{
    for(const x of items){
      const id=str(x.Id);
      if(!id)continue;
      if(str(x.Type).toLowerCase()==="address"){
        if(found.size<100)found.set(id,{id,text:str(x.Text),description:str(x.Description)});
      }else if(depth<4&&!visited.has(id))queue.push({id,depth});
    }
  };
  collect(await find(),0);
  while(queue.length&&requests<12&&found.size<100){
    const n=queue.shift()!;
    if(visited.has(n.id))continue;
    visited.add(n.id);
    collect(await find(n.id),n.depth+1);
  }
  return[...found.values()].filter(x=>x.text||x.description);
}
function mapAddress(x:Item,expected:string){const id=str(x.Id),postcode=formatPostcode(str(x.PostalCode)),line1=str(x.Line1),line2=str(x.Line2),line3=str(x.Line3),city=str(x.City);if(!id||!postcode||postcode.toUpperCase()!==formatPostcode(expected).toUpperCase()||!line1||!city)return null;const label=str(x.Label).split(/\r?\n/).map(s=>s.trim()).filter(Boolean),fallback=[line1,line2,line3,city,postcode,str(x.CountryName)].filter(Boolean);return{id,buildingName:str(x.BuildingName)||null,buildingNumber:str(x.BuildingNumber)||null,street:str(x.Street)||null,locality:str(x.District)||str(x.Neighbourhood)||null,city,county:str(x.ProvinceName)||str(x.AdminAreaName)||null,postcode,country:str(x.CountryName)||null,line1,line2:line2||null,line3:line3||null,formattedAddress:[...new Set(label.length?label:fallback)].join(", ")};}
Deno.serve(async req=>{const origin=req.headers.get("origin");if(req.method==="OPTIONS"){if(!origin||!origins.has(origin))return new Response(null,{status:403,headers:cors(null)});return new Response(null,{status:204,headers:cors(origin)});}if(req.method!=="POST")return json(req,405,failure("Method not allowed."));try{const{error}=await createSupabaseContext(req,{auth:"publishable:second_api"});if(error)return json(req,error.status,failure("Address lookup is unavailable. Please try again."));}catch{return json(req,503,failure("Address lookup is unavailable. Please try again."));}if(!key){console.error("Loqate address lookup secret is not configured.");return json(req,503,failure("Address lookup is unavailable. Please try again."));}let body:unknown;try{body=await req.json();}catch{return json(req,400,failure("Enter a full UK postcode."));}const action=isRecord(body)&&typeof body.action==="string"?body.action:"",postcode=isRecord(body)&&typeof body.postcode==="string"?formatPostcode(body.postcode):"";if(!validatePostcode(postcode))return json(req,400,failure("Enter a full UK postcode."));if(action!=="find"&&action!=="retrieve")return json(req,400,failure("Address lookup is unavailable. Please try again."));if(action==="retrieve"&&(!isRecord(body)||typeof body.id!=="string"||!body.id.trim()||body.id.length>250))return json(req,400,failure("Choose an address for this postcode."));try{if(await limited(req))return json(req,429,failure("Please wait a few minutes before searching again."),{"Retry-After":"900"});if(action==="find")return json(req,200,{success:true,addresses:await findAddresses(postcode)});const u=new URL(base+"/Retrieve/v1.30/json6.ws");u.search=new URLSearchParams({Key:key,Id:(body as Record<string,string>).id.trim()}).toString();const d=await provider(u,false)as{Items:Item[]},address=d.Items.map(x=>mapAddress(x,postcode)).find(Boolean);if(!address)return json(req,400,failure("Choose an address that matches this postcode."));return json(req,200,{success:true,address});}catch(e){const status=e&&typeof e==="object"&&"status"in e?Number((e as{status:unknown}).status):0;if(status===429)return json(req,503,failure("Address lookup is temporarily busy. Please try again."),{"Retry-After":"60"});console.error("Loqate address lookup failed.",{action,reason:e instanceof DOMException&&e.name==="AbortError"?"network_timeout":status?"provider_response":"provider_request",status:status||undefined});return json(req,503,failure("We couldn't load addresses right now. Please try again."));}});
