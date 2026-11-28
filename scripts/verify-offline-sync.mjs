import assert from 'node:assert/strict';
import * as store from '../public/offline-store.js';
import {dependentOperations} from '../public/offline-sync.js';
const copy=value=>JSON.parse(JSON.stringify(value));

// IndexedDB transaction model: writes become visible only at transaction commit.
// It also lets the tests force quota failures and another tab's competing write.
const memory={record:null,failWrite:false};
globalThis.indexedDB={open(){const request={};queueMicrotask(()=>{request.result={createObjectStore(){},close(){},transaction(_name,mode){let pending=0,aborted=false,scheduled=false;let staged=copy(memory.record);const tx={error:null,abort(){if(aborted)return;aborted=true;queueMicrotask(()=>tx.onabort?.());},objectStore(){function operation(fn,writing=false){const r={};pending++;queueMicrotask(()=>{if(aborted)return;try{if(writing&&memory.failWrite){memory.failWrite=false;throw Error('Quota exceeded');}r.result=fn();r.onsuccess?.();}catch(error){tx.error=error;r.error=error;r.onerror?.();aborted=true;tx.onerror?.();tx.onabort?.();}finally{pending--;if(!pending&&!scheduled&&!aborted){scheduled=true;queueMicrotask(()=>{scheduled=false;if(!pending&&!aborted){if(mode==='readwrite')memory.record=copy(staged);tx.oncomplete?.();}});}}});return r;}return{get(){return operation(()=>copy(staged));},put(value){return operation(()=>{staged=copy(value);},true);},delete(){return operation(()=>{staged=null;},true);}};}};return tx;}};request.onsuccess?.();});return request;}};

const initial={days:{'2026-12-25':{id:'2026-12-25',notes:'Dia original',stops:[]}},places:{home:{id:'home',name:'Casa'}},budget:{},settings:{},checklist:{doc:{id:'doc',label:'Documentos',done:false}},cityNotes:{},cities:{}};
let remote={state:copy(initial),revision:1},authenticated=true,online=true,loseResponse=false,forceConflict=false,patches=0;
const apply=(state,changes)=>{for(const change of changes)if(change.value===null)delete state[change.bucket][change.key];else state[change.bucket][change.key]=copy(change.value);};
globalThis.fetch=async(url,options={})=>{
  if(!online)throw Error('No network');
  if(!authenticated)return Response.json({error:'PIN necessário'},{status:401});
  if(!options.method)return Response.json(remote);
  assert.equal(url,'/api/trip');assert.equal(options.method,'PATCH');
  assert.equal(options.credentials,'same-origin');
  const body=JSON.parse(options.body);assert.equal(body.action,'batch');assert(body.changes.length<=12);
  if(forceConflict){forceConflict=false;return Response.json({...remote,error:'Concorrência'},{status:409});}
  const conflict=body.changes.some(change=>store.canonical(store.readEntry(remote.state,change.bucket,change.key))!==store.canonical(change.baseValue));
  if(conflict)return Response.json({...remote,error:'Mudou em outro aparelho'},{status:409});
  const next=copy(remote.state);apply(next,body.changes);remote={state:next,revision:remote.revision+1};patches++;
  if(loseResponse){loseResponse=false;throw Error('Response lost after commit');}
  return Response.json(remote);
};
await store.saveSnapshot(initial,1,'1234');
assert.equal((await store.status()).pendingCount,0);
store.lock();assert.throws(()=>store.getSnapshot());
await assert.rejects(()=>store.unlock('9999'),/PIN/);
assert.equal((await store.unlock('1234')).pending.length,0);

const changedDay={...initial.days['2026-12-25'],notes:'Anotação secreta de viagem'};
const first=await store.applyChanges([{bucket:'days',key:'2026-12-25',value:changedDay}],'Anotou o Natal');
assert.equal(first.pending.length,1);
assert.equal(first.pending[0].changes[0].baseValue.notes,'Dia original');
assert(!JSON.stringify(memory.record).includes('Anotação secreta'));
await assert.rejects(()=>store.saveSnapshot(initial,1,'1234'),/sincronizar/);
await assert.rejects(()=>store.remove(),/sincronizar/);
await store.unlock('1234');
assert.equal(store.getSnapshot().pending.length,1,'pending edits survive a lock and unlock');
memory.record.pendingCount=0;store.lock();
await assert.rejects(()=>store.saveSnapshot(initial,1,'1234'),/sincronizar/,'even legacy or stale metadata cannot hide encrypted pending edits');
await store.unlock('1234');assert.equal((await store.status()).pendingCount,1);
online=false;
assert.equal((await store.syncPending({author:'Ana'})).status,'offline');
assert.equal((await store.status()).pendingCount,1);
online=true;authenticated=false;
assert.equal((await store.syncPending({author:'Bruno'})).status,'authRequired');
authenticated=true;
let outcome=await store.syncPending({author:'Ana'});
assert.equal(outcome.status,'synced');assert.equal(outcome.pendingCount,0);assert.equal(remote.state.days['2026-12-25'].notes,changedDay.notes);

