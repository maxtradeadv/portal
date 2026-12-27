import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {apkRoutes,validateApkCatalog,paidStatus} from "../src/apk.js";
import worker from "../src/worker.js";

const origin="https://portal.maxsave.workers.dev";
const gh="https://api.github.com/repos/maxtradeadv/portal-apk";
const db=new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
const DB={prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){return db.prepare(sql).get(...args)||null;},async all(){return {results:db.prepare(sql).all(...args)};},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};
const env={DB,CMS_PASSWORD:"test-pass",APK_GITHUB_REPO:"maxtradeadv/portal-apk",APK_GITHUB_TOKEN:"test-gh",MIDTRANS_MODE:"production",MIDTRANS_SERVER_KEY_APK:"test-mid",MIDTRANS_SIGNATURE_SECRET_KEY:"test-signature"};
const apkBytes=new Uint8Array([80,75,3,4,1,2,3,4]);
db.prepare("INSERT INTO apk_assets VALUES(?,?,?)").run(22,"paid.apk",apkBytes.length);
db.prepare("INSERT INTO apk_assets VALUES(?,?,?)").run(23,"free.apk",apkBytes.length);
const apps=[{type:"apk",name:"Paid test",category:"Work",published:true,apkId:22,price:10000,version:"1.0"},{type:"apk",name:"Free test",category:"Work",published:true,apkId:23,price:0,version:"1.0"},{name:"Existing PWA",published:true,category:"Work",url:"https://example.com"}];
db.prepare("UPDATE portal_content SET document=? WHERE id=1").run(JSON.stringify({apps,categories:[{name:"Work"}],banners:[],help:{}}));
const response=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{"Content-Type":"application/json"}});
globalThis.FixedLengthStream=class { constructor(size){let count=0;const stream=new TransformStream({transform(chunk,c){count+=chunk.byteLength;if(count>size)throw Error("too long");c.enqueue(chunk);},flush(){if(count!==size)throw Error("too short");}});this.writable=stream.writable;this.readable=stream.readable;} };
const midState=new Map();let checkoutBody,assetRedirectHeaders,redirectCount=0,notificationHeader="",uploadBytes=apkBytes,uploadName="upload.apk",uploadId=24,uploadFailure=false,createdDrafts=0,snapFailure=null;
globalThis.fetch=async (input,opt={})=>{
 const url=String(input);const h=new Headers(opt.headers);
 if(url===gh){assert.equal(h.get("Authorization"),"Bearer test-gh");return response({private:true,full_name:"maxtradeadv/portal-apk"});}
 if(url===gh+"/releases"&&opt.method==="POST"){assert.equal(JSON.parse(opt.body).draft,true);createdDrafts++;return response({id:555,upload_url:"https://uploads.github.com/repos/maxtradeadv/portal-apk/releases/555/assets{?name,label}"});}
 if(url===gh+"/releases/555"&&opt.method==="DELETE")return new Response(null,{status:204});
 if(url===gh+"/releases/555"&&opt.method==="PATCH"){assert.equal(JSON.parse(opt.body).draft,false);return response({id:555,draft:false});}
 if(url.startsWith("https://uploads.github.com/repos/maxtradeadv/portal-apk/releases/555/assets?")){
   assert.equal(h.get("Authorization"),"Bearer test-gh");if(uploadFailure)throw Error("Mock upstream exception");
   if(uploadBytes.length<=16*1024*1024)assert.ok(opt.body instanceof Uint8Array);
   const binary=new Uint8Array(await new Response(opt.body).arrayBuffer());assert.deepEqual(binary,uploadBytes);
   return response({id:uploadId,name:uploadName,size:binary.length,state:"uploaded"},201);
 }
 if(url.startsWith(gh+"/releases/assets/")){
   const id=Number(url.split("/").at(-1));assert.ok([22,23].includes(id));
   if(h.get("Accept")==="application/octet-stream")return new Response(null,{status:302,headers:{Location:"https://release-assets.githubusercontent.com/mock"}});
   return response({id,name:id===22?"paid.apk":"free.apk",size:apkBytes.length,state:"uploaded"});
 }
 if(url==="https://release-assets.githubusercontent.com/mock"){assetRedirectHeaders=h;redirectCount++;return new Response(apkBytes,{headers:{"Content-Type":"application/octet-stream"}});}
 if(url==="https://app.midtrans.com/snap/v1/transactions"){
   assert.equal(h.get("Authorization"),"Basic "+btoa("test-mid:"));if(snapFailure)return response(snapFailure,400);notificationHeader=h.get("X-Override-Notification");checkoutBody=JSON.parse(opt.body);const id=checkoutBody.transaction_details.order_id;midState.set(id,"pending");return response({redirect_url:"https://app.midtrans.com/snap/v4/redirection/mock"});
 }
 if(url.startsWith("https://api.midtrans.com/v2/")){
   const id=url.split("/").at(-2);let state=midState.get(id);
   if(!state)return response({status_code:"404"},404);
   if(state==="mismatch")return response({order_id:id,gross_amount:"1.00",transaction_status:"settlement"});
   return response({order_id:id,gross_amount:"10000.00",transaction_status:state,fraud_status:"accept"});
 }
 throw new Error("Unexpected external fetch "+url);
};
function req(path,method="GET",body,extra={}){
 const headers={...extra};if(body!==undefined&&!headers["Content-Type"])headers["Content-Type"]="application/json";
 if(method==="POST"&&!headers.Origin)headers.Origin=origin;
 return new Request(origin+path,{method,headers,...(body!==undefined?{body:typeof body==="string"?body:JSON.stringify(body)}:{})});
}
async function call(path,method,body,headers){
 const r=req(path,method,body,headers);return apkRoutes(r,env,new URL(r.url));
}
const checkout=()=>call("/api/apk/checkout","POST",{asset:22,price:1});
const dl=(id,token)=>call("/api/apk/download","POST",new URLSearchParams({id,token}).toString(),{"Content-Type":"application/x-www-form-urlencoded"});
test("catalog validates upload, price and duplicate asset, preserves PWA",async()=>{
 assert.equal(await validateApkCatalog(env,structuredClone(apps)),null);
 assert.match(await validateApkCatalog(env,[{...apps[0],price:-1}]),/Invalid/);
 assert.match(await validateApkCatalog(env,[{...apps[0],price:1}]),/at least/);
 assert.match(await validateApkCatalog(env,[{...apps[0],apkId:99}]),/uploaded/);
 assert.match(await validateApkCatalog(env,[apps[0],{...apps[0],price:0}]),/different/);
});
test("CMS API protected by existing authentication",async()=>{
 const r=await worker.fetch(req("/api/admin/apk/orders"),env,{});
 assert.equal(r.status,401);
 const ok=await worker.fetch(req("/api/admin/apk/orders","GET",undefined,{Authorization:"Basic "+btoa("admin:test-pass")}),env,{});
 assert.equal(ok.status,200);
});
test("checkout uses authoritative amount, requires same origin, stores hashed token",async()=>{
 assert.equal((await call("/api/apk/checkout","POST",{asset:22},{Origin:"https://example.com"})).status,403);
 const r=await checkout();assert.equal(r.status,200);
 const o=await r.json();assert.equal(checkoutBody.transaction_details.gross_amount,10000);assert.equal(notificationHeader,origin+"/api/apk/webhook");
 assert.match(checkoutBody.callbacks.finish,/purchase=MSAPK-/);assert.equal(checkoutBody.gopay,undefined);assert.equal(checkoutBody.shopeepay,undefined);
 const record=db.prepare("SELECT * FROM apk_orders WHERE id=?").get(o.id);assert.notEqual(record.token,o.token);assert.equal(record.amount,10000);
 assert.equal((await dl(o.id,"f".repeat(64))).status,403);
 assert.equal((await dl(o.id,o.token)).status,403);
 assert.equal((await call("/api/apk/status","POST",{id:o.id,token:o.token})).status,200);
 midState.set(o.id,"mismatch");assert.equal((await dl(o.id,o.token)).status,409);
 midState.set(o.id,"settlement");const file=await dl(o.id,o.token);assert.equal(file.status,200);assert.match(file.headers.get("Cache-Control"),/no-store/);assert.match(file.headers.get("Content-Disposition"),/paid.apk/);assert.deepEqual(new Uint8Array(await file.arrayBuffer()),apkBytes);assert.equal(assetRedirectHeaders.get("Authorization"),null);
 // Re-download works even after CMS unpublishes/replaces an app.
 db.prepare("UPDATE portal_content SET document=? WHERE id=1").run(JSON.stringify({apps:[apps[1]],categories:[],banners:[],help:{}}));
 assert.equal((await dl(o.id,o.token)).status,200);
 midState.set(o.id,"refund");assert.equal((await dl(o.id,o.token)).status,403);
 db.prepare("UPDATE portal_content SET document=? WHERE id=1").run(JSON.stringify({apps,categories:[],banners:[],help:{}}));
});
test("free download cannot unlock paid asset",async()=>{
 assert.equal((await call("/api/apk/free?asset=22")).status,403);
 const r=await call("/api/apk/free?asset=23");assert.equal(r.status,200);
 assert.deepEqual(new Uint8Array(await r.arrayBuffer()),apkBytes);
});
test("webhook ignores unrelated project, rejects forgery, confirms signed notification",async()=>{
 const o=await (await checkout()).json();
 assert.equal((await call("/api/apk/webhook","POST",{order_id:"OTHER-PROJECT"})).status,200);
 assert.equal((await call("/api/apk/webhook","POST",{order_id:o.id,signature_key:"bad"})).status,403);
 const d={order_id:o.id,status_code:"200",gross_amount:"10000.00",transaction_status:"settlement"};
 const bits=new Uint8Array(await crypto.subtle.digest("SHA-512",new TextEncoder().encode(d.order_id+d.status_code+d.gross_amount+"test-signature")));d.signature_key=Buffer.from(bits).toString("hex");
 // A valid signature on a misleading body still cannot mark a pending payment paid.
 assert.equal((await call("/api/apk/webhook","POST",d)).status,200);
 assert.equal(db.prepare("SELECT status FROM apk_orders WHERE id=?").get(o.id).status,"pending");
 midState.set(o.id,"settlement");
 assert.equal((await call("/api/apk/webhook","POST",d)).status,200);
 assert.equal(db.prepare("SELECT status FROM apk_orders WHERE id=?").get(o.id).status,"paid");
});
test("capture requires accepted fraud status",()=>{
 const o={id:"a",amount:1000},d={order_id:"a",gross_amount:"1000.00",transaction_status:"capture"};
 assert.equal(paidStatus({...d,fraud_status:"accept"},o),"paid");assert.equal(paidStatus({...d,fraud_status:"challenge"},o),"pending");
 assert.notEqual(paidStatus({...d,order_id:"b",fraud_status:"accept"},o),"paid");
});

