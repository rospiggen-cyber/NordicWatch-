// One manual anonymous OpenSky test. No raw flight data crosses the report boundary.
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,renameSync,openSync,closeSync,unlinkSync} from "node:fs";
import {pathToFileURL} from "node:url";

const source="OpenSky Network";
const endpoint="https://opensky-network.org/api/states/all?lamin=59&lomin=17&lamax=60&lomax=19";
const day=86400000;
const reportFile="staging/opensky.json";
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const seconds=value=>/^\d{1,10}$/.test(value)?Number(value):null;
const statuses=["OK","INCOMPLETE","UNAVAILABLE","RATE_LIMITED","INVALID","STALE"];

export function summarize({status,headers,data},now){
  const remaining=seconds(headers.get("x-rate-limit-remaining"));
  const retry=headers.get("retry-after");
  const wait=seconds(headers.get("x-rate-limit-retry-after-seconds"));
  const parsedDate=/GMT$/i.test(retry)?Date.parse(retry):NaN;
  const delay=Math.max(wait*1000,seconds(retry)*1000,Number.isFinite(parsedDate)?parsedDate-now:0);
  const pause=Math.max(300000,delay,status===429&&!delay?day:0,remaining!==null&&remaining<=40?day:0);
  const report={source,checkedAt:now,http:status,remaining,notBefore:now+pause,
    state:"UNAVAILABLE",snapshotAt:null,positions:null,excluded:null};
  if(status===429)return {...report,state:"RATE_LIMITED"};
  if(status!==200)return report;
  if(!natural(data?.time)||!Array.isArray(data.states)||data.error||data.mock||data.synthetic||data.demo||data.test)
    return {...report,state:"INVALID"};
  const snapshotAt=data.time*1000;
  if(snapshotAt>now+30000||now-snapshotAt>600000)return {...report,state:"STALE"};
  const ids=new Set();
  for(const row of data.states){
    if(!Array.isArray(row))continue;
    const [hex,,,time,,lon,lat]=row;
    if(typeof hex!=="string"||!/^[a-f0-9]{6}$/i.test(hex)||!natural(time)||time>data.time||now-time*1000>600000||
      !Number.isFinite(lat)||!Number.isFinite(lon)||lat<59||lat>60||lon<17||lon>19)continue;
    ids.add(hex.toLowerCase());
  }
  const excluded=data.states.length-ids.size;
  return {...report,snapshotAt,state:excluded?"INCOMPLETE":"OK",excluded,
    positions:excluded&&ids.size===0?null:ids.size};
}

export function card(r){
  if(r.source!==source||!statuses.includes(r.state)||!natural(r.checkedAt)||!natural(r.notBefore)||
    ![r.remaining,r.positions,r.excluded,r.snapshotAt,r.http].every(n=>n===null||natural(n)))throw Error("Invalid OpenSky report");
  const stamp=ms=>new Date(ms).toISOString().replace("T"," ").slice(0,19)+" UTC";
  const valid=r.http===200&&["OK","INCOMPLETE"].includes(r.state)&&r.snapshotAt!==null&&r.positions!==null;
  const volume=valid?r.positions+" distinct aircraft with usable positions at sample time":"No verified count for this test";
  const quota=r.remaining===null?"Balance unavailable":r.remaining+" credits remaining at check (anonymous IP)";
  const warning=r.remaining!==null&&r.remaining<=40?" · safety pause":r.remaining!==null&&r.remaining<=120?" · low balance":"";
  const retry=r.state==="RATE_LIMITED"||r.notBefore-r.checkedAt>300000?" · retry no earlier than "+stamp(r.notBefore):"";
  return `<section class="card" id="openSkyStaging" style="border-left:3px solid var(--accent)">
    <div class="eye">STAGING · SEPARATE API TEST</div>
    <h2><a href="https://opensky-network.org/" target="_blank" rel="noopener noreferrer" style="color:inherit">OpenSky Network</a></h2>
    <div class="meta">Stockholm area · all traffic · partial coverage</div>
    <p>${volume}</p>
    <div class="meta">Historical test only · ${stamp(r.snapshotAt??r.checkedAt)} · ${r.state} ${r.http?"HTTP "+r.http:""}${r.excluded?" · "+r.excluded+" excluded":""}</div>
    <p class="meta">${quota}${warning} · 1 credit per query · 400/day published allowance${retry}</p>
    <div class="meta">No live updates, military classification or threat assessment. Missing tracks do not establish inactivity.</div>
  </section>`;
}

function request(){
  const raw=execFileSync("curl",["-q","--silent","--show-error","--max-time","18","--max-filesize","2000000",
    "--include","--header","Accept: application/json",endpoint],{encoding:"utf8",maxBuffer:2200000});
  const parts=raw.split("\r\n\r\n"),body=parts.pop(),lines=parts.pop().split("\r\n");
  const status=Number(lines.shift().split(" ")[1]),headers=new Headers();
  for(const line of lines){
    const i=line.indexOf(":");
    if(i>0)headers.set(line.slice(0,i),line.slice(i+1).trim());
  }
  let data;
  if(status===200)try{data=JSON.parse(body)}catch{}
  return {status,headers,data};
}

function run(){
  if(process.argv[2]!=="--sample"||execFileSync("git",["branch","--show-current"],{encoding:"utf8"}).trim()!=="feature/adsb-staging-map-panel-20261211")
    throw Error("Manual staging test only");
  const lock=reportFile+".lock";
  closeSync(openSync(lock,"wx"));
  try{
    let previous;
    try{previous=JSON.parse(readFileSync(reportFile,"utf8"))}catch(e){if(e.code!=="ENOENT")throw e}
    if(previous){
      card(previous);
      if(Date.now()<previous.notBefore)throw Error("Waiting until "+new Date(previous.notBefore).toISOString());
    }
    let response;
    try{response=request()}catch{response={status:null,headers:new Headers()}}
    const result=summarize(response,Date.now());
    card(result);
    writeFileSync(reportFile+".tmp",JSON.stringify(result,null,2)+"\n");
    renameSync(reportFile+".tmp",reportFile);
    console.log(result);
  }finally{unlinkSync(lock)}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)run();
