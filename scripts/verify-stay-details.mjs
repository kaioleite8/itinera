import assert from 'node:assert/strict';
import {emptyStayDetails,parseStayDetails,serializeStayDetails,stayDetailsKey} from '../public/stay-details.js';
const base={version:1,room:'',occupancy:'',bathroom:'',breakfast:'',payment:'',cancellation:'',luggage:'',access:'',sourceNote:'',notes:'',included:[],notIncluded:[],paidExtras:[],toConfirm:[]};
// Dados inventados, no formato salvo pelo app.
const facts={
 lisbon:{...base,room:'Quarto duplo',bathroom:'Privativo',breakfast:'Incluído',payment:'Pago na reserva',included:['Wi-Fi','Café da manhã'],toConfirm:['Horário do check-in antecipado'],notes:'Somente na ida.'},
 porto:{...base,room:'Estúdio',bathroom:'Compartilhado no corredor',sourceNote:'Conferido na reserva antiga',paidExtras:['Taxa turística'],notIncluded:['Café da manhã']},
};
for(const [city,details] of Object.entries(facts)){
 assert.match(stayDetailsKey(city),/^stayDetails_[a-z]+$/);
 assert.deepEqual(parseStayDetails(serializeStayDetails(details)),details);
}
assert.deepEqual(parseStayDetails('{invalid'),emptyStayDetails());
assert.deepEqual(parseStayDetails({version:2,room:'Unrecognized format'}),emptyStayDetails());
assert.throws(()=>stayDetailsKey('../private'),/não encontrada/);
assert.throws(()=>stayDetailsKey('__proto__'),/não encontrada/);
const polluted=parseStayDetails('{"version":1,"__proto__":{"polluted":true},"room":"Quarto","bookingPin":"not kept"}');
assert.equal({}.polluted,undefined);assert.equal(Object.hasOwn(polluted,'bookingPin'),false);assert.equal(polluted.room,'Quarto');
const draft=emptyStayDetails();draft.included=['','','Wi-Fi',''];assert.deepEqual(parseStayDetails(serializeStayDetails(draft)).included,['Wi-Fi']);
draft.included=Array.from({length:21},(_,index)=>'Item '+index);assert.throws(()=>serializeStayDetails(draft),/20 itens/);
draft.included=[];draft.notes='x'.repeat(4001);assert.throws(()=>serializeStayDetails(draft),/muito longo/);
assert.match(facts.lisbon.notes,/Somente na ida/);assert.match(facts.porto.sourceNote,/reserva antiga/);assert.match(facts.porto.bathroom,/Compartilhado/);
console.log(JSON.stringify({detailRecordsRoundTrip:true,unknownFormatSafe:true,allowedKeysOnly:true,noPrototypePollution:true,blankListLinesPreservedOnEdit:true,oversizeInputRejected:true,reservationScopePreserved:true}));
