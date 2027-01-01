// Do not leave an expired session visible on an open beta tab.
if(location.hostname==='nordicwatch-staging-51.rospiggen.workers.dev'){
  const activity=document.querySelector('header #activityDetails');
  const shortcut=document.createElement('a');
  shortcut.id='manageTesters';
  shortcut.href='/beta/account#testers';
  shortcut.textContent='Testers';
  shortcut.title='Tester management';
  shortcut.setAttribute('aria-label','Testers – open tester management');
  const checkSession=async()=>{
    try{
      const response=await fetch('/beta/session',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
      if(response.status===204){
        if(response.headers.get('X-NW-Manage-Testers')==='1'){
          if(!shortcut.isConnected)activity?.before(shortcut);
        }else shortcut.remove();
        return;
      }
    }catch{}
    location.replace('/beta/login');
  };
  addEventListener('pageshow',e=>{if(activity||e.persisted)checkSession();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSession();});
  setInterval(()=>{if(!document.hidden)checkSession();},120000);
}
