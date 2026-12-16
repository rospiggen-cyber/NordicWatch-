// Display only. The workspace consumes existing diagnostics and never starts a feed.
(function(root){
  'use strict';
  const definitions=[
    ['air','ADS-B health','M2 14l8-5V4a2 2 0 0 1 4 0v5l8 5v2l-8-2v5l2 2H8l2-2v-5l-8 2z'],
    ['sea','Civil AIS','M3 12l9-4 9 4-3 6M6 18l-3-6M7 10V5h10v5M12 5V2M2 21l5-2 5 2 5-2 5 2'],
    ['news','Publications','M4 3h16v18H4zM8 8h8M8 12h8M8 16h5'],
    ['gaps','Data gaps','M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 17h6'],
    ['topics','My topics','M6 3h12v18l-6-4-6 4z'],
    ['quota','ADS-B quota','M3 18a10 10 0 1 1 18 0M12 15l5-6M5 19h14']
  ];
  const ids=definitions.map(d=>d[0]);
  function layout(raw){
    const unique=list=>[...new Set(Array.isArray(list)?list.filter(x=>ids.includes(x)):[])];
    const order=unique(raw?.order),off=unique(raw?.off);
    return {order:[...order,...ids.filter(k=>!order.includes(k))],off:off.length===ids.length?[]:off};
  }
  if(typeof module==='object'&&module.exports){module.exports={layout};return;}
  const get=id=>document.getElementById(id),center=get('commandCenter');
  if(!center||!document.body.classList.contains('nw-layout'))return;
  const store=root.NordicWatchStorage,key='nw.staging.command.v1';
  let prefs=layout();
  try{prefs=layout(JSON.parse(store.getItem(key)));}catch{/* Defaults remain usable. */}
  function button(text,run){
    const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=run;return b;
  }
  const closeMobile=()=>{if(get('mobileIntelPanel').classList.contains('mobile-open'))get('mobileIntelClose').click();};
  function jump(id){
    if(id==='news'||id==='topics'){get(id==='news'?'bulletinOpen':'watchOpen').click();return;}
    const target=get(id==='sea'?'civilAIS':id==='gaps'?'specialistFilter':'nwHealth');
    if(id==='gaps')target.querySelector('[data-mode="gaps"]').click();
    if(target.id==='nwHealth')target.open=true;
    const dest=id==='quota'?get('nwQuota'):target;
    dest.scrollIntoView({block:'start'});dest.tabIndex=-1;dest.focus({preventScroll:true});
  }
  function returnHome(){
    get('mobileIntelPanel').scrollTop=0;
    get('ccHeading').focus({preventScroll:true});
  }
  get('ccHeading').tabIndex=-1;
  const home=button('Command Center',returnHome);
  home.id='ccHome';home.setAttribute('aria-controls','commandCenter');
  get('activityDetails').before(home);
  const mobileHome=button('Command Center',returnHome);
  mobileHome.id='ccMobileHome';
  document.querySelector('.mobile-sheet-head b')?.replaceWith(mobileHome);
  const tiles=new Map();
  for(const [id,title,path] of definitions){
    const b=button('',()=>jump(id)),name=document.createElement('span');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const line=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    line.setAttribute('d',path);svg.append(line);name.append(svg,title);
    b.dataset.module=id;b.append(name,document.createElement('strong'),document.createElement('small'));
    tiles.set(id,b);
  }
  function display(id,value,note,tone=''){
    const b=tiles.get(id);b.dataset.tone=tone;
    b.querySelector('strong').textContent=value;b.querySelector('small').textContent=note;
  }
  function refresh(){
    if(document.hidden)return;
    const h=root.NWHealth?.snapshot(),a=root.NWAIS?.metrics(),p=root.NWPublicationMetrics?.(),q=h?.q;
    get('ccClock').textContent=new Date().toISOString().slice(11,16)+' UTC';
    display('air',h?.d.label||'Unknown',h?.d.cache||'Open diagnostics',h?.d.tone==='ok'?'ok':'warn');
    display('sea',a?.count?a.count+' positions':'Unknown',a?.state||'Awaiting cache',a?.count?'ok':'warn');
    display('news',p?.count?p.count+' titles':'Unknown',p?.state||'Static selection');
    display('gaps',p?.total===10?p.gaps+' / 10':'Unknown','Specialist checks',p?.gaps?'warn':'');
    display('topics',!p?.count?'Unknown':p.following?p.unread+' unread':'Choose topics','Local reading list');
    display('quota',q?.daily?q.limit:'Unknown','Daily limit · ADSB.lol');
  }
  function save(focus){
    get('ccFeedback').textContent=store.setItem(key,JSON.stringify(prefs))?'Saved locally':'Session only';
    render();
    if(focus)get('ccOptions').querySelector(focus)?.focus({preventScroll:true});
  }
  function render(){
    const options=get('ccOptions'),grid=get('ccGrid');
    options.replaceChildren();grid.replaceChildren();
    prefs.order.forEach((id,index)=>{
      const visible=!prefs.off.includes(id),title=definitions.find(d=>d[0]===id)[1];
      if(visible)grid.append(tiles.get(id));
      const row=document.createElement('div'),label=document.createElement('label'),check=document.createElement('input');
      row.dataset.id=id;check.type='checkbox';check.checked=visible;
      check.disabled=visible&&prefs.off.length===ids.length-1;
      check.onchange=()=>{
        prefs.off=check.checked?prefs.off.filter(x=>x!==id):[...prefs.off,id];
        save('[data-id="'+id+'"] input');
      };
      label.append(check,title);row.append(label);
      for(const delta of [-1,1]){
        const to=index+delta,dir=delta<0?'up':'down';
        const move=button(delta<0?'↑':'↓',()=>{
          [prefs.order[index],prefs.order[to]]=[prefs.order[to],prefs.order[index]];
          save('[data-id="'+id+'"] '+(to===0||to===ids.length-1?'input':'[data-dir="'+dir+'"]'));
        });
        move.setAttribute('aria-label','Move '+title+' '+dir);move.dataset.dir=dir;
        move.disabled=to<0||to>=ids.length;row.append(move);
      }
      options.append(row);
    });
    refresh();
  }
  get('ccCustomize').onclick=()=>{
    const edit=get('ccEdit');edit.hidden=!edit.hidden;
    get('ccCustomize').textContent=edit.hidden?'Customize':'Done';
    get('ccCustomize').setAttribute('aria-expanded',String(!edit.hidden));
  };
  get('ccReset').onclick=()=>{prefs=layout();save();};
  get('ccOverview').onclick=()=>{closeMobile();get('showDashboard').click();};
  get('ccMap').onclick=()=>{closeMobile();get('mapViews').click();};
  get('ccLicense').onclick=()=>get('licenseOpen').click();
  render();center.hidden=false;
  for(const event of ['nw-health-render','nw-situation','visibilitychange'])document.addEventListener(event,refresh);
  new MutationObserver(refresh).observe(get('specialistFilter'),{subtree:true,childList:true});
  get('bulletinDialog').addEventListener('close',refresh);
  setInterval(refresh,15000);
})(globalThis);