const expense={id:'expense_new',amount:23.5,label:'Jantar privado',paid:true};
const payment=JSON.stringify({p1:13.5,p2:10,note:'Divisão privada'});
await store.applyChanges([{bucket:'budget',key:'expense_new',value:expense},{bucket:'settings',key:'payment_expense_new',value:payment}],'Registrou jantar');
const preLossPatches=patches;loseResponse=true;
outcome=await store.syncPending({author:'Bruno'});assert.equal(outcome.status,'offline');assert.equal(outcome.pendingCount,1);
assert.deepEqual(remote.state.budget.expense_new,expense);assert.equal(remote.state.settings.payment_expense_new,payment,'expense and payment are one atomic server commit');
store.lock();await store.unlock('1234');
outcome=await store.syncPending({author:'Bruno'});
assert.equal(outcome.status,'synced');assert.equal(patches,preLossPatches+1,'a lost response must not duplicate the expense');

await store.applyChanges([{bucket:'days',key:'2026-12-25',value:{...changedDay,notes:'Minha revisão offline'}}],'Revisou notas');
remote.state.days['2026-12-25'].notes='Mudança da outra pessoa';remote.revision++;
outcome=await store.syncPending({author:'Ana'});
assert.equal(outcome.status,'conflict');assert.equal(outcome.pendingCount,1);
assert.equal(outcome.conflict.changes[0].remoteValue.notes,'Mudança da outra pessoa');
assert.equal(remote.state.days['2026-12-25'].notes,'Mudança da outra pessoa','sync cannot overwrite a concurrent edit');
outcome=await store.resolveConflict({strategy:'keepLocal',author:'Ana',id:outcome.conflict.id});
assert.equal(outcome.status,'synced');assert.equal(remote.state.days['2026-12-25'].notes,'Minha revisão offline');

await store.applyChanges([{bucket:'budget',key:'expense_new',value:{...expense,amount:30}},{bucket:'settings',key:'payment_expense_new',value:JSON.stringify({p1:20,p2:10,note:''})}],'Corrigiu jantar');
await store.applyChanges([{bucket:'settings',key:'payment_expense_new',value:JSON.stringify({p1:15,p2:15,note:''})}],'Repartiu jantar');
await store.applyChanges([{bucket:'checklist',key:'doc',value:{...initial.checklist.doc,done:true}}],'Conferiu documentos');
const pending=store.getSnapshot().pending;
assert.equal(dependentOperations(pending,pending[0].id).length,2);
remote.state.budget.expense_new={...expense,amount:99};remote.revision++;
outcome=await store.syncPending({author:'Bruno'});assert.equal(outcome.status,'conflict');assert.equal(outcome.conflict.dependentCount,1);
outcome=await store.resolveConflict({strategy:'useRemote',author:'Bruno',id:outcome.conflict.id});
assert.equal(outcome.status,'synced');assert.equal(outcome.discardedCount,2);
assert.equal(remote.state.budget.expense_new.amount,99);assert.equal(remote.state.settings.payment_expense_new,payment,'discarding an expense revision also discards dependent payment edits');
assert.equal(remote.state.checklist.doc.done,true,'an unrelated pending edit still synchronizes');

const beforeQuota=store.getSnapshot();memory.failWrite=true;
await assert.rejects(()=>store.applyChanges([{bucket:'cityNotes',key:'lisbon',value:'Não pode sumir'}],'Nota'),/Quota/);
assert.deepEqual(store.getSnapshot(),beforeQuota,'quota error cannot appear saved in memory');
const otherWindow=copy(memory.record);otherWindow.data+='different';memory.record=otherWindow;
await assert.rejects(()=>store.applyChanges([{bucket:'cityNotes',key:'lisbon',value:'Edição concorrente'}],'Nota'),/outra janela/);
assert.deepEqual(store.getSnapshot(),beforeQuota,'CAS prevents overwriting another window');
memory.record=await store.encryptPayload({...beforeQuota,pending:[]},'1234');
store.lock();await store.unlock('1234');

await assert.rejects(()=>store.applyChanges([{bucket:'settings',key:'__proto__',value:'x'}]),/inválido/);
await assert.rejects(()=>store.applyChanges([{bucket:'cityNotes',key:'lisbon',value:'a'},{bucket:'cityNotes',key:'lisbon',value:'b'}]),/duas vezes/);
await store.applyChanges([{bucket:'cityNotes',key:'lisbon',value:'Última nota secreta'}],'Nota');
forceConflict=true;outcome=await store.syncPending({author:'Ana'});assert.equal(outcome.status,'conflict');assert.equal(outcome.pendingCount,1);
outcome=await store.resolveConflict({strategy:'keepLocal',author:'Ana'});assert.equal(outcome.status,'synced');
await store.remove();assert.equal(await store.status(),null);
await store.saveSnapshot(remote.state,remote.revision,'1234');
await Promise.all([store.applyChanges([{bucket:'cityNotes',key:'lisbon',value:'Primeira nota'}],'Nota 1'),store.applyChanges([{bucket:'cityNotes',key:'lisbon',value:'Segunda nota'}],'Nota 2')]);
assert.equal(store.getSnapshot().pending.length,2);
assert.equal(store.getSnapshot().pending[1].changes[0].baseValue,'Primeira nota','concurrent local edits must serialize their captured bases');
outcome=await store.syncPending({author:'Ana'});assert.equal(outcome.status,'synced');assert.equal(remote.state.cityNotes.lisbon,'Segunda nota');
await store.remove();
console.log(JSON.stringify({encryptedDurableQueue:true,lockPreservesPending:true,offlineAndAuthPreserveEdits:true,lostResponseRetryIdempotent:true,expensePaymentAtomic:true,conflictsNeedExplicitChoice:true,dependentDiscardAtomic:true,quotaRollback:true,crossWindowCAS:true,pendingSnapshotOverwriteBlocked:true}));
