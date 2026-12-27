const MAX_APK = 80 * 1024 * 1024;
const APK_MIME = "application/vnd.android.package-archive";
const REPO = "maxtradeadv/portal-apk";
const PORTAL = "https://portal.maxsave.workers.dev";
const ID = /^MSAPK-[a-f0-9]{32}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const api = "https://api.github.com/repos/" + REPO;
const noStore = {"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const send = (msg,status=200) => new Response(msg,{status,headers:noStore});
const json = (value,status=200) => new Response(JSON.stringify(value),{status,headers:{...noStore,"Content-Type":"application/json"}});
class Failure extends Error { constructor(message,status=400){super(message);this.status=status;} }
const fail = (msg,status) => {throw new Failure(msg,status);};
const hex = bytes => Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
const digest = async (value,algo="SHA-256") => hex(new Uint8Array(await crypto.subtle.digest(algo,new TextEncoder().encode(value))));
function same(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
const validAsset = n => Number.isSafeInteger(n) && n>0;
const validPrice = n => Number.isSafeInteger(n) && n>=0 && n<=100000000;
const safeName = n => String(n).normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,120);
const orderId = () => "MSAPK-"+crypto.randomUUID().replaceAll("-","");
const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
function sameOrigin(request,u){if(request.headers.get("Origin")!==u.origin)fail("Forbidden",403);}
async function smallBody(request,max=8192){
  const reader=request.body?.getReader();if(!reader)fail("Missing body");
  const decoder=new TextDecoder();let size=0,out="";
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();fail("Request too large",413);}out+=decoder.decode(value,{stream:true});}
  return out+decoder.decode();
}
async function readJSON(request){
  if(!request.headers.get("Content-Type")?.startsWith("application/json"))fail("JSON required",415);
  const raw=await smallBody(request);
  try{const d=JSON.parse(raw);if(!d||typeof d!=="object"||Array.isArray(d))fail("Invalid JSON");return d;}catch{fail("Invalid JSON");}
}
function ghHeaders(env,accept="application/vnd.github+json"){
  if(env.APK_GITHUB_REPO!==REPO||!env.APK_GITHUB_TOKEN)fail("APK storage not configured",503);
  return {"Authorization":"Bearer "+env.APK_GITHUB_TOKEN,"Accept":accept,"User-Agent":"MAXSAVE-Portal","X-GitHub-Api-Version":"2022-11-28"};
}
async function githubJSON(env,url,options={}){
  const response=await fetch(url,{...options,redirect:"error",headers:{...ghHeaders(env),...options.headers}});
  if(!response.ok)fail("APK storage request failed ("+response.status+")",502);
  return response.json();
}
async function privateRepo(env){
  const repo=await githubJSON(env,api);
  if(repo.private!==true||String(repo.full_name).toLowerCase()!==REPO)fail("APK repository must be private",503);
}
async function assetRecord(env,id){return env.DB.prepare("SELECT id,name,size FROM apk_assets WHERE id=?").bind(id).first();}
async function currentApp(env,id){
  if(!validAsset(id))fail("Invalid application");
  const r=await env.DB.prepare("SELECT document FROM portal_content WHERE id=1").first();
  const matches=JSON.parse(r?.document||'{"apps":[]}').apps.filter(a=>a.published===true&&a.type==="apk"&&a.apkId===id);
  if(matches.length!==1||!validPrice(matches[0].price))fail("Application unavailable",404);
  return matches[0];
}
async function verifyAsset(env,asset){
  if(!asset)fail("APK unavailable",404);
  await privateRepo(env);
  const info=await githubJSON(env,api+"/releases/assets/"+asset.id);
  if(info.id!==asset.id||info.state!=="uploaded"||info.size!==asset.size||info.name!==asset.name)fail("APK file unavailable",503);
}
export async function validateApkCatalog(env,apps){
  const seen=new Set();
  for(const app of apps){
    if(app.type===undefined||app.type==="pwa")continue;
    if(app.type!=="apk"||!validPrice(app.price)||typeof app.version!=="string"||app.version.length>60) return "Invalid APK type, price or version";
    if(app.apkId!==undefined&&app.apkId!==null&&app.apkId!==""){
      if(!validAsset(app.apkId)||seen.has(app.apkId))return "Choose a different APK for each application";
      seen.add(app.apkId);
      const asset=await assetRecord(env,app.apkId);if(!asset)return "APK must be uploaded first";
      app.apkName=asset.name;app.apkSize=asset.size;
    }else if(app.published)return "Upload an APK before publishing";
    if(app.published&&!app.version.trim())return "APK version is required";
    if(app.price>0&&app.price<1000)return "Paid APK price must be at least Rp 1,000";
    // A public URL must never bypass the controlled APK download.
    app.url="";
  }
  return null;
}
const BUFFER_APK = 16 * 1024 * 1024;
function isApkHeader(bytes){return bytes.length>=4&&bytes[0]===80&&bytes[1]===75&&bytes[2]===3&&bytes[3]===4;}
async function readApkBytes(request,size){
  const reader=request.body.getReader(),bytes=new Uint8Array(size);let offset=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>size)fail("APK size does not match selected file",400);bytes.set(value,offset);offset+=value.byteLength;}
    if(offset!==size)fail("APK upload is incomplete",400);
    if(!isApkHeader(bytes))fail("Invalid APK archive (ZIP header missing)",400);
    return bytes;
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
async function upload(request,env,u){
  sameOrigin(request,u);
  if(request.headers.get("Content-Type")!==APK_MIME)fail("APK file required",415);
  const name=safeName(request.headers.get("X-APK-Name")||"");
  const size=Number(request.headers.get("X-APK-Size"));
  const cl=request.headers.get("Content-Length");
  if(!name||!name.toLowerCase().endsWith(".apk")||!Number.isSafeInteger(size)||size<4||size>MAX_APK||(cl!==null&&Number(cl)!==size)||!request.body)fail("Choose a valid APK up to 80 MiB",413);
  let stage="read APK",releaseId=null,published=false;
  try{
    // Small files use a bounded binary body. Workers derives an exact Content-Length
    // automatically, without a streaming transform or a FixedLengthStream.
    const buffered=size<=BUFFER_APK?await readApkBytes(request,size):null;
    stage="check GitHub private repository";await privateRepo(env);
    stage="create GitHub draft release";
    const tag="apk-"+crypto.randomUUID();
    const release=await githubJSON(env,api+"/releases",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({tag_name:tag,name:name+" ("+tag.slice(-8)+")",draft:true,prerelease:false})});
    if(!validAsset(release.id))fail("Release creation failed",502);
    releaseId=release.id;
    const expectedPath="/repos/"+REPO+"/releases/"+release.id+"/assets";
    const uploadURL=new URL(typeof release.upload_url==="string"?release.upload_url.split("{")[0]:"https://uploads.github.com"+expectedPath);
    if(uploadURL.origin!=="https://uploads.github.com"||uploadURL.pathname.toLowerCase()!==expectedPath||uploadURL.username||uploadURL.password)fail("Unexpected GitHub upload endpoint",502);
    uploadURL.searchParams.set("name",name);
    stage="send APK binary to GitHub";
    const headers={...ghHeaders(env),"Content-Type":APK_MIME};
    let response;
    if(buffered){
      response=await fetch(uploadURL.href,{method:"POST",redirect:"error",headers,body:buffered});
    }else{
      // Keep the large-file path bounded rather than buffering up to 80 MiB.
      let prefix=[];
      const check=new TransformStream({transform(chunk,controller){
        if(prefix.length<4){for(let i=0;i<chunk.length&&prefix.length<4;i++)prefix.push(chunk[i]);if(prefix.length===4&&!isApkHeader(prefix))throw new Error("Invalid APK archive");}
        controller.enqueue(chunk);
      }});
      const fixed=new FixedLengthStream(size);
      const pump=request.body.pipeThrough(check).pipeTo(fixed.writable);
      pump.catch(()=>{});
      response=await fetch(uploadURL.href,{method:"POST",redirect:"error",headers,body:fixed.readable});
      if(!response.ok)fail("GitHub upload failed (HTTP "+response.status+")",502);
      await pump;
    }
    if(!response.ok)fail("GitHub upload failed (HTTP "+response.status+")",502);
    const a=await response.json();
    if(!validAsset(a.id)||a.name!==name||a.size!==size||a.state!=="uploaded")fail("Incomplete APK upload",502);
    stage="publish GitHub release";
    const result=await githubJSON(env,api+"/releases/"+release.id,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({draft:false})});
    if(result.draft!==false)fail("APK release publication failed",502);
    published=true;
    stage="register APK in portal database";
    await env.DB.prepare("INSERT INTO apk_assets(id,name,size) VALUES(?,?,?)").bind(a.id,a.name,a.size).run();
    return json({id:a.id,name:a.name,size:a.size});
  }catch(e){
    // Safe stage diagnostic for authenticated CMS only; never echo credentials,
    // upstream response bodies, signed URLs, or raw runtime exceptions.
    if(releaseId&&!published&&["send APK binary to GitHub"].includes(stage)){
      try{await fetch(api+"/releases/"+releaseId,{method:"DELETE",redirect:"error",headers:ghHeaders(env)});}catch{}
    }
    console.warn("APK upload failed",stage,e instanceof Failure?e.status:"runtime");
    if(e instanceof Failure)fail("APK upload — "+stage+": "+e.message,e.status);
    fail("APK upload — "+stage+": request failed. Please retry.",502);
  }
}
function paymentConfig(env){
  const mode=typeof env.MIDTRANS_MODE==="string"?env.MIDTRANS_MODE.trim().toLowerCase():"";
  const key=typeof env.MIDTRANS_SERVER_KEY_APK==="string"?env.MIDTRANS_SERVER_KEY_APK.trim():"";
  let problem="";
  if(!key)problem="Missing Cloudflare Secret MIDTRANS_SERVER_KEY_APK";
  else if(!["production","sandbox"].includes(mode))problem="MIDTRANS_MODE must be production or sandbox";
  else if(mode==="production"&&/^SB-Mid-server-/i.test(key))problem="Sandbox Server Key cannot be used in production";
  return {mode,key,problem};
}
function midtrans(env,admin=false){
  const {mode,key,problem}=paymentConfig(env);
  if(problem)fail(admin?problem:"Payments not configured",503);
  const sandbox=mode==="sandbox";
  return {mode,app:sandbox?"https://app.sandbox.midtrans.com":"https://app.midtrans.com",api:sandbox?"https://api.sandbox.midtrans.com":"https://api.midtrans.com",headers:{"Authorization":"Basic "+btoa(key+":"),"Accept":"application/json","Content-Type":"application/json"}};
}
async function checkPaymentConnection(env){
  const m=midtrans(env,true);
  // Read-only lookup for a new, random nonexistent order; never create a transaction.
  let response;
  try{response=await fetch(m.api+"/v2/"+orderId()+"/status",{headers:m.headers,redirect:"error"});}
  catch{fail("Midtrans "+m.mode+" API connection failed",502);}
  if(response.status===401||response.status===403)fail("Midtrans rejected the Server Key (HTTP "+response.status+")",502);
  if(response.status===404)return m.mode;
  if(!response.ok)fail("Midtrans status API returned HTTP "+response.status,502);
  let data;try{data=await response.json();}catch{fail("Invalid Midtrans status response",502);}
  if(String(data.status_code)==="401"||String(data.status_code)==="403")fail("Midtrans rejected the Server Key",502);
  if(String(data.status_code)!=="404")fail("Unexpected Midtrans status check response",502);
  return m.mode;
}
function paidStatus(d,order){
  if(d.order_id!==order.id||!/^\d+(\.\d{1,2})?$/.test(String(d.gross_amount))||Number(d.gross_amount)!==order.amount)return "invalid";
  const s=d.transaction_status;
  if(s==="settlement"&&!["challenge","deny"].includes(d.fraud_status))return "paid";
  if(s==="capture"&&d.fraud_status==="accept")return "paid";
  if(s==="pending"||s==="authorize"||s==="capture")return "pending";
  return ["deny","cancel","expire","refund","partial_refund","chargeback","partial_chargeback","failure"].includes(s)?s:"pending";
}
async function refreshOrder(env,order,notificationTransactionId){
  const m=midtrans(env);
  // Some payment methods require the Midtrans transaction ID instead of order ID.
  // Remember it only after a server response matches our order and exact amount.
  const saved=await env.DB.prepare("SELECT transaction_id FROM apk_order_transactions WHERE order_id=?").bind(order.id).first();
  const validTx=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(x);
  const ids=[...new Set([notificationTransactionId,saved?.transaction_id,order.id].filter(validTx))];
  for(const id of ids){
    const response=await fetch(m.api+"/v2/"+encodeURIComponent(id)+"/status",{headers:m.headers,redirect:"error"});
    if(response.status===404)continue;
    if(!response.ok)fail("Payment status temporarily unavailable",502);
    const d=await response.json();
    if(String(d.status_code)==="404")continue;
    const state=paidStatus(d,order);
    if(state==="invalid")fail("Payment details do not match",409);
    if(validTx(d.transaction_id))await env.DB.prepare("INSERT INTO apk_order_transactions(order_id,transaction_id) VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET transaction_id=excluded.transaction_id").bind(order.id,d.transaction_id).run();
    await env.DB.prepare("UPDATE apk_orders SET status=? WHERE id=?").bind(state,order.id).run();
    return state;
  }
  return "pending"; // Snap checkout may not yet have a payment method.
}
async function snapError(response,env){
  let data;try{data=await response.json();}catch{return "";}
  const messages=Array.isArray(data?.error_messages)?data.error_messages:typeof data?.status_message==="string"?[data.status_message]:[];
  const sensitive=[env.MIDTRANS_SERVER_KEY_APK,env.MIDTRANS_SIGNATURE_SECRET_KEY,env.APK_GITHUB_TOKEN,env.CMS_PASSWORD].filter(x=>typeof x==="string"&&x.length>0).map(x=>x.trim()).filter(Boolean);
  if(typeof env.MIDTRANS_SERVER_KEY_APK==="string"&&env.MIDTRANS_SERVER_KEY_APK.trim())sensitive.push(btoa(env.MIDTRANS_SERVER_KEY_APK.trim()+":"));
  const clean=message=>{
    let value=message.slice(0,1000);
    for(const key of sensitive){value=value.split(key).join("[redacted]");value=value.split(encodeURIComponent(key)).join("[redacted]");}
    return value.replace(/https?:\/\/[^\s,]+/gi,"[url]").replace(/(?:github_pat_|ghp_|SB-Mid-server-|Mid-server-)[A-Za-z0-9_-]+/gi,"[redacted]").replace(/[A-Za-z0-9_-]{28,}/g,"[redacted]").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,220);
  };
  return messages.filter(x=>typeof x==="string").slice(0,3).map(clean).filter(Boolean).join("; ");
}
async function checkout(request,env,u){
  sameOrigin(request,u);
  const d=await readJSON(request),app=await currentApp(env,d.asset);
  if(app.price===0)fail("This APK is free");
  const m=midtrans(env);
  // Enforce a per-IP initiation limit before expensive upstream operations.
  const now=Date.now(),id=orderId(),key=await digest((request.headers.get("CF-Connecting-IP")||"unknown")+":"+env.CMS_PASSWORD);
  const rate=await env.DB.prepare("INSERT INTO apk_checkout_rate(id,rate_key,created) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM apk_checkout_rate WHERE rate_key=? AND created>?)<12").bind(id,key,now,key,now-3600000).run();
  if(!rate.meta.changes)fail("Too many checkout attempts. Try again later.",429);
  await env.DB.prepare("DELETE FROM apk_checkout_rate WHERE created<?").bind(now-86400000).run();
  const asset=await assetRecord(env,d.asset);
  await verifyAsset(env,asset);
  const token=secret();
  await env.DB.prepare("INSERT INTO apk_orders(id,token,asset,amount,created,name,status) VALUES(?,?,?,?,?,?,?)").bind(id,await digest(token),asset.id,app.price,now,app.name,"created").run();
  const returnUrl=PORTAL+"/?purchase="+id;
  const response=await fetch(m.app+"/snap/v1/transactions",{method:"POST",redirect:"error",headers:{...m.headers,"X-Override-Notification":PORTAL+"/api/apk/webhook"},body:JSON.stringify({transaction_details:{order_id:id,gross_amount:app.price},item_details:[{id:String(asset.id),price:app.price,quantity:1,name:app.name.slice(0,50)}],callbacks:{finish:returnUrl,error:returnUrl}})});
  if(!response.ok){const detail=await snapError(response,env);await env.DB.prepare("UPDATE apk_orders SET status=? WHERE id=?").bind("checkout_error",id).run();fail("Could not start Midtrans checkout ("+response.status+")"+(detail?": "+detail:""),502);}
  const result=await response.json();
  let redirect;try{redirect=new URL(result.redirect_url);}catch{fail("Invalid checkout response",502);}
  if(redirect.origin!==m.app)fail("Invalid checkout URL",502);
  return json({id,token,amount:app.price,name:app.name,redirect:redirect.href});
}
async function authorizedOrder(env,d){
  if(!ID.test(d.id||"")||!TOKEN.test(d.token||""))fail("Invalid order access",403);
  const row=await env.DB.prepare("SELECT * FROM apk_orders WHERE id=?").bind(d.id).first();
  if(!row||!same(row.token,await digest(d.token)))fail("Invalid order access",403);
  return row;
}
async function webhook(request,env){
  const d=await readJSON(request);
  if(!ID.test(d.order_id||""))return json({ok:true}); // unrelated Midtrans project
  const row=await env.DB.prepare("SELECT * FROM apk_orders WHERE id=?").bind(d.order_id).first();
  if(!row)return json({ok:true});
  // Midtrans has used separate Signature Secret Keys as well as the server key.
  // Always require a valid signature AND fetch the authoritative status; the notification body grants nothing.
  const keys=[env.MIDTRANS_SIGNATURE_SECRET_KEY,env.MIDTRANS_SERVER_KEY_APK].filter(Boolean);
  const material=String(d.order_id)+String(d.status_code)+String(d.gross_amount);
  let verified=false;
  for(const k of keys)if(same(String(d.signature_key||"").toLowerCase(),await digest(material+k,"SHA-512")))verified=true;
  if(!verified)fail("Invalid notification",403);
  await refreshOrder(env,row,d.transaction_id);
  return json({ok:true});
}
async function downloadAsset(env,asset){
  if(!asset)fail("APK unavailable",404);
  await privateRepo(env);
  let response=await fetch(api+"/releases/assets/"+asset.id,{headers:ghHeaders(env,"application/octet-stream"),redirect:"manual"});
  if([301,302,303,307,308].includes(response.status)){
    const target=new URL(response.headers.get("Location")||"");
    // Never send the GitHub token to the asset host or expose its signed URL to the browser.
    if(target.protocol!=="https:"||!(target.hostname==="github.com"||target.hostname.endsWith(".githubusercontent.com")))fail("Invalid storage redirect",502);
    response=await fetch(target.href,{redirect:"error"});
  }
  if(!response.ok||!response.body||response.headers.get("Content-Type")?.includes("application/json"))fail("APK download unavailable",502);
  return new Response(response.body,{headers:{...noStore,"Content-Type":APK_MIME,"Content-Disposition":'attachment; filename="'+safeName(asset.name)+'"'}});
}
export async function apkRoutes(request,env,u){
  const p=u.pathname,m=request.method;
  if(!p.startsWith("/api/apk/")&&!p.startsWith("/api/admin/apk/"))return null;
  try{
    if(p==="/api/admin/apk/upload"&&m==="POST")return await upload(request,env,u);
    if(p==="/api/admin/apk/health"&&m==="GET"){
      await privateRepo(env);const mode=await checkPaymentConnection(env);
      return json({ok:true,storage:"private",mode,signatureConfigured:!!env.MIDTRANS_SIGNATURE_SECRET_KEY,paymentStatus:"API reachable (read-only check)"});
    }
    if(p==="/api/admin/apk/orders"&&m==="GET"){
      const rows=await env.DB.prepare("SELECT id,name,amount,created,status FROM apk_orders ORDER BY created DESC LIMIT 100").all();return json(rows.results);
    }
    if(p==="/api/apk/checkout"&&m==="POST")return await checkout(request,env,u);
    if(p==="/api/apk/webhook"&&m==="POST")return await webhook(request,env);
    if(p==="/api/apk/status"&&m==="POST"){
      sameOrigin(request,u);const order=await authorizedOrder(env,await readJSON(request));
      return json({id:order.id,name:order.name,amount:order.amount,status:await refreshOrder(env,order)});
    }
    if(p==="/api/apk/download"&&m==="POST"){
      sameOrigin(request,u);
      if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))fail("Form required",415);
      const d=Object.fromEntries(new URLSearchParams(await smallBody(request)));
      const order=await authorizedOrder(env,d);
      if(await refreshOrder(env,order)!=="paid")fail("Payment not confirmed",403);
      return await downloadAsset(env,await assetRecord(env,order.asset));
    }
    if(p==="/api/apk/free"&&m==="GET"){
      const app=await currentApp(env,Number(u.searchParams.get("asset")));
      if(app.price!==0)fail("Payment required",403);
      return await downloadAsset(env,await assetRecord(env,app.apkId));
    }
    return send("Not found",404);
  }catch(e){return send(e instanceof Failure?e.message:"APK service temporarily unavailable",e instanceof Failure?e.status:502);}
}
export {paidStatus};
