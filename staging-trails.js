// Display-only, short-lived observations from the existing verified staging reader.
(()=>{
  if(!document.getElementById('map')?.classList.contains('leaflet-container'))return;
  const toggle=document.querySelector('[data-l="trails"]');
  const labels=document.getElementById('patternLabels');
  const period=document.getElementById('trailWindow');
  const info=document.createElement('small');
  info.id='trailNote';
  info.setAttribute('role','status');
  info.style.cssText='display:block;color:#aac7d9;line-height:1.45;margin:4px 0 10px';
  period.parentElement.after(info);
  period.replaceChildren(new Option('Off','0'),new Option('10 min','10'));
  const samples=new Map();
  let last=0,visible=new Set();
  function clear(){
    samples.clear();
    last=0;
    G.trails.clearLayers();
  }
  function draw(){
    const now=Date.now();
    G.trails.clearLayers();
    let lines=0,shown=0;
    for(const [id,points] of samples){
      const valid=points.filter(p=>now-p.at<=600000&&p.at<=now);
      if(!valid.length){samples.delete(id);continue;}
      samples.set(id,valid);
      if(!toggle.checked||!map.hasLayer(G.military)||!visible.has(id)||valid.length<2)continue;
      const a=valid[0],b=valid.at(-1);
      const changed=valid.some(p=>p.lat!==a.lat||p.lng!==a.lng);
      const style={color:'#80eafa',weight:2,interactive:false};
      if(changed)L.polyline(valid,{...style,dashArray:'4 6'}).addTo(G.trails);
      for(const p of valid.slice(0,-1))L.circleMarker(p,{...style,radius:4}).addTo(G.trails);
      if(labels.checked&&shown<8){
        const span=Math.round((b.at-a.at)/1000);
        const text=(changed?'Position changed':'Same reported position')+' · '+valid.length+' fixes / '+span+' s';
        L.tooltip({permanent:true,interactive:false,direction:'right',offset:[14,0],className:'trail-label'})
          .setLatLng(b).setContent(text).addTo(G.trails);
        shown++;
      }
      lines++;
    }
    const note=!toggle.checked?'This tab only · up to 10 min. Enable to start.':
      !map.hasLayer(G.military)?'Enable the aircraft layer to see trails.':
      !samples.size?'Waiting for fresh ADS-B positions. Coverage unknown.':
      !lines?'Waiting for two distinct updates for the same visible aircraft. Usually 5–10 min.':
      'ADSB.lol · '+lines+(lines===1?' trail. ':' trails. ')+'Dashes connect samples. Actual route unknown.'+
      (labels.checked?' Labels describe observed changes only.':'');
    if(info.textContent!==note)info.textContent=note;
  }
  function receive(snapshot,aircraft){
    if(!toggle.checked||!snapshot){clear();draw();return;}
    const at=Date.parse(snapshot.snapshotAt),now=Date.now();
    if(!Number.isFinite(at)||at>now||now-at>600000){clear();draw();return;}
    if(at<=last){draw();return;}
    if(at-last>600000)clear();
    last=at;
    const current=new Set();
    for(const a of aircraft){
      if(typeof a.hex!=='string'||!/^[a-f0-9]{6}$/i.test(a.hex)||!Number.isFinite(a.seen_pos)||a.seen_pos<0||a.seen_pos>600)continue;
      const id=a.hex.toLowerCase();
      const time=at-Math.max(0,a.seen_pos-snapshot.snapshotAgeSeconds)*1000;
      if(current.has(id)||now-time>600000)continue;
      current.add(id);
      const row=samples.get(id)||[];
      if(!row.length||time>row.at(-1).at)row.push({lat:+a.lat,lng:+a.lon,at:time});
      samples.set(id,row.slice(-3));
    }
    for(const id of samples.keys())if(!current.has(id))samples.delete(id);
    draw();
  }
  function enable(on){
    toggle.checked=on;
    period.value=on?'10':'0';
    if(on)G.trails.addTo(map);
    else{labels.checked=false;clear();map.removeLayer(G.trails);}
    receive(window.NWAirSummary?{snapshotAt:new Date(window.NWAirSummary.at).toISOString(),snapshotAgeSeconds:window.NWAirSummary.age}:null,rawAircraft);
  }
  toggle.onchange=()=>enable(toggle.checked);
  labels.onchange=()=>labels.checked?enable(true):draw();
  period.onchange=()=>enable(period.value!=='0');
  window.NWSessionTrails={receive,filter(rows){visible=new Set(rows.map(aircraftHex));draw();}};
  map.on('layeradd layerremove',e=>{if(e.layer===G.military)draw();});
  window.addEventListener('pagehide',clear);
  setInterval(()=>{
    if([...samples.values()].some(row=>Date.now()-row[0].at>600000))draw();
  },1000);
  draw();
})();
