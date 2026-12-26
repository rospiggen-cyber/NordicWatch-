const assert=require('node:assert/strict');
const {Miniflare,Response,convertV4MiniflareOptions}=require('miniflare');
const config=require('../cloudflare/evidence-staging.json');
const calls=[];
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
  name:'evidence',modules:true,scriptPath:'cloudflare/evidence-staging.mjs',compatibilityDate:config.compatibility_date,
  durableObjects:{INDEX:{className:'EvidenceIndex',useSQLite:true}},
  outboundService:async req=>{
    calls.push(new URL(req.url).hostname);
    assert.equal(req.headers.get('cookie'),null);
    // Synthetic replay in Finnish, not an actual Yle article.
    if(req.url.startsWith('https://yle.fi/'))return new Response('<rss><channel><item><title>Suomessa havaittu risteilyohjus tuhottiin</title><link>https://yle.fi/a/123</link><pubDate>'+new Date(Date.now()-60000).toUTCString()+'</pubDate></item></channel></rss>',{headers:{'content-type':'application/rss+xml'}});
    if(req.url.startsWith('https://ec.europa.eu/'))return new Response(null,{status:429});
    return Response.json({dokumentlista:{dokument:[{doktyp:'fr',dok_id:'HE111',titel:'GNSS',publicerad:'2025-01-01'}]}});
  }
}]}));
(async()=>{
 try{
   const read=async(path='/publications')=>(await mf.dispatchFetch('https://localhost'+path)).json();
   let data=await read();
   for(let i=0;i<35&&!data.regionalDaily?.length;i++){
     await new Promise(resolve=>setTimeout(resolve,200));data=await read();
   }
   assert.equal(data.sources.se.rows.length,1);
   assert.equal(data.sources.eu.status,'RATE_LIMITED');
   assert.equal((await read('/health')).sources.se.rows,undefined);
   await Promise.all([read(),read(),read()]);
   assert.deepEqual(data.regional.FIN.rows[0].tags,['Defence']);
   assert.equal(data.regional.FIN.rows[0].title,undefined);
   assert.equal(data.regionalDaily[0].counts.FIN.strategic,1);
   assert.equal((await read('/health')).regional.FIN.rows,undefined);
   const {press}=await import('../cloudflare/evidence-staging.mjs');
   assert.deepEqual(calls.sort(),['data.riksdagen.se','data.riksdagen.se','data.stortinget.no','ec.europa.eu','www.consilium.europa.eu',...Object.values(press).map(url=>new URL(url).hostname)].sort());
   console.log('Isolated SQLite alarm, partial outage and cache reads passed');
 }finally{await mf.dispose();}
})();
