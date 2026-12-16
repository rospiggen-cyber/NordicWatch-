// Do not leave an expired session visible on an open beta tab.
if(location.hostname==='nordicwatch-staging-51.rospiggen.workers.dev'){
  const checkSession=async()=>{
    try{
      const response=await fetch('/beta/session',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
      if(response.status===204)return;
    }catch{}
    location.replace('/beta/login');
  };
  addEventListener('pageshow',e=>{if(e.persisted)checkSession();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSession();});
  setInterval(()=>{if(!document.hidden)checkSession();},120000);
}
