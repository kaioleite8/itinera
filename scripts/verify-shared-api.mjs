import{testSession}from'./http-test-session.mjs';
const base=process.argv[2]||process.env.ITINERA_URL||'http://localhost:5174';
const session=await testSession(base);const authorizedFetch=(url,options={})=>fetch(url,{...options,headers:{...options.headers,Cookie:session.cookie}});
const id='qa_'+crypto.randomUUID().replaceAll('-','').slice(0,12);
const read=async()=>{const r=await authorizedFetch(base+'/api/trip');if(!r.ok)throw Error('Read '+r.status);return r.json();};
const before=await read();
if(before.state.settings.budgetCurrency!=='EUR')throw Error('Budget migration missing');
const value={id,label:'Verificação temporária de sincronização',done:false,city:'general',date:'',note:'Item criado e removido na mesma verificação.'};
async function patch(v,baseline){const r=await authorizedFetch(base+'/api/trip',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({bucket:'checklist',key:id,value:v,baseValue:baseline,author:'Verificação do app',summary:v?'Verificou gravação compartilhada':'Finalizou verificação compartilhada'})});const x=await r.json();if(!r.ok)throw Error(JSON.stringify(x));return x;}
const created=await patch(value,null),other=await read();if(other.state.checklist[id]?.label!==value.label||other.revision!==created.revision)throw Error('Independent read mismatch');
const deleted=await patch(null,value),final=await read();if(final.state.checklist[id])throw Error('Test cleanup failed');
const history=await(await authorizedFetch(base+'/api/trip?history=1')).json();if(!history.history.some(h=>h.revision===deleted.revision))throw Error('History missing');
console.log(JSON.stringify({read:'ok',sharedSave:'ok',independentRead:'ok',history:'ok',temporaryItemRemoved:true,revision:final.revision}));

await session.revoke();
