const name='nordicwatch-eu-coming-soon',pattern='nordicwatch.eu/*'
async function api(path,body){
 const res=await fetch('https://api.cloudflare.com/client/v4/zones'+path,{
 headers:{Authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
 method:body?'POST':'GET',body:body&&JSON.stringify(body)})
 const data=await res.json()
 if(!data.success)throw Error('Cloudflare '+res.status+' '+data.errors.map(e=>e.code))
 return data.result
}
const zones=await api('?name=nordicwatch.eu')
if(zones.length!==1||zones[0].status!=='active'||zones[0].account.id!==process.env.CLOUDFLARE_ACCOUNT_ID)throw Error('Check zone access')
const path='/'+zones[0].id+'/workers/routes'
const routes=await api(path)
if(routes.some(r=>r.pattern===pattern&&r.script===name))process.exit(0)
if(routes.some(r=>r.pattern.includes('nordicwatch.eu/')&&!r.pattern.includes('.nordicwatch.eu/')))throw Error('Check existing routes')
await api(path,{pattern,script:name})
