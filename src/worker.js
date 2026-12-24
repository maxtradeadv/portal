export default {async fetch(request,env){
 const u=new URL(request.url);
 if(u.pathname==="/cms"||u.pathname.startsWith("/cms/")||u.pathname==="/cms.html") return new Response("CMS not configured. Private access is disabled until authentication is installed.",{status:503,headers:{"Cache-Control":"no-store"}});
 if(u.pathname==="/help") return env.ASSETS.fetch(new Request(new URL("/help.html",u),request));
 return env.ASSETS.fetch(request);
}};