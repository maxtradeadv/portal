import {apkRoutes,validateApkCatalog} from "./apk.js";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const reply=(s,status=200,extra={})=>new Response(s,{status,headers:{...headers,...extra}});
const json=x=>reply(JSON.stringify(x),200,{"Content-Type":"application/json"});
async function equal(a,b){const enc=new TextEncoder();const x=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(a))),y=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(b)));let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;}
export default {async fetch(request,env,ctx){
 const u=new URL(request.url),p=u.pathname;
 const privateRoute=p==="/cms"||p.startsWith("/cms/")||p==="/cms.html"||p==="/cms.js"||p.startsWith("/api/admin/");
 if(privateRoute){
 if(!env.CMS_PASSWORD||!env.DB)return reply("CMS not configured",503);
 const expected="Basic "+btoa("admin:"+env.CMS_PASSWORD);
 if(!await equal(request.headers.get("Authorization")||"",expected))return reply("Authentication required",401,{"WWW-Authenticate":'Basic realm="MAXSAVE CMS", charset="UTF-8"'});
 }
 try{
 const apk=await apkRoutes(request,env,u);if(apk)return apk;
 if(p==="/api/report"&&request.method==="POST"){
 if(request.headers.get("Origin")!==u.origin||!request.headers.get("Content-Type")?.startsWith("application/json"))return reply("Forbidden",403);
 const raw=await request.text();if(raw.length>12000)return reply("Too large",413);
 const d=JSON.parse(raw),subjects=["Bug / Application Error","Application Access Issue","Feature Request","Feedback & Suggestions","Other"];
 if(!subjects.includes(d.subject)||typeof d.email!=="string"||d.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)||typeof d.contents!=="string"||!d.contents.trim()||d.contents.length>4000||d.website)return reply("Invalid report",400);
 const ip=request.headers.get("CF-Connecting-IP")||"unknown",rateKey=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip+":"+env.CMS_PASSWORD)))).map(x=>x.toString(16).padStart(2,"0")).join("");
 const id=crypto.randomUUID(),now=Date.now();
 const inserted=await env.DB.prepare("INSERT INTO portal_reports SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM portal_reports WHERE rate_key=? AND created>?)<3").bind(id,now,d.subject,d.email,d.contents,"pending",rateKey,rateKey,now-3600000).run();
 if(!inserted.meta.changes)return reply("Too many reports. Try again later.",429);
 let sent=false;if(env.MAIL_SECRET){try{const response=await fetch("https://script.google.com/macros/s/AKfycby67cygaGe98kOM12Qe3TNfspqMGpwYqKP_Ie_-1p59t7-qB4Uglbi8qTv7R2vWbPw0pA/exec",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret:env.MAIL_SECRET,id,subject:d.subject,email:d.email,contents:d.contents}),redirect:"follow"});const result=await response.json();sent=response.ok&&result.ok===true;}catch{}}
 await env.DB.prepare("UPDATE portal_reports SET email_status=? WHERE id=?").bind(sent?"sent":"pending",id).run();return json({ok:true,id,emailSent:sent});
 }
 if(p==="/api/admin/reports"&&request.method==="GET"){const rows=await env.DB.prepare("SELECT id,created,subject,email,contents,email_status FROM portal_reports ORDER BY created DESC LIMIT 100").all();return json(rows.results);}
 if(p==="/api/admin/media"&&request.method==="POST"){
 if(request.headers.get("Origin")!==u.origin||request.headers.get("Content-Type")!=="image/webp")return reply("Forbidden",403);
 const reader=request.body?.getReader();if(!reader)return reply("Empty image",400);let chunks=[],size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>400000){await reader.cancel();return reply("Image too large",413);}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 if(size<16||String.fromCharCode(...bytes.slice(0,4))!=="RIFF"||String.fromCharCode(...bytes.slice(8,12))!=="WEBP")return reply("Invalid WebP",400);
 const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO portal_media VALUES(?,?,?)").bind(id,bytes.buffer,"image/webp").run();return json({url:"/media/"+id+".webp"});
 }
 if(/^\/media\/[a-f0-9-]{36}\.webp$/.test(p)&&request.method==="GET"){
 const cacheKey=new Request(u.origin+p);const cache=caches.default;let hit;try{hit=await cache.match(cacheKey)}catch{}if(hit)return hit;
 const row=await env.DB.prepare("SELECT body FROM portal_media WHERE id=?").bind(p.slice(7,-5)).first();if(!row)return reply("Not found",404);const response=new Response(new Uint8Array(row.body),{headers:{"Content-Type":"image/webp","Cache-Control":"public, max-age=31536000, immutable","X-Content-Type-Options":"nosniff"}});ctx.waitUntil(cache.put(cacheKey,response.clone()).catch(()=>{}));return response;
 }
 if(p==="/api/content"||p==="/api/admin/content"){
 if(!env.DB)return reply("Database not configured",503);
 if(request.method==="GET"){const row=await env.DB.prepare("SELECT document FROM portal_content WHERE id=1").first();if(!row)return reply("Initialize schema",503);const data=JSON.parse(row.document);if(p==="/api/content")data.apps=data.apps.filter(a=>a.published===true);return json(data);}
 if(p==="/api/admin/content"&&request.method==="PUT"){
 if(request.headers.get("Origin")!==u.origin||!request.headers.get("Content-Type")?.startsWith("application/json"))return reply("Forbidden",403);
 const raw=await request.text();if(raw.length>500000)return reply("Too large",413);
 const d=JSON.parse(raw);if(!d||!["categories","apps","banners"].every(k=>Array.isArray(d[k])&&d[k].length<=500&&d[k].every(x=>x&&typeof x==="object"&&!Array.isArray(x)))||!d.help||typeof d.help!=="object")return reply("Invalid content",400);
 for(const a of d.apps){if(typeof a.name!=="string"||!a.name.trim()||typeof a.category!=="string"||typeof a.published!=="boolean")return reply("Invalid app",400);if(a.url){try{if(new URL(a.url).protocol!=="https:")return reply("HTTPS URL required",400);}catch{return reply("Invalid URL",400);}}}
 const apkError=await validateApkCatalog(env,d.apps);if(apkError)return reply(apkError,400);
 await env.DB.prepare("INSERT INTO portal_content(id,document) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document").bind(JSON.stringify(d)).run();return json({ok:true});
 }return reply("Method not allowed",405);}
 if(p==="/cms"||p==="/cms/"||p==="/cms.html"||p==="/cms.js"){const r=await env.ASSETS.fetch(new Request(new URL((p==="/cms"||p==="/cms/")?"/cms.html":p,u),request));const h=new Headers(r.headers);h.set("Cache-Control","no-store");return new Response(r.body,{status:r.status,headers:h});}
 if(p==="/")return env.ASSETS.fetch(new Request(new URL("/index.html",u),request));
 if(p==="/help"||p==="/help/")return env.ASSETS.fetch(new Request(new URL("/help.html",u),request));
 return env.ASSETS.fetch(request);
 }catch{return reply("Request failed",500);}
}};