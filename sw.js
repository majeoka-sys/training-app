// アプリ本体と同梱アイコンだけを対象にする。割り当てられたディレクトリ外には介入しない。
'use strict';
const release={"version":"v3.49.0","build":"97a680402d90c459cc5236758d7964d39cd68094d36209a9c3f54703ae72d8bc","files":{"index.html":"7e42080972ce6ac7464bca003b33f665607feb1eaede545b70be3f718043a169","icons/apple-touch-icon.png":"47a2f205d6997e2ced3fbec60d88c4e666940b5c7ed7a969a2e50ebc90c456b6","icons/icon-16.png":"24374693640bdcb430563e416607342b66a8b03e59ce67555880f68ff9c58020","icons/icon-32.png":"60c0730c4e1e9308178a302cca55ae087896deff2e6961a27130d1e712abb687","icons/icon-180.png":"47a2f205d6997e2ced3fbec60d88c4e666940b5c7ed7a969a2e50ebc90c456b6","icons/icon-192.png":"7a556cba711c058746cebdcc4af0abd64bf552b05370e1689b48ce21b62da90c","icons/icon-512.png":"f2a082396a9d0bc5abbf550ae518614ed4367a5c1d849f3def96a7ff4e168809"}};
const root=self.registration.scope;
const prefix='training-app-static:'+root+':';
const bucket=prefix+release.build;
const address=path=>new URL(path,root).href;
const paths=Object.keys(release.files);
const allowed=new Map(paths.map(p=>[address(p),p]));
allowed.set(root,'index.html');
const failure='配信内容を確認できません。通信を確認してから開き直してください。端末の保存データは消さないでください。';
async function check(response,path){
  if(!response||response.status!==200||response.redirected)return false;
  const bytes=await response.clone().arrayBuffer();
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')===release.files[path];
}
async function download(path){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
    const r=await fetch(address(path),{cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});
    if(r.status!==200)throw Error('取得できません');
    return await check(r,path)?r:null;
  }finally{clearTimeout(timer);}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  if(new URL(root).pathname!=='/training-app/')throw Error('登録先が異なります');
  const files=await Promise.all(paths.map(download));
  if(files.some(r=>!r))throw Error('配信ファイルの照合に失敗しました');
  const cache=await caches.open(bucket);
  await Promise.all(paths.map((p,i)=>cache.put(address(p),files[i])));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  for(const name of await caches.keys()){
    if(name.startsWith(prefix)&&name!==bucket)await caches.delete(name);
  }
})()));
async function verified(path){
  const cache=await caches.open(bucket),url=address(path);
  const hit=await cache.match(url,{ignoreVary:true});
  if(await check(hit,path))return hit;
  const replacement=await download(path);
  if(!replacement)throw Error('照合できません');
  await cache.put(url,replacement.clone());
  return replacement;
}
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const u=new URL(req.url);
  u.search='';u.hash='';
  const path=allowed.get(u.href);
  if(!path||(path==='index.html'?req.mode!=='navigate':req.destination!=='image'))return;
  event.respondWith(verified(path).catch(()=>new Response(failure,{status:503,headers:{
    'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'
  }})));
});
// アプリからの要求に応じて、保存済み本体を確認する。URLやファイルは指定させない。
self.addEventListener('message',event=>{
  if(event.data?.type!=='training-check'||!event.ports[0])return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    let ready=false,status='offline';
    try{await verified('index.html');ready=true;}catch{}
    if(event.data.online){
      try{status=await download('index.html')?'match':'different';}catch{status='unknown';}
    }
    port.postMessage({ready,status,version:release.version});
  })());
});
