// Use the same pinned workerd runtime as the staging CLI. No external traffic.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {Miniflare,Response,convertV4MiniflareOptions}=require('miniflare');
const config=JSON.parse(fs.readFileSync('cloudflare/ais-staging.json'));
const calls=[];
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
  name:'ais',modules:true,scriptPath:'cloudflare/ais-staging.mjs',compatibilityDate:config.compatibility_date,
  durableObjects:{PILOT:{className:'Pilot',useSQLite:true}},
  outboundService:async req=>{
    const route=new URL(req.url).pathname.split('/').pop();
    assert.equal(req.url,'https://meri.digitraffic.fi/api/ais/v1/'+route);
    assert(['vessels','locations'].includes(route));
    assert.match(req.headers.get('Digitraffic-User'),/NordicWatch/);
    calls.push(route);
    const mmsi=230000001,at=Date.now()-60000;
    return Response.json(route==='locations'?{type:'FeatureCollection',features:[
      {mmsi,geometry:{type:'Point',coordinates:[22,60]},properties:{timestampExternal:at}}
    ]}:[{mmsi,shipType:70,timestamp:at}]);
  }
}]}));
(async()=>{
 try{
   const read=async()=>await (await mf.dispatchFetch('https://localhost/ais')).json();
   if(process.env.NW_CRON_FIRST){
     const worker=await mf.getWorker('ais');
     await worker.scheduled({cron:'*/10 * * * *',scheduledTime:Date.now()});
     assert.deepEqual(calls,['locations','vessels']);
   }
   let data=await read();
   for(let i=0;i<30&&['STARTING','UPDATING'].includes(data.status);i++){
     await new Promise(resolve=>setTimeout(resolve,300));data=await read();
   }
   assert.equal(data.status,'AVAILABLE');
   assert.equal(data.sample.rows.length,1);
   assert.deepEqual(data.sample.regionalV1,[0,0,0,0,0,1,0]);
   assert.deepEqual(data.history[0].regionalV1,data.sample.regionalV1);
   assert.equal(data.baseline.hours,1);
   assert.deepEqual(data.baseline.points,[{at:data.sample.at,bins:data.sample.regionalV1}]);
   const health=await (await mf.dispatchFetch('https://localhost/health')).json();
   assert.equal(health.baseline.last,data.sample.at);
   assert.equal(health.baseline.points,undefined);
   await Promise.all([read(),read(),read()]);
   assert.deepEqual(calls,['locations','vessels']);
   console.log('AIS runtime, shared cache and isolated outbound fixture passed');
 }finally{await mf.dispose();}
})();