test("private CMS upload streams the APK and registers returned asset",async()=>{
 const r=await worker.fetch(new Request(origin+"/api/admin/apk/upload",{method:"POST",headers:{Authorization:"Basic "+btoa("admin:test-pass"),Origin:origin,"Content-Type":"application/vnd.android.package-archive","X-APK-Name":"upload.apk","X-APK-Size":String(apkBytes.length)},body:apkBytes}),env,{});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{id:24,name:"upload.apk",size:apkBytes.length});assert.equal(db.prepare("SELECT name FROM apk_assets WHERE id=24").get().name,"upload.apk");
});

function uploadRequest(bytes,name,size=bytes.length){return worker.fetch(new Request(origin+"/api/admin/apk/upload",{method:"POST",headers:{Authorization:"Basic "+btoa("admin:test-pass"),Origin:origin,"Content-Type":"application/vnd.android.package-archive","X-APK-Name":name,"X-APK-Size":String(size)},body:bytes}),env,{});}
test("800 KiB APK uses direct binary upload, with no streaming constructor",async()=>{
 uploadBytes=new Uint8Array(800*1024);uploadBytes.set(apkBytes);uploadName="small.apk";uploadId=25;
 const original=globalThis.FixedLengthStream;globalThis.FixedLengthStream=class {constructor(){throw Error("must not stream small APK");}};
 try{const r=await uploadRequest(uploadBytes,uploadName);assert.equal(r.status,200);assert.deepEqual(await r.json(),{id:25,name:"small.apk",size:800*1024});}finally{globalThis.FixedLengthStream=original;}
});
test("invalid APK or incorrect length fails before creating a release",async()=>{
 const n=createdDrafts;let r=await uploadRequest(new Uint8Array(8),"invalid.apk");assert.equal(r.status,400);assert.match(await r.text(),/ZIP header/);
 r=await uploadRequest(apkBytes,"wrong-size.apk",9);assert.equal(r.status,400);assert.match(await r.text(),/incomplete/);
 assert.equal(createdDrafts,n);
});
test("upstream exception returns the failing upload stage, not secrets",async()=>{
 uploadFailure=true;
 try{const r=await uploadRequest(apkBytes,"failure.apk");assert.equal(r.status,502);const text=await r.text();assert.match(text,/send APK binary to GitHub/);assert.doesNotMatch(text,/test-gh|Mock upstream exception/);}finally{uploadFailure=false;}
});
test("large APK still uses the bounded streaming path",async()=>{
 uploadBytes=new Uint8Array(17*1024*1024);uploadBytes.set(apkBytes);uploadName="large.apk";uploadId=26;
 const r=await uploadRequest(uploadBytes,uploadName);assert.equal(r.status,200);assert.deepEqual(await r.json(),{id:26,name:"large.apk",size:uploadBytes.length});
});

