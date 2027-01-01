import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('NW-URS-057 staging release only publishes approved files with constrained script execution',t=>{
  const dir=mkdtempSync(join(tmpdir(),'nw-release-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const out=join(dir,'site');
  execFileSync(process.execPath,['tools/build-staging.mjs',out]);
  const read=file=>readFileSync(join(out,file),'utf8');
  const files=readdirSync(out,{recursive:true,withFileTypes:true}).filter(x=>x.isFile())
    .map(x=>join(x.parentPath,x.name).slice(out.length+1)).sort();
  const approved=readFileSync('tools/staging-assets.txt','utf8').trim().split(/\r?\n/);
  assert.deepEqual(files,[...approved,'version.json','_headers'].sort());
  assert(!files.some(f=>/^(tools|tests|cloudflare|docs|\.github)\/|\.env|\.pem|package-lock/.test(f)));
  const headers=read('_headers');
  assert.match(headers,/Referrer-Policy: strict-origin/);
  const scripts=headers.match(/script-src ([^;]+)/)[1];
  assert.doesNotMatch(scripts,/unsafe|https:|data:|\*/);
  assert.match(headers,/script-src-attr 'none'/);
  for(const file of files.filter(x=>x.endsWith('.html'))){
    for(const [,body] of read(file).matchAll(/<script>([\s\S]*?)<\/script>/gi)){
      const hash=createHash('sha256').update(body.replace(/\r\n?/g,'\n')).digest('base64');
      assert(scripts.includes("'sha256-"+hash+"'"));
    }
  }
  const sw=read('sw.js');
  assert.match(sw,/registration\.unregister/);
  assert.doesNotMatch(sw,/cache\.put|caches\.open|addAll|importScripts/);
  assert.doesNotMatch(read('index.html'),/serviceWorker\.register/);
  for(const [,src] of read('index.html').matchAll(/<script src="([^"]+)"/g))assert(files.includes(src.split('?')[0]),src);
});
test('staging tooling is pinned with registry integrity checks and checkout credentials disabled',()=>{
  const workflow=readFileSync('.github/workflows/staging-ui.yml','utf8');
  assert.match(workflow,/persist-credentials: false/);
  assert.match(workflow,/npm ci .*--ignore-scripts/);
  for(const [,ref] of workflow.matchAll(/uses: actions\/[^@]+@(\S+)/g))assert.match(ref,/^[a-f0-9]{40}$/);
  const lock=JSON.parse(readFileSync('tools/staging-cli/package-lock.json','utf8'));
  for(const [name,pkg] of Object.entries(lock.packages)){
    if(!name)continue;
    assert.equal(new URL(pkg.resolved).origin,'https://registry.npmjs.org');
    assert.match(pkg.integrity,/^sha512-/);
  }
});
