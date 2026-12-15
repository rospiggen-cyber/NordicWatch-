// Display-only controls for the staging bundle. No additional feed requests.
(()=>{
  'use strict';
  const byId=id=>document.getElementById(id);
  // Preserve the original navigation when map initialization was interrupted.
  if(!byId('map')?.classList.contains('leaflet-container')||
      !byId('layersPanel')?.classList.contains('staging-ux')||!window.ResizeObserver)return;
  const mobile=matchMedia('(max-width:850px)');
  const wrap=document.querySelector('.mapwrap'),dock=byId('mapDock');
  const intel=byId('mobileIntel'),reports=byId('showReports'),actions=document.querySelector('.brief-actions');
  const dialog=byId('viewDialog');
  const button=(label,fn)=>{
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.onclick=fn;return b;
  };
  actions.id='reportActions';
  intel.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 13h5l3-9 4 16 3-7h5"/></svg>Intel';
  intel.setAttribute('aria-label','Intel · Source Health, situations and news');
  dock.append(intel);
  const tools=document.createElement('div'),note=document.createElement('div');
  tools.id='mapTools';note.id='mapNote';
  note.textContent='STAGING · Test data & cached ADS-B · Partial coverage';
  wrap.append(tools,note);
  const tileStatus=document.createElement('div');
  tileStatus.id='tileStatus';tileStatus.hidden=true;tileStatus.setAttribute('role','status');
  wrap.append(tileStatus);
  // Only warn for failed tiles still present in the rendered map.
  function checkTiles(){
    const tiles=[...byId('map').querySelectorAll('img.leaflet-tile')];
    const missing=tiles.filter(tile=>tile.complete&&!tile.naturalWidth).length;
    tileStatus.hidden=missing===0;
    tileStatus.textContent=missing===0?'':missing===tiles.length?'Basemap unavailable · overlays only':'Some basemap tiles unavailable';
  }
  let checkFrame;
  function queueCheck(){
    if(!checkFrame)checkFrame=requestAnimationFrame(()=>{checkFrame=null;checkTiles();});
  }
  map.eachLayer(layer=>{
    if(layer instanceof L.TileLayer)layer.on('load tileerror tileunload',queueCheck);
  });
  checkTiles();
  const full=button('',()=>focusMode(!document.body.classList.contains('nw-focus')));
  full.id='mapExpand';tools.append(full);
  function focusMode(active){
    document.body.classList.toggle('nw-focus',active);
    const label=active?'Exit full map':'Full map';
    full.setAttribute('aria-label',label);full.title=label;
    full.setAttribute('aria-pressed',String(active));
    full.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(active?
      'M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6':'M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6')+'"/></svg>';
    for(const el of document.querySelectorAll('body>header,body>.toolbar,#mobileIntelPanel'))el.inert=active;
    requestAnimationFrame(()=>map.invalidateSize({animate:false}));
  }
  function showReports(open){
    actions.classList.toggle('show-reports',open);
    reports.setAttribute('aria-expanded',String(open));
    if(open)actions.querySelector('button').focus({preventScroll:true});
  }
  reports.onclick=()=>showReports(!actions.classList.contains('show-reports'));
  actions.addEventListener('click',e=>{if(e.target.closest('button,a'))showReports(false);});
  document.addEventListener('pointerdown',e=>{
    if(!actions.contains(e.target)&&!reports.contains(e.target))showReports(false);
  });
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||dialog.open)return;
    if(actions.classList.contains('show-reports')){showReports(false);reports.focus();}
    else if(document.body.classList.contains('nw-focus')){focusMode(false);full.focus();}
  });
  function layout(){
    showReports(false);
    if(mobile.matches)document.body.append(dock);else wrap.append(dock);
    map.invalidateSize({animate:false});
  }
  const sheetHead=document.querySelector('.mobile-sheet-head');
  let drag;
  sheetHead.addEventListener('touchstart',e=>{
    drag=e.touches.length===1&&!e.target.closest('button')?e.touches[0]:null;
    if(drag)e.preventDefault();
  },{passive:false});
  sheetHead.addEventListener('touchcancel',()=>{drag=null;});
  sheetHead.addEventListener('touchend',e=>{
    const end=e.changedTouches[0];
    if(!drag||end.identifier!==drag.identifier)return;
    if(end.clientY-drag.clientY>65&&Math.abs(end.clientX-drag.clientX)<50)byId('mobileIntelClose').click();
    drag=null;
  });
  document.body.classList.add('nw-layout');
  focusMode(false);layout();mobile.addEventListener('change',layout);
  new ResizeObserver(()=>map.invalidateSize({animate:false})).observe(wrap);
  const legend=byId('semanticLegend').cloneNode(true);
  legend.removeAttribute('id');legend.hidden=false;byId('legendPane').prepend(legend);
  function openView(isLegend){
    byId('viewTitle').textContent=isLegend?'Map legend':'Map views';
    byId('viewPane').hidden=isLegend;byId('legendPane').hidden=!isLegend;
    syncAlpha();dialog.showModal();dialog.scrollTop=0;
  }
  byId('mapLegend').onclick=()=>openView(true);
  byId('mapViews').onclick=()=>openView(false);
  byId('closeView').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});

  const storageKey='nw.staging.views.v1';
  const message=byId('viewMessage');
  let saved=[];
  try{
    const parsed=JSON.parse(NordicWatchStorage.getItem(storageKey));
    if(Array.isArray(parsed))saved=parsed.filter(v=>typeof v?.name==='string'&&v.name.trim()&&v.name.length<=32&&
      Number.isFinite(v.lat)&&Math.abs(v.lat)<=85.051129&&Number.isFinite(v.lng)&&Math.abs(v.lng)<=180&&
      Number.isInteger(v.zoom)&&v.zoom>=0&&v.zoom<=10).slice(0,6);
  }catch{/* Corrupt preferences cannot prevent map navigation. */}
  function go(lat,lng,zoom){
    dialog.close();map.setView([lat,lng],zoom,{animate:false});
  }
  byId('mapHome').onclick=()=>go(59.5,19,4);
  function list(){
    byId('savedViews').replaceChildren(...saved.map((v,i)=>{
      const row=document.createElement('div');row.className='view-row';
      const remove=button('Delete',()=>{saved.splice(i,1);persist('View deleted.');});
      remove.setAttribute('aria-label','Delete '+v.name);
      row.append(button(v.name,()=>go(v.lat,v.lng,v.zoom)),remove);return row;
    }));
    byId('saveView').disabled=saved.length>=6;
  }
  function persist(text){
    const stored=NordicWatchStorage.setItem(storageKey,JSON.stringify(saved));
    message.textContent=stored?text+' '+saved.length+' / 6 saved.':'Storage unavailable. Changes apply to this tab only.';
    list();
  }
  byId('viewForm').onsubmit=e=>{
    e.preventDefault();
    const name=byId('viewName').value.trim();
    if(!name||saved.some(v=>v.name.toLowerCase()===name.toLowerCase())){
      message.textContent='Choose a unique, non-empty name.';return;
    }
    if(saved.length>=6)return;
    const {lat,lng}=map.getCenter().wrap();
    saved.push({name,lat:Math.min(85.051129,Math.max(-85.051129,lat)),lng,zoom:map.getZoom()});
    byId('viewName').value='';persist('View saved.');
  };
  list();

  const select=byId('opacityLayer'),alpha=byId('mapAlpha'),levels=new Map();
  const inputs=[...document.querySelectorAll('#layersBody [data-l]:not(:disabled)')];
  for(const input of inputs){
    const key=input.dataset.l;
    select.add(new Option(input.parentElement.textContent.trim().replace(/\s+/g,' '),key));
    levels.set(key,100);
  }
  function syncAlpha(){
    const key=select.value;
    alpha.value=levels.get(key);
    byId('alphaValue').textContent=alpha.value+'%';
    byId('layerNote').textContent=(map.hasLayer(G[key])?'':'Layer off. Enable in Layers to see changes. ')+
      'Display only. Opacity does not indicate confidence.';
  }
  const initialOpacity=new WeakMap();
  function apply(layer,key){
    const el=layer.getElement?.();
    if(!el)return;
    if(!initialOpacity.has(el))initialOpacity.set(el,el.style.opacity);
    const original=initialOpacity.get(el);
    el.style.opacity=levels.get(key)===100?original:String(Number(original||1)*levels.get(key)/100);
  }
  select.onchange=syncAlpha;
  alpha.oninput=()=>{
    levels.set(select.value,Number(alpha.value));
    G[select.value].eachLayer(layer=>apply(layer,select.value));syncAlpha();
  };
  map.on('layeradd',({layer})=>{
    for(const [key,value] of levels)if(value!==100&&G[key].hasLayer(layer))apply(layer,key);
  });
})();
