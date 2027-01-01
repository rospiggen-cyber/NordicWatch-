import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import api from '../staging-news.js';
const snapshot=JSON.parse(readFileSync('data/staging-bulletins.json','utf8'));
const now=Date.parse('2026-12-16T12:00Z');
const empty={topic:'',source:'',days:0,query:''};
test('dated publications preserve source, link, precision and matching evidence',()=>{
 const {rows}=api.parse(snapshot,now);
 assert.equal(api.describe(snapshot,now).state,'Dated snapshot');
 assert.equal(api.describe(snapshot,now+2*86400000).state,'Archive only');
 assert.equal(api.describe(null,now).state,'Unavailable');
 assert.equal(rows.length,11);
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 for(const r of rows){
   assert.ok(r.title.includes(r.match));
   assert.ok(r.url.startsWith(r.source==='se'?'https://data.riksdagen.se/dokument/':'https://ec.europa.eu/commission/presscorner/detail/en/'));
   assert.ok(r.source!=='se'||r.date.length===10);
   assert.equal(r.score,undefined);
 }
 assert.equal(api.filter(rows,{...empty,topic:'energy',source:'se',days:3}).length,2);
 assert.equal(api.filter(rows,{...empty,query:'BALTIC'}).length,1);
 assert.equal(api.filter(api.parse(snapshot,now+31*86400000).rows,{...empty,days:30}).length,0);
});
test('reject test flags, duplicate records, future dates and untrusted links',()=>{
 const r=snapshot.items[0];
 const items=[r,r,...[{fixture:true},{test:true},{mock:true},{source:'constructor'},{id:'//untrusted.example'}, {title:'<b>kraftverk</b>'},{date:'2026-12-17'},{date:'2026-02-31'}].map((x,i)=>({...r,id:'HE119'+i,...x}))];
 const {rows}=api.parse({...snapshot,items},now);
 assert.equal(rows.length,1);
 assert.equal(api.parse({...snapshot,demo:true},now).rows.length,0);
 assert.equal(api.parse(snapshot,now-86400000).rows.length,0);
 assert.equal(api.parse(null,now).rows.length,0);
});
test('reading list separates followed, read and revised documents',()=>{
 const {rows}=api.parse(snapshot,now);
 const energy=rows.filter(r=>r.topic==='energy');
 const prefs=api.preferences({follow:['energy','bad'],read:[api.revision(energy[0]),{},'not-an-id']});
 assert.deepEqual([...prefs.follow],['energy']);
 assert.equal(prefs.read.size,1);
 assert.deepEqual(api.readingList(rows,prefs,'watch'),energy);
 assert.deepEqual(api.readingList(rows,prefs,'inbox'),energy.slice(1));
 assert.equal(api.readingList(rows,prefs,'unread').length,rows.length-1);
 assert.equal(api.readingList([{...energy[0],date:'2027-01-01'}],prefs,'read').length,0);
 assert.equal(api.preferences({read:'bad'}).read.size,0);
});
test('reading brief respects follows, document age, credit and unknown coverage',()=>{
 const prefs=api.preferences({follow:['energy']});
 const model=api.digest(api.describe(snapshot,now),prefs,now);
 assert.equal(model.unread.length,3);
 assert.deepEqual(model.publishers.map(p=>p.count),[8,3]);
 const output=api.briefText(model,now);
 assert.match(output,/The Swedish Parliament/);
 assert.doesNotMatch(output,/presscorner\/detail/);
 assert.ok(model.followed.every(r=>output.includes(r.url)&&output.includes(r.title)));
 const partial={...snapshot,items:snapshot.items.filter(r=>r.source==='eu')};
 const missing=api.digest(api.describe(partial,now),prefs,now);
 assert.equal(missing.state,'Partial snapshot');
 assert.equal(missing.publishers[0].status,'Coverage unknown');
 assert.equal(api.briefText(missing,now),'');
 const later=Date.parse(snapshot.sources.se)+2*86400000+1;
 const mixed=api.digest(api.describe(snapshot,later),prefs,later);
 assert.deepEqual(mixed.publishers.map(p=>p.status),['Archive only','Dated selection']);
 assert.match(api.briefText(mixed,later),/Archive only/);
});
