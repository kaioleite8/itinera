"use client";
import{useEffect,useState}from'react';
import{RefreshCw,Wallet}from'lucide-react';
import type{TripState}from'../lib/trip-types';
import{money,people}from'../lib/trip-utils';
import{cashStatus,paidIds,parseEuro,type CashAvailable}from'../lib/cash-available';
import{useJsonSetting,EditSheet,type Patch}from'./json-setting';


const when=(iso:string)=>{const d=new Date(iso);return Number.isFinite(d.getTime())?d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' às '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'data desconhecida';};

/** "Disponível agora": saldo de p1 menos o que essa pessoa pagou depois de informar o saldo. */
export default function CashCard({state,scenario,online,saving,patch,onEditing}:{state:TripState;scenario:string;online:boolean;saving:boolean;patch:Patch;onEditing:(v:boolean)=>void}){
 const{data,raw,save,notice,clearNotice}=useJsonSetting<CashAvailable>(state.settings,'cashAvailable',v=>!!v&&typeof v.amount==='number'&&Array.isArray(v.baselinePaidIds),patch);
 const[open,setOpen]=useState(false),[value,setValue]=useState(''),[base,setBase]=useState<any>(null),[error,setError]=useState('');
 useEffect(()=>{if(!open)return;onEditing(true);return()=>onEditing(false);},[open]);
 const st=cashStatus(state,scenario);
 if(!data||!st)return null;
 const spentPct=data.amount>0?Math.min(100,Math.max(0,st.spent/data.amount*100)):0;
 function start(){clearNotice();setError('');setBase(raw);setValue(String(st!.available).replace('.',','));setOpen(true);}
 async function submit(){const n=parseEuro(value);if(n===null)return setError('Digite o valor em euros, por exemplo 1822 ou 1822,50.');
  const next:CashAvailable={...data!,amount:n,asOf:new Date().toISOString(),baselinePaidIds:paidIds(state)};
  const r=await save(next,'Atualizou o saldo disponível de '+people.p1+' para '+money(n),base);if(r===true){setOpen(false);return;}setError(r);if(r.startsWith('Alguém'))setOpen(false);}
 return <section className={'cash-card'+(st.leftover<0?' short':'')} aria-label={"Dinheiro disponível de "+people.p1}>
  {notice&&<p className="json-notice" role="alert">{notice}</p>}
  <div className="cash-top"><span className="cash-icon"><Wallet size={22}/></span><div><span className="cash-label">Disponível agora</span><strong className="cash-amount">{money(st.available)}</strong><small>Saldo de {people.p1} informado em {when(data.asOf)}: {money(data.amount)}</small></div><button className="button" disabled={!online||saving||open} onClick={start}><RefreshCw size={16}/>Atualizar saldo</button></div>
  <div className="cash-bar" role="meter" aria-valuemin={0} aria-valuemax={Math.round(data.amount)} aria-valuenow={Math.round(st.spent)} aria-valuetext={'Saiu '+money(st.spent)+' de '+money(data.amount)}><span style={{width:spentPct+'%'}}/></div>
  <p className="cash-spent">{st.count?<>Saiu {money(st.spent)} desde então ({st.count} {st.count===1?'gasto pago':'gastos pagos'}, parte de {people.p1}).</>:<>Nada foi pago desde então.</>}</p>
  <div className="cash-grid"><div><span>Previsto ainda a pagar (parte de {people.p1})</span><strong>{money(st.planned)}</strong></div><div className={st.leftover<0?'cash-negative':'cash-positive'}><span>Sobra prevista</span><strong>{money(st.leftover)}</strong><small>Disponível − previsto</small></div></div>
  {open&&<EditSheet title={"Atualizar saldo de "+people.p1} eyebrow="SALDO DISPONÍVEL" saving={saving} online={online} error={error} onCancel={()=>setOpen(false)} onSave={submit}>
   <label className="wide">Quanto {people.p1} tem agora (€)<input inputMode="decimal" autoFocus value={value} onChange={e=>setValue(e.target.value)}/></label>
   <p className="wide json-hint">A partir de agora, o saldo diminui só com a parte de {people.p1} dos gastos marcados como pagos depois desta atualização. Os {paidIds(state).length} gastos já pagos ficam de fora da conta.</p>
  </EditSheet>}
 </section>;
}
