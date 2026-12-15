import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize,card} from '../tools/opensky-staging.mjs';

const time=1800000000, now=time*1000;
const row=['ab1234','TEST123',null,time-5,time,18,59.5];
const check=(states,headers={},status=200,extra={})=>summarize({data:{time,states,...extra},status,headers:new Headers(headers)},now);

test('OpenSky staging fixture counts distinct valid positions only and omits identifiers',()=>{
  const r=check([row,row,[...row.slice(0,5),18,62],null],{'x-rate-limit-remaining':'398'});
  assert.equal(r.state,'INCOMPLETE');
  assert.equal(r.positions,1);
  assert.equal(r.excluded,3);
  assert.equal(r.remaining,398);
  assert.doesNotMatch(JSON.stringify(r)+card(r),/ab1234|TEST123|59\.5/);
  assert.match(card(r),/Historical test only/);
});
test('unknown, invalid, stale and flagged responses cannot become a verified zero',()=>{
  for(const r of [check(null),check([{}]),check([],{},503),check([],{},200,{time:time-601}),check([],{},200,{mock:true})]){
    assert.equal(r.positions,null);
    assert.match(card(r),/No verified count/);
  }
  assert.equal(check([]).positions,0);
  assert.equal(check([]).remaining,null);
});
test('OpenSky credit warnings and 429 deadlines are independent of ADSB.lol',()=>{
  assert.match(card(check([],{'x-rate-limit-remaining':'120'})),/low balance/);
  assert.equal(check([],{'x-rate-limit-remaining':'40'}).notBefore,now+86400000);
  assert.equal(check([],{},429).notBefore,now+86400000);
  assert.equal(check([],{'x-rate-limit-retry-after-seconds':'1800','retry-after':'1200'},429).notBefore,now+1800000);
  assert.equal(check([],{'retry-after':new Date(now+7200000).toUTCString()},429).notBefore,now+7200000);
  assert.equal(check([],{'x-rate-limit-remaining':'0','x-rate-limit-retry-after-seconds':'172800'},429).notBefore,now+172800000);
  assert.throws(()=>card({...check([]),remaining:'<script>'}));
});
