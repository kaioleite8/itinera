import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {seed} from '../lib/seed-data.ts';
import {itemParts} from '../public/offline-store.js';
import {parseStayDetails,serializeStayDetails,stayDetailsKey,STAY_TEXT_FIELDS,STAY_LIST_FIELDS} from '../public/stay-details.js';

// Minimal DOM exercises the actual templates, PIN entry, hotel form and lock
// integration. This is functional coverage, not a browser layout measurement.
const elements=new Map(),stored=new Map(),listeners=new Map(),bodyClasses=new Set();
const recordedChanges=[],requests=[],maps=[];
let deviceListener=()=>{},reloads=0,storeLocks=0,deviceUnlocks=0,nextUnlocked=null;
const decode=text=>String(text).replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
const attribute=(text,key)=>decode(text.match(new RegExp('\\b'+key+'="([^"]*)"'))?.[1]||'');
class Element {
 constructor(id){this.id=id;this.dataset={};this.value='';this.isConnected=true;this._html='';this.hidden=false;this.disabled=false;this.fields=new Map();this.allFields=[];}
 set innerHTML(value){
  this._html=String(value);this.fields=new Map();this.allFields=[];
  for(const match of this._html.matchAll(/\bid="([^"]+)"/g))elements.set(match[1],new Element(match[1]));
  for(const match of this._html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)){
   const form=elements.get(attribute(match[1],'id'));if(!form)continue;
   for(const field of match[2].matchAll(/<input\b([^>]*)>/g)){const name=attribute(field[1],'name');if(!name)continue;const item=new Element(name);item.value=attribute(field[1],'value');form.fields.set(name,item);}
   for(const field of match[2].matchAll(/<(textarea|select)\b([^>]*)>([\s\S]*?)<\/\1>/g)){
    const name=attribute(field[2],'name');if(!name)continue;const item=new Element(name);
    if(field[1]==='textarea')item.value=decode(field[3]);else{const opts=[...field[3].matchAll(/<option\b([^>]*)>/g)],selected=opts.find(opt=>/\bselected\b/.test(opt[1]))||opts[0];item.value=selected?attribute(selected[1],'value'):'';}
    form.fields.set(name,item);
   }
   form.elements={namedItem:name=>form.fields.get(name)||null};form.allFields=[...form.fields.values()];this.allFields.push(...form.allFields);
  }
 }
 get innerHTML(){return this._html;}
 querySelectorAll(selector){return selector==='input,select,textarea'?this.allFields:[];}
 querySelector(selector){if(selector==='.modal-backdrop'&&this._html.includes('modal-backdrop'))return new Element('backdrop');return null;}
 focus(){} scrollIntoView(){} addEventListener(){} get firstElementChild(){return this._html?{}:null;}
}
for(const id of ['app','theme','saved','unlock','unlock-button','error','pin','toast','dialog-root'])elements.set(id,new Element(id));
const context={console,Intl,Date,Number,String,Object,Array,Math,JSON,Map,Set,Promise,URLSearchParams,structuredClone,crypto:webcrypto,requestAnimationFrame(){},setTimeout(){return 1},clearTimeout(){},location:{search:'',reload(){reloads++;}},navigator:{onLine:true},localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,String(v))},document:{getElementById:id=>elements.get(id)||null,documentElement:{dataset:{}},addEventListener(){},body:{classList:{add:name=>bodyClasses.add(name),remove:name=>bodyClasses.delete(name)}}},window:{addEventListener:(key,fn)=>listeners.set(key,fn),scrollTo(){}},fetch:async(url,options)=>{requests.push({url,options});return{ok:true};},status:async()=>null,unlock:async()=>structuredClone(nextUnlocked),lock(){storeLocks++;},itemParts,syncPending(){},resolveConflict(){},prepareOfflineExpense(){},renderOfflineMap:async options=>{maps.push(options);return null;},parseStayDetails,serializeStayDetails,stayDetailsKey,STAY_TEXT_FIELDS,STAY_LIST_FIELDS,watchDeviceLock(fn){deviceListener=fn;return()=>{};},lockDevice(){deviceListener(true);},unlockDevice(){deviceUnlocks++;deviceListener(false);},applyChanges:async(changes,summary)=>{
 const snapshot=structuredClone(context.readSnapshot());recordedChanges.push({changes:structuredClone(changes),summary});
 for(const change of changes){if(change.value===null)delete snapshot.state[change.bucket][change.key];else snapshot.state[change.bucket][change.key]=structuredClone(change.value);}
 snapshot.pending.push({id:'test-pending',changes:structuredClone(changes),summary});return snapshot;
}};
context.globalThis=context;vm.createContext(context);
let code=readFileSync(new URL('../public/offline-view.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
code+=`\nglobalThis.smoke=(state,selected,section,search="",selectedDay="2027-05-11")=>{payload={state,revision:40,savedAt:"2026-11-13T12:00:00Z",pending:[]};scenario=selected;dayId=selectedDay;view=section;query=search;stayFocus="all";author="Ana";render();return {shell:root().innerHTML,content:$("content").innerHTML};};
globalThis.readSnapshot=()=>payload;
globalThis.openStayForTest=city=>openStay(city);
globalThis.openBookingForTest=()=>openBooking();
globalThis.describeForTest=(change,value)=>describeChange(change,value);
globalThis.lockForTest=()=>lockSavedTrip();
globalThis.testUnlock=async()=>{await $("unlock").onsubmit({preventDefault(){}});return{scenario,dayId,view,pending:pending()};};`;
vm.runInContext(code,context);

const current=structuredClone(seed);
for(const section of ['days','map','budget','more','places','bookings','tasks','stays','privacy']){
 const result=context.smoke(current,'main',section);
 assert(result.shell.includes('Navegação principal'));
 assert.equal([...result.shell.matchAll(/<button data-view="(?:days|map|budget|more)"/g)].length,5);
 assert(result.shell.includes('id="quick-lock"'));
 assert(!/\b(?:undefined|NaN)\b/.test(result.content),`${section} leaked invalid data`);
 assert(result.content.length>100,`${section} rendered empty`);
 assert.equal(result.shell.includes('id="day"'),['days','map'].includes(section));
 assert(!/tentativa/i.test(result.shell+result.content),`${section} still mentions attempts`);
 if(section==='map')assert(result.content.includes('id="offline-map"'));
 if(section==='more')for(const text of ['id="editor-name"','Hospedagens','Privacidade','Ana','Bruno'])assert(result.content.includes(text),text);
 if(section==='days')assert(result.content.includes('Editar ou reorganizar')&&result.content.includes('Ver percurso')&&result.content.includes('O que está incluído'));
 if(section==='budget')assert(result.content.includes('Por cidade e etapa')&&result.content.includes('Total por tipo de gasto')&&result.content.includes('Ana'));
 if(section==='stays'){
  assert.equal([...result.content.matchAll(/class="offline-stay-card"/g)].length,Object.keys(seed.cities).length);
  for(const text of ['Incluído na reserva','Não incluído','Pago à parte / extras','A confirmar','Pagamento, acesso e condições'])assert(result.content.includes(text),text);
 }
 if(section==='privacy')for(const text of ['criptografados','quatro dígitos','Cloudflare','HTML, JSON ou CSV','não encerra o acesso nos outros aparelhos'])assert(result.content.includes(text));
}
for(const section of ['days','places','budget','stays'])assert(context.smoke(current,'main',section,'zzzaaa-nada-encontrado').content.includes('Limpar busca'));

// Unlocking always opens the single itinerary, whatever an old copy saved.
for(const saved of ['main','16','22']){
 nextUnlocked={state:structuredClone(current),revision:40,savedAt:'2026-11-13T12:00:00Z',pending:[]};stored.set('itinera-scenario',saved);context.location.search='';elements.get('pin').value='1234';
 assert.equal((await context.testUnlock()).scenario,'main');
 assert.equal(elements.get('pin').value,'');
}
assert.equal(deviceUnlocks,3);

// Reservation content is escaped and editing only queues its protected setting.
const detailed=structuredClone(current),detail=parseStayDetails(null);detail.room='Quarto <script>alert(1)</script>';detail.included=['Wi-Fi','Café da manhã'];detail.sourceNote='Confirmação da reserva';detailed.settings.stayDetails_lisbon=serializeStayDetails(detail);
assert(context.smoke(detailed,'main','stays').content.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
const conflictDescription=context.describeForTest({bucket:'settings',key:'stayDetails_lisbon'},serializeStayDetails(detail));
assert(conflictDescription.includes('Quarto / acomodação: Quarto <script>alert(1)</script>'));
assert(conflictDescription.includes('Incluído na reserva:\n• Wi-Fi\n• Café da manhã'));
assert(conflictDescription.includes('Fonte e conferência: Confirmação da reserva'));
assert(context.describeForTest({bucket:'settings',key:'stayDetails_lisbon'},serializeStayDetails(parseStayDetails(null))).includes('Sem detalhes preenchidos'));
context.openStayForTest('lisbon');const form=elements.get('stay-form');assert(form?.onsubmit);form.elements.namedItem('room').value='Quarto revisado';form.elements.namedItem('included').value='Wi-Fi\nRoupa de cama';const oldBudget=JSON.stringify(detailed.budget);form.onsubmit({preventDefault(){},currentTarget:form});await new Promise(setImmediate);
const hotelChange=recordedChanges.at(-1).changes;assert.equal(hotelChange.length,1);assert.equal(hotelChange[0].bucket,'settings');assert.equal(hotelChange[0].key,'stayDetails_lisbon');assert.deepEqual(JSON.parse(hotelChange[0].value).included,['Wi-Fi','Roupa de cama']);assert.equal(JSON.stringify(context.readSnapshot().state.budget),oldBudget);
context.smoke(structuredClone(current),'main','bookings');context.openBookingForTest();const booking=elements.get('booking-form');booking.elements.namedItem('title').value='Reserva de teste';booking.onsubmit({preventDefault(){},currentTarget:booking});await new Promise(setImmediate);
assert.deepEqual(JSON.parse(recordedChanges.at(-1).changes[0].value).scenarios,['main']);

// Lock immediately hides private content and has no reload loop on the PIN page.
context.smoke(structuredClone(current),'main','stays');const savedPending=[{id:'kept',changes:[],summary:'Mudança já salva'}];context.readSnapshot().pending=savedPending;const pendingBefore=JSON.stringify(savedPending);context.lockForTest();assert.equal(requests.at(-1).options.method,'DELETE');assert.equal(requests.at(-1).options.keepalive,true);assert.equal(context.readSnapshot(),null);assert(elements.get('app').innerHTML.includes('Viagem bloqueada.'));assert.equal(JSON.stringify(savedPending),pendingBefore);const reloadCount=reloads,lockCount=storeLocks;deviceListener(true);deviceListener(false);assert.equal(reloads,reloadCount);assert.equal(storeLocks,lockCount);
console.log(JSON.stringify({singleItinerary:true,travelerNamesFromData:true,allNineViewsRender:true,fourPrimaryDestinations:true,currentScenarioPinEntryFixed:true,hotelDetailsEditableWithoutBudgetMutation:true,hotelConflictFieldsReadable:true,bookingUsesSnapshotScenarios:true,hotelContentEscaped:true,quickLockHidesContent:true,lockKeepsSavedPending:true,noPinScreenReloadLoop:true,emptySearchRecovery:true}));