test("CMS payment health checks production API without creating a transaction",async()=>{
 const r=await worker.fetch(req("/api/admin/apk/health","GET",undefined,{Authorization:"Basic "+btoa("admin:test-pass")}),{...env,MIDTRANS_MODE:" Production "},{});
 assert.equal(r.status,200);const result=await r.json();assert.equal(result.mode,"production");assert.match(result.paymentStatus,/read-only/);
 const missing=await worker.fetch(req("/api/admin/apk/health","GET",undefined,{Authorization:"Basic "+btoa("admin:test-pass")}),{...env,MIDTRANS_SERVER_KEY_APK:""},{});
 assert.equal(missing.status,503);assert.match(await missing.text(),/MIDTRANS_SERVER_KEY_APK/);
 const sandbox=await worker.fetch(req("/api/admin/apk/health","GET",undefined,{Authorization:"Basic "+btoa("admin:test-pass")}),{...env,MIDTRANS_SERVER_KEY_APK:"SB-Mid-server-example"},{});
 assert.equal(sandbox.status,503);assert.match(await sandbox.text(),/Sandbox Server Key/);
});

test("Midtrans validation error is displayed without secret values",async()=>{
 snapFailure={error_messages:["transaction_details.gross_amount below minimum","Authorization test-mid "+btoa("test-mid:")+" https://example.com/private"]};
 try{const r=await checkout();assert.equal(r.status,502);const msg=await r.text();assert.match(msg,/400.*gross_amount below minimum/);assert.doesNotMatch(msg,/test-mid|dGVzdC1taWQ6|https:\/\//);assert.match(msg,/redacted/);}finally{snapFailure=null;}
});
