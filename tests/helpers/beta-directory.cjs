module.exports=TesterDirectory=>{
  const storage=new Map();
  storage.put=(k,v)=>storage.set(k,structuredClone(v));
  storage.transaction=async fn=>fn(storage);
  const obj=new TesterDirectory({storage});
  return {idFromName:s=>s,get:()=>({fetch:(url,opts)=>obj.fetch(new Request(url,opts))})};
};
