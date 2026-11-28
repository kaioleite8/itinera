// Saldo de p1 (settings.cashAvailable): quanto dinheiro ainda tem, descontando o que foi pago
// depois da última vez que ele informou o saldo.
import type{TripState}from'./trip-types';
import{itemParts,budgetTotals,round}from'./trip-utils';

export type CashAvailable={amount:number;currency:'EUR';owner:'p1';asOf:string;baselinePaidIds:string[];note?:string};

export function readCash(raw:unknown):CashAvailable|null{
 if(typeof raw!=='string'||!raw)return null;
 try{const v=JSON.parse(raw);if(!v||typeof v.amount!=='number'||!Number.isFinite(v.amount)||!Array.isArray(v.baselinePaidIds))return null;return v;}catch{return null;}
}

/** Parte de p1 num gasto pago: o registro de pagamento (payment_<id>.p1), ou a divisão do item. Sem filtro de data. */
export function p1PaidPart(state:TripState,item:any,scenario:string):number{
 const raw=state.settings['payment_'+item.id];
 if(typeof raw==='string'&&raw){try{const p=JSON.parse(raw);if(typeof p?.p1==='number'&&Number.isFinite(p.p1))return p.p1;}catch{/* registro inválido: usa a divisão */}}
 const{scenarios:_s,date:_d,...rest}=item;
 return itemParts({...rest,enabled:true,date:''},state,scenario).p1||0;
}

export function paidIds(state:TripState){return Object.values(state.budget).filter((i:any)=>i.paid).map((i:any)=>i.id as string);}

/** disponível = saldo informado − parte de p1 dos pagos fora da lista de referência. */
export function cashStatus(state:TripState,scenario:string){
 const cash=readCash(state.settings.cashAvailable);
 if(!cash)return null;
 const base=new Set(cash.baselinePaidIds);
 const since=Object.values(state.budget).filter((i:any)=>i.paid&&!base.has(i.id));
 const spent=round(since.reduce((a,i)=>a+p1PaidPart(state,i,scenario),0));
 const available=round(cash.amount-spent),planned=budgetTotals(state,scenario).remaining;
 return{cash,spent,available,planned,leftover:round(available-planned),count:since.length};
}

/** Valor em euros digitado: aceita 1822, 1822,50 e 1.822,50. */
export function parseEuro(text:string):number|null{let t=text.replace(/[€\s]/g,'');if(t.includes(','))t=t.replace(/\./g,'').replace(',','.');else if(/^\d{1,3}(\.\d{3})+$/.test(t))t=t.replace(/\./g,'');if(!/^\d+(\.\d{1,2})?$/.test(t))return null;const n=Number(t);return Number.isFinite(n)&&n<10000000?n:null;}
