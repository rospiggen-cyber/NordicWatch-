import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('NW-URS-050 map controls and offline assets belong to the staging build only',t=>{
  const dir=mkdtempSync(join(tmpdir(),'nw-map-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const site=join(dir,'site');
  execFileSync(process.execPath,['tools/build-staging.mjs',site]);
  const read=file=>readFileSync(join(site,file),'utf8');
  for(const path of ['index.html','sw.js'])assert.doesNotMatch(readFileSync(path,'utf8'),/staging-map\.js|id="mapDock"/);
  const html=read('index.html');
  for(const id of ['mapDock','viewDialog','mapViews','mapLegend','mobileIntel','nwHealth']){
    assert.equal(html.split('id="'+id+'"').length,2,id);
  }
  assert.match(html,/src="staging-map\.js"/);
  assert.match(read('sw.js'),/APP_SHELL.push\([^)]*staging-map\.js/);
  assert.doesNotMatch(read('staging-map.js'),/\bfetch\(|XMLHttpRequest|navigator\.geolocation/);
});
