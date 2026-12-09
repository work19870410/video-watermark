// 每次發版請更新 BUILD（日期＋序號即可），瀏覽器才會重新安裝並換新快取。
const BUILD='2026-12-09.1';
const cacheName='oden-watermark-shell-'+BUILD;
const scope=new URL(self.registration.scope);
// 不管部署時叫 index.html 或 video-watermark.html，兩種檔名都會嘗試快取。
const pages=['index.html','video-watermark.html'].map(name=>new URL(name,scope).href);
const isShellPath=url=>url.origin===scope.origin&&(url.pathname===scope.pathname||pages.some(page=>new URL(page).pathname===url.pathname));

// 轉址過的 Response 不能直接用於導覽，先重建。
async function clean(response){
 return response.redirected?new Response(await response.blob(),{status:200,headers:response.headers}):response;
}
async function findCached(cache,url){
 const keys=url.pathname===scope.pathname?pages:[url.href];
 for(const key of keys){
  const response=await cache.match(key);
  if(response)return {key,response};
 }
 return null;
}
// 背景更新：下次開啟就是新版；內容有變時通知頁面。
async function revalidate(cache,key,old){
 try{
  const fresh=await fetch(new Request(key,{cache:'no-cache'}));
  if(!fresh.ok)return;
  const changed=await old.text()!==await fresh.clone().text();
  await cache.put(key,await clean(fresh));
  if(changed)for(const client of await self.clients.matchAll())client.postMessage({type:'shell-updated'});
 }catch{}
}

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  let stored=0;
  for(const page of pages){
   try{
    const response=await fetch(new Request(page,{cache:'reload'}));
    if(response.ok){await cache.put(page,await clean(response));stored++}
   }catch{}
  }
  if(!stored)throw new Error('找不到可快取的頁面（index.html 或 video-watermark.html）');
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const name of await caches.keys()){
   if(name.startsWith('oden-watermark-shell-')&&name!==cacheName)await caches.delete(name);
  }
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||!isShellPath(url))return;
 event.respondWith((async()=>{
  const cache=await caches.open(cacheName);
  const hit=await findCached(cache,url);
  if(hit){
   event.waitUntil(revalidate(cache,hit.key,hit.response.clone()));
   return hit.response;
  }
  try{return await fetch(request)}
  catch{return new Response('目前離線，且尚未快取此頁面。請連網開啟一次。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}
 })());
});
