let categories=[["Discover","M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M16 8l-3 5-5 3 3-5z"],["Work","M4 7h16v13H4z M9 7V4h6v3 M4 12h16"],["Industrial Tool","M12 3v3 M12 18v3 M3 12h3 M18 12h3 M8 8h8v8H8z"],["Finance","M3 20h18 M5 16l5-6 4 3 6-8"],["Utilities","M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"]];
let banners=[["GET STARTED","Are You Ready?","Get your apps for work-life balance.","#f9a13d,#ef405b,#9945d2"],["WORK SMARTER","Make Work Flow.","Tools for everyday productivity.","#0755cc,#00b9db,#713ce8"],["INDUSTRIAL TOOLS","Precision Matters.","Smarter tools. Better results.","#007e72,#39c8a1,#a6ce42"]];
let apps=[{name:"Translator",category:"Work",desc:"Translation tools",detail:"Translate content for everyday productivity.",icon:"文"},{name:"Co2X Color",category:"Industrial Tool",desc:"Industrial color matching tool",detail:"Color and texture evaluation.",icon:"◈"}];
let selected="Discover",slide=0;const nav=document.querySelector("#nav"),list=document.querySelector("#apps"),search=document.querySelector("#search"),hero=document.querySelector("#hero"),dots=document.querySelector("#dots");
function mediaPath(v){return typeof v==="string"&&/^\/media\/[a-f0-9-]{36}\.webp$/.test(v);}
function picture(v){const i=document.createElement("img");i.loading="lazy";i.decoding="async";i.src=v;i.alt="";return i;}
function render(){list.replaceChildren();document.querySelector("#heading").textContent=selected==="Discover"?"What's New":selected;for(const a of apps.filter(a=>((selected==="Discover"?(search.value.trim()||a.home!==false):a.category===selected))&&(a.name+" "+a.desc).toLowerCase().includes(search.value.toLowerCase()))){const d=document.createElement("details");d.className="app";const s=document.createElement("summary");s.innerHTML='<span class="icon"></span><span><strong></strong><small></small></span><span class="more">More</span>';if(mediaPath(a.icon))s.querySelector(".icon").append(picture(a.icon));else s.querySelector(".icon").textContent=a.icon||"◈";s.querySelector("strong").textContent=a.name;s.querySelector("small").textContent=a.desc;const p=document.createElement("p");p.textContent=a.detail;const status=document.createElement("small");status.textContent="Application link pending configuration";d.append(s,p);if(a.type==="apk"){const meta=document.createElement("p");meta.className="apk-meta";meta.textContent="Android APK • "+(a.version||"")+" • "+(a.price===0?"Free":rupiah(a.price));d.append(meta);const go=document.createElement("button");go.className="apk-action";go.textContent=a.price===0?"Download APK":"Let’s go!";go.onclick=()=>a.price===0?location.assign("/api/apk/free?asset="+encodeURIComponent(a.apkId)):startApkCheckout(a);d.append(go);}else if(a.url){try{const u=new URL(a.url);if(u.protocol==="https:"){const link=document.createElement("a");link.href=u.href;link.className="apk-action";link.textContent="Let’s go!";d.append(link);}else d.append(status);}catch{d.append(status);}}else d.append(status);list.append(d);}if(!list.children.length)list.textContent="No applications found.";}
function renderNav(){nav.replaceChildren();for(const [name,path,icon] of categories){const b=document.createElement("button");const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');const shape=document.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',path);svg.append(shape);b.append(mediaPath(icon)?picture(icon):svg);b.append(document.createTextNode(name));b.classList.toggle("active",name===selected);b.onclick=()=>{selected=name;for(const x of nav.children)x.classList.toggle("active",x===b);render()};nav.append(b);}}
function show(i){slide=i;const b=banners[i];hero.querySelector("small").textContent=b[0];hero.querySelector("h1").textContent=b[1];hero.querySelector("p").textContent=b[2];hero.style.background="linear-gradient(135deg,"+b[3]+")";hero.querySelector(".banner-image")?.remove();const art=hero.querySelector(".art");if(art)art.hidden=mediaPath(b[4]);if(mediaPath(b[4])){const img=picture(b[4]);img.className="banner-image";hero.append(img);}for(const [j,x] of [...dots.children].entries())x.classList.toggle("active",i===j);}
function renderDots(){dots.replaceChildren();banners.forEach((_,i)=>{const b=document.createElement("button");b.setAttribute("aria-label","Banner "+(i+1));b.onclick=()=>show(i);dots.append(b)});show(0);}if(!matchMedia("(prefers-reduced-motion: reduce)").matches)setInterval(()=>{if(!document.hidden)show((slide+1)%banners.length)},6000);search.addEventListener("input",render);
function applyContent(d){const fallback="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z";const known=new Map(categories);categories=[categories[0],...d.categories.map(c=>{const n=typeof c==="string"?c:c.name;return [n,known.get(n)||fallback,c.icon]}).filter(c=>c[0]&&c[0]!=="Discover")];apps=d.apps;if(d.banners.length)banners=d.banners.map(b=>[b.tag||"",b.title||"",b.subtitle||"",/^#[0-9a-f]{6}(,\s*#[0-9a-f]{6}){1,3}$/i.test(b.colors||"")?b.colors:"#0755cc,#713ce8",b.image||""]);if(!categories.some(c=>c[0]===selected))selected="Discover";renderNav();renderDots();render();}
const contentKey="maxsave-public-content-v2";let cachedRaw="";try{cachedRaw=localStorage.getItem(contentKey)||"";if(cachedRaw)applyContent(JSON.parse(cachedRaw));else{renderNav();renderDots();render();}}catch{cachedRaw="";renderNav();renderDots();render();}
async function loadContent(){try{const r=await fetch("/api/content",{cache:"no-store"});if(!r.ok)return;const raw=await r.text();if(raw===cachedRaw)return;applyContent(JSON.parse(raw));cachedRaw=raw;try{localStorage.setItem(contentKey,raw)}catch{}}catch(e){console.warn("Content unavailable",e)}}loadContent();window.addEventListener("pageshow",e=>{if(e.persisted)loadContent()});document.addEventListener("visibilitychange",()=>{if(!document.hidden)loadContent()});
if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(console.warn);
// APK checkout and recovery are contained on the existing Home page.
function rupiah(n){return "Rp "+Number(n).toLocaleString("id-ID");}
const purchaseKey="maxsave-apk-orders-v1";
const purchaseId=/^MSAPK-[a-f0-9]{32}$/;
const purchaseToken=/^[a-f0-9]{64}$/;
let memoryOrders={},purchaseTimer=0,purchaseGeneration=0;
function readOrders(){try{return {...JSON.parse(localStorage.getItem(purchaseKey)||"{}"),...memoryOrders};}catch{return {...memoryOrders};}}
function rememberOrder(o){memoryOrders[o.id]=o;try{localStorage.setItem(purchaseKey,JSON.stringify(readOrders()));return true;}catch{return false;}}
function receiptLink(o){return location.origin+"/#purchase="+o.id+"."+o.token;}
function action(text,fn,secondary=false){const b=document.createElement("button");b.type="button";b.className="apk-action"+(secondary?" apk-secondary":"");b.textContent=text;b.onclick=fn;return b;}
const purchaseDialog=document.createElement("dialog");purchaseDialog.className="apk-dialog";purchaseDialog.setAttribute("aria-label","APK downloads and payments");document.body.append(purchaseDialog);
function clearPurchaseTimer(){clearTimeout(purchaseTimer);purchaseTimer=0;purchaseGeneration++;}
purchaseDialog.addEventListener("close",clearPurchaseTimer);
function openPurchase(title){clearPurchaseTimer();purchaseDialog.replaceChildren();const top=document.createElement("div");top.className="apk-dialog-top";const h=document.createElement("h2");h.textContent=title;top.append(h,action("Close",()=>purchaseDialog.close(),true));purchaseDialog.append(top);const content=document.createElement("div");content.className="apk-dialog-content";purchaseDialog.append(content);if(!purchaseDialog.open)purchaseDialog.showModal();return content;}
function line(parent,txt,tag="p"){const el=document.createElement(tag);el.textContent=txt;parent.append(el);return el;}
function addRecovery(parent,o){
 const box=document.createElement("details");box.className="apk-recovery";const s=document.createElement("summary");s.textContent="Save private recovery link";box.append(s);
 line(box,"Keep this link private. It lets you restore this purchase on another device without paying again.");
 const field=document.createElement("input");field.readOnly=true;field.value=receiptLink(o);field.setAttribute("aria-label","Private recovery link");field.onclick=()=>field.select();
 const note=line(box,"","small");box.append(field,action("Copy link",async()=>{try{await navigator.clipboard.writeText(field.value);note.textContent="Copied.";}catch{field.select();note.textContent="Select and copy the link manually.";}},true));parent.append(box);
}
async function apkPost(path,data){const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify(data)});if(!r.ok)throw Error(await r.text());return r.json();}
function downloadPurchased(o,automatic=false){
 const form=document.createElement("form");form.method="POST";form.action="/api/apk/download";form.style.display="none";
 if(automatic){let frame=document.querySelector("#apk-auto-frame");if(!frame){frame=document.createElement("iframe");frame.id="apk-auto-frame";frame.name="apk-auto-frame";frame.hidden=true;frame.title="APK download";document.body.append(frame);}form.target=frame.name;}
 for(const [name,value] of [["id",o.id],["token",o.token]]){const input=document.createElement("input");input.type="hidden";input.name=name;input.value=value;form.append(input);}
 document.body.append(form);form.submit();setTimeout(()=>form.remove(),1000);
}
let startingCheckout=false;
async function startApkCheckout(a){
 if(startingCheckout)return;startingCheckout=true;
 const pane=openPurchase(a.name);line(pane,rupiah(a.price)+" • Android APK");
 const note=line(pane,"Preparing secure Midtrans checkout…");
 const generation=purchaseGeneration;
 try{
   const result=await apkPost("/api/apk/checkout",{asset:a.apkId});
   if(!purchaseId.test(result.id)||!purchaseToken.test(result.token))throw Error("Invalid checkout response");
   const o={id:result.id,token:result.token,name:result.name,amount:result.amount,created:Date.now(),redirect:result.redirect};
   const saved=rememberOrder(o);
   if(generation!==purchaseGeneration||!purchaseDialog.open)return;
   pane.querySelector("p").textContent=rupiah(o.amount)+" • Android APK";note.textContent=saved?"Order ready. Complete payment on Midtrans.":"Browser storage is unavailable. Save your recovery link before continuing.";
   // The explicit payment action also lets customers keep a recovery link before opening an external payment app.
   addRecovery(pane,o);
   pane.append(action("Pay with Midtrans",()=>location.assign(result.redirect)),action("Check payment",()=>showPurchase(o,true),true));
 }catch(e){if(generation===purchaseGeneration)note.textContent=e.message;}
 finally{startingCheckout=false;}
}
function showPurchase(o,auto=false){
 const pane=openPurchase(o.name||"APK purchase");const generation=purchaseGeneration;
 line(pane,o.id,"small");if(o.amount!==undefined)line(pane,rupiah(o.amount));
 const status=line(pane,"Verifying payment…");const controls=document.createElement("div");controls.className="apk-controls";pane.append(controls);addRecovery(pane,o);
 let attempts=0,checking=false,autoAttempted=false;
 async function refresh(){
  if(checking||generation!==purchaseGeneration)return;checking=true;clearTimeout(purchaseTimer);status.textContent="Checking payment…";controls.replaceChildren();
  try{
   const d=await apkPost("/api/apk/status",{id:o.id,token:o.token});if(generation!==purchaseGeneration)return;
   o.name=d.name;o.amount=d.amount;o.status=d.status;rememberOrder(o);
   if(d.status==="paid"){
    status.textContent="Payment successful. Your APK is ready.";
    controls.append(action("Download APK",()=>downloadPurchased(o)));
    if(auto&&!autoAttempted){autoAttempted=true;let already=false;try{already=!!sessionStorage.getItem("apk-auto-"+o.id);sessionStorage.setItem("apk-auto-"+o.id,"1");}catch{}if(!already)downloadPurchased(o,true);}
   }else if(d.status==="pending"||d.status==="created"){
    status.textContent="Payment not confirmed yet. Complete your payment or check again.";
    if(o.redirect)controls.append(action("Continue payment",()=>location.assign(o.redirect)));
    if(attempts++<12)purchaseTimer=setTimeout(refresh,10000);
   }else status.textContent="Payment status: "+d.status+". Download is not available.";
  }catch(e){if(generation===purchaseGeneration)status.textContent=e.message;}
  finally{checking=false;if(generation===purchaseGeneration)controls.append(action("Refresh status",refresh,true));}
 }
 refresh();
}
function showDownloads(message=""){
 const pane=openPurchase("My APK downloads");if(message)line(pane,message);
 const orders=Object.values(readOrders()).filter(o=>purchaseId.test(o.id)&&purchaseToken.test(o.token)).sort((a,b)=>(b.created||0)-(a.created||0));
 if(!orders.length)line(pane,"No purchases saved on this device. Open your private recovery link to restore a previous order.");
 for(const o of orders){const card=document.createElement("div");card.className="apk-recovery";line(card,o.name||o.id,"strong");line(card,o.status||"Awaiting payment","small");card.append(action("View order",()=>showPurchase(o),true));pane.append(card);}
}
document.querySelector("#apk-downloads")?.addEventListener("click",()=>showDownloads());
function resumePurchase(){
 const url=new URL(location.href),hash=url.hash.match(/^#purchase=(MSAPK-[a-f0-9]{32})\.([a-f0-9]{64})$/);
 if(hash){const existing=readOrders()[hash[1]];const o={...existing,id:hash[1],token:hash[2]};rememberOrder(o);url.hash="";history.replaceState(null,"",url);showPurchase(o);return;}
 const id=url.searchParams.get("purchase")||url.searchParams.get("order_id");if(!purchaseId.test(id||""))return;
 url.searchParams.delete("purchase");url.searchParams.delete("order_id");url.searchParams.delete("status_code");url.searchParams.delete("transaction_status");history.replaceState(null,"",url);
 const o=readOrders()[id];if(o)showPurchase(o,true);else showDownloads("Payment returned in a different browser. Use your saved private recovery link to access the order.");
}
window.addEventListener("hashchange",resumePurchase);resumePurchase();
