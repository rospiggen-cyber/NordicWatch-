// Offline verification only: never calls Cloudflare, creates ledgers or executes remote DDL.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../cloudflare/public-beta');
const schemaQuery="SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name<>'d1_migrations' ORDER BY type,name";
const ledgerExistsQuery="SELECT count(*) AS present FROM sqlite_master WHERE type='table' AND name='d1_migrations'";
const ledgerQuery='SELECT name FROM d1_migrations ORDER BY id';
const quote=s=>'"'+s.replaceAll('"','""')+'"';
export function expected(kind){
 if(!['beta','identity'].includes(kind))throw Error('Use beta or identity only');
 const dir=join(root,kind==='beta'?'migrations':'identity-migrations');
 const files=readdirSync(dir).filter(x=>/^\d{4}_.+\.sql$/.test(x)).sort();
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('PRAGMA foreign_keys=ON');
  for(const name of files)db.exec(readFileSync(join(dir,name),'utf8'));
  const schema=db.prepare(schemaQuery).all();
  const countTerms=schema.filter(x=>x.type==='table').map(x=>"SELECT '"+x.name+"' AS table_name,count(*) AS rows FROM "+quote(x.name));
  // D1 rejected a long compound SELECT during live inventory. Keep each batch short.
  const countsQuery=[];for(let i=0;i<countTerms.length;i+=5)countsQuery.push(countTerms.slice(i,i+5).join(' UNION ALL '));
  const counts=countsQuery.flatMap(q=>db.prepare(q).all());
  const settingsQuery=kind==='beta'?'SELECT singleton,signup_open,signup_cap,enrolled,version,updated_at,actor_id IS NULL AS actor_absent,reason IS NULL AS reason_absent FROM beta_settings':null;
  const settings=settingsQuery?db.prepare(settingsQuery).all():null;
  return {files,schema,counts,settings,queries:{schema:schemaQuery,ledgerExists:ledgerExistsQuery,ledger:ledgerQuery,counts:countsQuery,settings:settingsQuery}};
 }finally{db.close()}
}
const keys=(obj)=>Object.keys(obj).sort();
function normalizeRows(rows,columns,sortKey){
 if(!Array.isArray(rows)||rows.some(row=>!row||Array.isArray(row)||JSON.stringify(keys(row))!==JSON.stringify([...columns].sort())))throw Error('Unexpected result row format');
 const result=rows.map(row=>Object.fromEntries(columns.map(k=>[k,row[k]])));
 return sortKey?result.sort((a,b)=>String(a[sortKey]).localeCompare(String(b[sortKey]))):result;
}
export function verify(kind,evidence,mode){
 if(!['blank','initialized','migrated'].includes(mode))throw Error('Specify blank, initialized or migrated');
 const exp=expected(kind), checks=[];
 const eq=(name,got,want)=>checks.push({name,passed:JSON.stringify(got)===JSON.stringify(want)});
 if(!evidence||JSON.stringify(keys(evidence))!==JSON.stringify(['schema','ledgerExists','ledger','counts','settings'].sort()))throw Error('Require the five documented query results only');
 const schema=normalizeRows(evidence.schema,['type','name','tbl_name','sql'],'name');
 eq('Exact reviewed schema definitions',schema,mode==='blank'?[]:normalizeRows(exp.schema,['type','name','tbl_name','sql'],'name'));
 eq('Ledger table presence',normalizeRows(evidence.ledgerExists,['present']),[{present:mode==='migrated'?1:0}]);
 eq('Migration names and order',normalizeRows(evidence.ledger,['name']),mode==='migrated'?exp.files.map(name=>({name})):[]);
 eq('Initial row counts',normalizeRows(evidence.counts,['table_name','rows'],'table_name'),mode==='blank'?[]:normalizeRows(exp.counts,['table_name','rows'],'table_name'));
 eq('Closed initial settings',evidence.settings===null?null:normalizeRows(evidence.settings,['singleton','signup_open','signup_cap','enrolled','version','updated_at','actor_absent','reason_absent']),mode==='blank'||kind==='identity'?null:normalizeRows(exp.settings,['singleton','signup_open','signup_cap','enrolled','version','updated_at','actor_absent','reason_absent']));
 const passed=checks.every(x=>x.passed);
 return {scope:'offline comparison of operator-supplied SQL results; not provider authentication',database:kind,mode,passed,checks,disposition:passed?(mode==='migrated'?'MIGRATION_EVIDENCE_MATCH_REVIEW_REQUIRED':mode==='blank'?'BLANK_EVIDENCE_MATCH_REVIEW_REQUIRED':'UNTRACKED_SCHEMA_HOLD'):'HOLD'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [cmd,kind,mode,path]=process.argv.slice(2);
 if(cmd==='queries')console.log(JSON.stringify(expected(kind).queries,null,2));
 else if(cmd==='verify'&&path){const r=verify(kind,JSON.parse(readFileSync(path,'utf8')),mode);console.log(JSON.stringify(r,null,2));if(!r.passed||mode==='initialized')process.exitCode=1}
 else throw Error('Usage: queries beta|identity OR verify beta|identity blank|initialized|migrated restricted-evidence.json');
}
