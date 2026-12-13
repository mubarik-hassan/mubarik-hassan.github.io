// Start only when the configured analytics preference allows collection.
export function startAnalytics(endpoint) {
 if(navigator.globalPrivacyControl || navigator.doNotTrack==="1") return ()=>{};
 let session;
 const sessionKey="mh-session";
 const maxIdle=30*60*1000;
 function refreshSession(){
   const now=Date.now();
   const former=JSON.parse(sessionStorage.getItem(sessionKey)||"null");
   session=former && now-former.last<maxIdle ? former.id : crypto.randomUUID();
   sessionStorage.setItem(sessionKey,JSON.stringify({id:session,last:now}));
 }
 try {refreshSession();}catch{return ()=>{};}
 const ua=navigator.userAgent;
 const device=/iPad|Tablet/i.test(ua)?"Tablet":/Mobile|Android/i.test(ua)?"Mobile":"Desktop";
 const browser=/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"Other";
 const os=/iPhone|iPad/.test(ua)?"iOS":/Android/.test(ua)?"Android":/Windows/.test(ua)?"Windows":/Macintosh/.test(ua)?"macOS":/Linux/.test(ua)?"Linux":"Other";
 let ref=null;try{const u=new URL(document.referrer);if(u.origin!==location.origin)ref=u.hostname;}catch{}
 const send=(type,target)=>{
  if(navigator.globalPrivacyControl || navigator.doNotTrack==="1")return;
  try{refreshSession();}catch{return;}
  return fetch(endpoint+"/collect",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",referrerPolicy:"no-referrer",keepalive:true,body:JSON.stringify({type,target,session,path:location.pathname,ref,device,browser,os})}).catch(()=>{});
 };
 send("pageview");
 const click=e=>{const target=e.target?.closest?.("[data-analytics]")?.dataset.analytics;if(["project","research","resume","contact"].includes(target))send("engagement",target);};
 document.addEventListener("click",click);
 return ()=>{document.removeEventListener("click",click);try{sessionStorage.removeItem(sessionKey);}catch{}};
}

// Wire these methods to controls on a page that explicitly enables integration.
export function configureConsent(endpoint, { enabled = false, defaultAllowed = false } = {}) {
 const preference = "mh-analytics-consent";
 let stop;
 function apply(allowed) {
   if (enabled && allowed && !stop) stop = startAnalytics(endpoint);
   if (!allowed && stop) { stop(); stop = undefined; }
 }
 function setConsent(allowed) {
   try { localStorage.setItem(preference, allowed ? "yes" : "no"); }
   catch { /* Consent applies to this page only when storage is unavailable. */ }
   apply(allowed === true);
 }
 const isAllowed = value => value === "yes" || (value === null && defaultAllowed);
 const sync = event => { if (event.key === preference) apply(isAllowed(event.newValue)); };
 if (enabled) {
   window.addEventListener("storage", sync);
   try { apply(isAllowed(localStorage.getItem(preference))); } catch {}
 }
 return { setConsent, dispose() { apply(false); window.removeEventListener("storage", sync); } };
}
