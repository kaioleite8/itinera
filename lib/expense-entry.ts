import type{TripState,BudgetItem}from'./trip-types';
import{itemParts,round}from'./trip-utils';
export type EntityChange={bucket:string;key:string;baseValue:any;value:any};
export type ExpenseEntry={targetId:string;id:string;label:string;amount:number;share:number;payer:'p1'|'p2'|'both';p1Paid:number;city:string;category:string;date:string;note:string};
export function prepareExpenseEntry(state:TripState,scenario:string,input:ExpenseEntry){
 if(!input.targetId)throw Error('Escolham se o gasto substitui uma previsão ou é uma despesa nova.');
 const old=input.targetId==='new'?null:state.budget[input.targetId];if(input.targetId!=='new'&&!old)throw Error('Esta previsão não existe mais.');
 if(old&&(old.paid||state.settings['payment_'+old.id]))throw Error('Este item já tem pagamento. Editem o registro existente no orçamento.');
 if(old?.rule&&old.rule!=='food')throw Error('Este ingresso usa um passe ou regra especial. Editem pelo orçamento.');
 if(old&&(old as any).scenarioAmounts)throw Error('Esta previsão varia por cenário. Editem pelo orçamento.');
 if(input.note.length>3000)throw Error('Reduzam a observação para até 3.000 caracteres.');
 const amount=round(input.amount);if(!Number.isFinite(amount)||amount<=0||amount>1e9)throw Error('Informem o total pago em euros.');
 if(!input.label.trim()||input.label.trim().length>300)throw Error('Informem um nome de até 300 caracteres.');
 if(!Number.isFinite(input.share)||input.share<0||input.share>1)throw Error('Confiram a divisão entre vocês.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||!Number.isFinite(new Date(input.date+'T00:00:00Z').getTime())||new Date(input.date+'T00:00:00Z').toISOString().slice(0,10)!==input.date)throw Error('Informem uma data válida.');
 const p1Paid=input.payer==='p1'?amount:input.payer==='p2'?0:round(input.p1Paid);if(!Number.isFinite(p1Paid)||p1Paid<0||p1Paid>amount)throw Error('O valor adiantado deve ficar entre zero e o total.');
 const id=old?.id||input.id;const raw:any=old?{...old}:{id,enabled:true};delete raw.rule;delete raw.scenarioAmounts;delete raw.dateByScenario;
 const item:BudgetItem={...raw,id,label:input.label.trim(),city:old?.city||input.city,category:old?.category||input.category,date:old?.date||input.date,amount,currency:'EUR',quantity:1,share:input.share,paid:true,enabled:true,note:input.note.trim(),actual:true};
 const payment={p1:p1Paid,p2:round(amount-p1Paid),note:input.note.trim()};
 const changes:EntityChange[]=[{bucket:'budget',key:id,baseValue:old||null,value:item},{bucket:'settings',key:'payment_'+id,baseValue:state.settings['payment_'+id]??null,value:JSON.stringify(payment)}];
 const previous=old?itemParts(old,state,scenario).total:0;
 return{changes,item,payment,previous,delta:round(amount-(previous||0)),p1:round(amount*input.share),p2:round(amount-round(amount*input.share))};
}
export function reverseChanges(changes:EntityChange[],result:TripState):EntityChange[]{return changes.map(c=>({bucket:c.bucket,key:c.key,baseValue:(result as any)[c.bucket]?.[c.key]??null,value:c.baseValue??null}));}
