import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// NW-URS-048. Inspect the built site, including the offline shell, without a network request.
test('OpenSky pause excludes the sample and manual collector',()=>{
  for(const path of ['staging/opensky.json','tools/opensky-staging.mjs'])
    assert.equal(existsSync(path),false,path);
  for(const file of readdirSync('.github/workflows')){
    assert.doesNotMatch(readFileSync(join('.github/workflows',file),'utf8'),/opensky-network\.org|opensky-staging\.mjs/i);
  }
});

test('staging distribution contains no OpenSky card, report, endpoints or scripts',t=>{
  const dir=mkdtempSync(join(tmpdir(),'nw-pause-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const site=join(dir,'site');
  execFileSync(process.execPath,['tools/build-staging.mjs',site]);
  for(const entry of readdirSync(site,{recursive:true,withFileTypes:true})){
    if(!entry.isFile()||entry.name.endsWith('.png'))continue;
    const path=join(entry.parentPath,entry.name);
    let source=readFileSync(path,'utf8');
    // NW-URS-061 allows exactly one paused inventory label, never a data path.
    if(path===join(site,'staging-sources.js')){
      const label="id:'sky',name:'OpenSky Network',group:'Aviation',policy:'Paused',access:'none'";
      assert.ok(source.includes(label));
      source=source.replace(label,'');
    }
    assert.ok(!/opensky|distinct aircraft with usable positions at sample time/i.test(entry.name+source),path);
  }
  const html=readFileSync(join(site,'index.html'),'utf8');
  assert.match(html,/id="adsbStagingCard"/);
  assert.match(html,/id="adsbGeoCard"/);
  assert.match(readFileSync(join(site,'sw.js'),'utf8'),/const CACHE="nordicwatch-staging-/);
});
