// Only approved identifiers are emitted. The Worker also validates them.
const CAMPAIGNS = new Set(["linkedin/social/portfolio","github/referral/portfolio","resume/referral/portfolio","newsletter/email/portfolio"]);
const privacySignal = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
const EXCLUSION = "mh-analytics-excluded";
const PREFERENCE = "mh-analytics-consent";
const SESSION = "mh-session";
const IDLE = 30_000;
const SESSION_IDLE = 30 * 60_000;

export function deviceExcluded() {
  try { return localStorage.getItem(EXCLUSION) === "yes"; } catch { return true; }
}

export function setDeviceExclusion(excluded) {
  try {
    if (excluded) localStorage.setItem(EXCLUSION,"yes");
    else localStorage.removeItem(EXCLUSION);
  } catch { return false; }
  return true;
}

export function startAnalytics(endpoint) {
  if (privacySignal() || deviceExcluded()) return () => {};
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(SESSION) || "null"); } catch { return () => {}; }
  const session = saved?.id && Date.now()-saved.last < SESSION_IDLE ? saved.id : crypto.randomUUID();
  const page = crypto.randomUUID();
  const ua = navigator.userAgent;
  const device = /iPad|Tablet/i.test(ua) ? "Tablet" : /Mobile|Android/i.test(ua) ? "Mobile" : "Desktop";
  const browser = /Edg(?:A|iOS)?\//.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Other";
  const params = new URLSearchParams(location.search);
  const campaign = ["utm_source","utm_medium","utm_campaign"].map(key=>params.get(key)??"").join("/");
  let ref = null;
  try { const url = new URL(document.referrer); if (url.origin !== location.origin) ref = url.hostname; } catch {}
  const touch = () => { try { sessionStorage.setItem(SESSION,JSON.stringify({id:session,last:Date.now()})); } catch {} };
  touch();
  const pending = [];
  let stopped = false;
  let timer;
  let active = 0, reportedActive = 0, depth = 0, reportedDepth = 0;
  let lastInput = performance.now(), lastTick = lastInput;
  const sections = [...document.querySelectorAll("[data-analytics-section]")];
  const visibleSince = new Map();
  const seenSections = new Set();
  const lastClick = new Map();

  function flush() {
    clearTimeout(timer); timer = undefined;
    if (stopped || privacySignal() || deviceExcluded()) { pending.length=0; return; }
    while (pending.length) {
      const events = pending.splice(0,12);
      fetch(endpoint+"/collect",{
        method:"POST",headers:{"Content-Type":"application/json"},
        credentials:"omit",referrerPolicy:"no-referrer",keepalive:true,
        body:JSON.stringify({v:2,session,path:location.pathname,device,browser,os,events})
      }).catch(()=>{});
    }
  }

  function queue(event) {
    pending.push(event);
    if (pending.length >= 12) flush();
    else if (!timer) timer = setTimeout(flush,2500);
  }

  function report() {
    const seconds = Math.min(1800,Math.floor(active/1000));
    if (seconds>=5 && seconds>reportedActive) {
      queue({type:"active",id:page,value:seconds}); reportedActive=seconds;
    }
    if (depth>reportedDepth) {
      queue({type:"scroll",id:page,value:depth}); reportedDepth=depth;
    }
  }

  function tick() {
    const now=performance.now();
    if (document.visibilityState!=="visible") { lastTick=now; visibleSince.clear(); return; }
    active+=Math.max(0,Math.min(now-lastTick,1200,lastInput+IDLE-lastTick));
    lastTick=now;
    if (now-lastInput>IDLE) { visibleSince.clear(); return; }
    const height=window.innerHeight;
    const scrollSpace=document.documentElement.scrollHeight-height;
    const percent=scrollSpace>0 ? Math.max(0,Math.min(100,100*(window.scrollY+2)/scrollSpace)) : 0;
    depth=Math.max(depth,Math.floor(percent/25)*25);
    for (const section of sections) {
      const id=section.dataset.analyticsSection;
      if (seenSections.has(id)) continue;
      const rect=section.getBoundingClientRect();
      const intersection=Math.max(0,Math.min(rect.bottom,height)-Math.max(rect.top,0));
      if (rect.height<=0 || intersection<.35*Math.min(rect.height,height)) { visibleSince.delete(id); continue; }
      if (!visibleSince.has(id)) visibleSince.set(id,now);
      else if (now-visibleSince.get(id)>=1000) {
        seenSections.add(id); visibleSince.delete(id); queue({type:"section",id:page,target:id});
      }
    }
  }

  function input() {
    if (performance.now()-lastInput>=SESSION_IDLE) {
      stop(true);
      restart=startAnalytics(endpoint);
      return;
    }
    lastInput=performance.now(); touch();
  }
  function click(event) {
    const target=event.target?.closest?.("[data-analytics]")?.dataset.analytics;
    if (!target || performance.now()-(lastClick.get(target)??-Infinity)<1000) return;
    lastClick.set(target,performance.now());
    queue({type:"engagement",id:crypto.randomUUID(),target}); flush();
  }
  function visibility() {
    if (document.visibilityState==="hidden") { report(); flush(); visibleSince.clear(); }
    else { lastTick=performance.now(); }
  }
  function finish() { tick(); report(); flush(); }
  function resume(event) { if (event.persisted) { lastTick=performance.now(); input(); } }
  const inputs=["pointerdown","keydown","scroll","touchstart"];
  queue({type:"pageview",id:page,ref,campaign:CAMPAIGNS.has(campaign)?campaign:null}); flush();
  inputs.forEach(name=>window.addEventListener(name,input,{passive:true}));
  document.addEventListener("click",click);
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("pagehide",finish);
  window.addEventListener("pageshow",resume);
  const sampling=setInterval(tick,500);
  const checkpoint=setInterval(()=>{report(); flush();},60000);
  let restart;

  function stop(restarting=false) {
    stopped=true; pending.length=0; clearTimeout(timer); clearInterval(sampling); clearInterval(checkpoint);
    inputs.forEach(name=>window.removeEventListener(name,input));
    document.removeEventListener("click",click);
    document.removeEventListener("visibilitychange",visibility);
    window.removeEventListener("pagehide",finish);
    window.removeEventListener("pageshow",resume);
    if (!restarting) restart?.();
    try { sessionStorage.removeItem(SESSION); } catch {}
  }
  return stop;
}

export function configureConsent(endpoint,{enabled=false,defaultAllowed=false}={}) {
  let stop;
  const apply = allowed => {
    if (enabled && allowed && !deviceExcluded() && !privacySignal()) {
      if (!stop) stop=startAnalytics(endpoint);
    } else { stop?.(); stop=undefined; }
  };
  const refresh=()=>{ try { const choice=localStorage.getItem(PREFERENCE); apply(choice==="yes" || (choice===null && defaultAllowed)); } catch { apply(false); } };
  const sync=event=>{if ([PREFERENCE,EXCLUSION,null].includes(event.key)) refresh();};
  if (enabled) { window.addEventListener("storage",sync); refresh(); }
  return {
    setConsent(allowed) {
      try { localStorage.setItem(PREFERENCE,allowed?"yes":"no"); } catch {}
      apply(allowed===true);
    },
    refresh,
    dispose() { apply(false); window.removeEventListener("storage",sync); }
  };
}
