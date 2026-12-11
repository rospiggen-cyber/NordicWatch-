/* NordicWatch ADS-B staging display. Opt-in via ?adsbStaging=1.
 * Display-only: no direct upstream calls, no keys, no changes to alert engine rules. */
(function(root,factory){
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.NordicWatchADSBStagingPanel=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const ROLES=["AWACS","TANKER","ISR","SIGINT","EW","ASW","MARITIME_PATROL","FIGHTER","TRANSPORT","HELICOPTER","OTHER"];
  const MAX_AGE_SECONDS=600;
  const SOURCE="adsb.lol";
  const readableRole=role=>({
    AWACS:"AWACS / AEW",TANKER:"Tanker",ISR:"ISR / SIGINT",
    SIGINT:"SIGINT",EW:"Electronic warfare",ASW:"Maritime patrol / ASW",
    MARITIME_PATROL:"Maritime patrol",FIGHTER:"Fighter",
    TRANSPORT:"Transport",HELICOPTER:"Helicopter",OTHER:"Other / role unknown"
  }[role]||role);
  function summarise(payload,classifier){
    if(!payload||payload.source!==SOURCE||payload.live!==false||
       payload.observation!=="DELAYED_CACHED_PUBLIC_ADSB"||
       !Array.isArray(payload.ac))throw new Error("Unverified staging ADS-B payload");
    const timestamp=Date.parse(payload.snapshotAt||"");
    const age=payload.snapshotAgeSeconds;
    if(!Number.isFinite(timestamp)||!Number.isFinite(age)||age<0||age>MAX_AGE_SECONDS)
      throw new Error("Staging ADS-B snapshot stale or undated");
    if(!classifier||typeof classifier.classifyAircraft!=="function")
      throw new Error("Central aircraft classifier unavailable");
    const categories={};
    const identitySet=new Set();
    let military=0,other=0;
    for(const a of payload.ac){
      if(!a||!Number.isFinite(Number(a.lat))||!Number.isFinite(Number(a.lon)))continue;
      const classification=classifier.classifyAircraft(a);
      if(classification.base==="MILITARY"){
        military++;
        const role=ROLES.includes(classification.role)?classification.role:"OTHER";
        categories[role]=(categories[role]||0)+1;
      }else other++;
      const identity=String(a.hex||a.r||a.flight||"").trim().toUpperCase();
      if(identity)identitySet.add(identity);
    }
    const roles=ROLES.filter(role=>categories[role]>0).map(role=>({
      role,label:readableRole(role),count:categories[role]
    }));
    return {
      snapshotAt:payload.snapshotAt, snapshotAgeSeconds:age,
      observed:payload.ac.length,military,nonMilitary:other,
      roles,identities:[...identitySet].sort(),source:SOURCE,
      coverage:"CACHED ADS-B · PARTIAL SENSOR COVERAGE"
    };
  }
  function changeSince(previous,current){
    if(!previous||previous.snapshotAt===current.snapshotAt)return null;
    const before=new Set(previous.identities),after=new Set(current.identities);
    return {
      countDelta:current.military-previous.military,
      newlyVisible:[...after].filter(id=>!before.has(id)).length,
      noLongerVisible:[...before].filter(id=>!after.has(id)).length
    };
  }
  function labelDelta(delta){
    if(!delta)return "Not yet measured";
    const n=delta.countDelta;
    return (n>0?"+":"")+n+" compared with prior distinct snapshot";
  }
  function createPanel(container,classifier){
    if(!container)throw new Error("Staging panel container unavailable");
    container.hidden=false;
    let last=null,lastChange=null;
    const state=container.querySelector("[data-adsb-stage-status]");
    const count=container.querySelector("[data-adsb-stage-count]");
    const roleList=container.querySelector("[data-adsb-stage-roles]");
    const time=container.querySelector("[data-adsb-stage-time]");
    const change=container.querySelector("[data-adsb-stage-delta]");
    function status(message){if(state)state.textContent=message;}
    status("Waiting for verified cached snapshot");
    return {
      render(payload){
        try {
          const next=summarise(payload,classifier);
          if(!last||last.snapshotAt!==next.snapshotAt){
            lastChange=changeSince(last,next);
            last=next;
          }
          status(next.coverage);
          if(count)count.textContent=String(next.military)+" military / "+String(next.observed)+" visible";
          if(time)time.textContent="Snapshot: "+new Date(next.snapshotAt).toLocaleString()+
            " · "+Math.round(next.snapshotAgeSeconds)+"s old";
          if(change)change.textContent="Visible count Δ: "+labelDelta(lastChange)+
            (lastChange?" · newly visible "+lastChange.newlyVisible+
            " / absent from next snapshot "+lastChange.noLongerVisible:"")+
            ". ADS-B changes are not confirmed takeoffs or landings.";
          if(roleList)roleList.textContent=next.roles.length?
            next.roles.map(item=>item.label+": "+item.count).join(" · "):
            "No positively classified military aircraft currently visible.";
          return next;
        }catch(error){this.failure(error);return null;}
      },
      failure(error){
        status("UNAVAILABLE / DEGRADED · No current verified snapshot");
        if(time)time.textContent="Source health: "+String(error?.message||"unknown issue");
        if(count)count.textContent="—";
        if(change)change.textContent="Change detection unavailable; no inference of quiet conditions.";
        if(roleList)roleList.textContent="No verified current observation.";
      }
    };
  }
  return Object.freeze({summarise,changeSince,createPanel});
});
