"use client";
import{useEffect,useState}from'react';
import{Plane,Bus,Train,Pencil,Plus,Check,Home,UserRound,Star,Trash2,ArrowRight}from'lucide-react';
import type{TripState}from'../lib/trip-types';
import{readJson,isLuggageProfile,isArrivalHubs,mainBagCabinOk,mainBag,estimateHome,HHMM,type ArrivalHubs as Data,type Hub,type Flight,type OnwardOption,type LuggageProfile,type ChosenFlight}from'../lib/luggage-fit';
import{useJsonSetting,EditSheet,slug,type Patch}from'./json-setting';

const dm=(iso:string)=>/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.slice(8,10)+'/'+iso.slice(5,7):iso;
const same=(c:ChosenFlight|null,hubId:string,f:Flight)=>!!c&&c.hubId===hubId&&c.date===f.date&&c.dep===f.dep&&c.airline===f.airline;
const recommendedOf=(h:Hub)=>h.onward.find(o=>o.recommended)||h.onward[0]||null;
const ISO=/^\d{4}-\d{2}-\d{2}$/;

type Edit={type:'top'}|{type:'hub';hub:number}|{type:'flight';hub:number;index:number}|{type:'option';hub:number;index:number};

function MainBag({ok,name}:{ok:boolean|null;name:string}){
 if(ok===null)return <span className="hub-badge hub-badge-wait">{name}: falta medir</span>;
 return <span className={'hub-badge '+(ok?'hub-badge-ok':'hub-badge-no')}>{name} na cabine {ok?'✓':'✗'}</span>;
}

export default function ArrivalHubs({state,online,saving,patch,onEditing}:{state:TripState;scenario?:string;online:boolean;saving:boolean;patch:Patch;onEditing:(v:boolean)=>void}){
 const{data,raw,save,notice,clearNotice}=useJsonSetting<Data>(state.settings,'arrivalHubs',isArrivalHubs,patch);
 const profile=readJson<LuggageProfile>(state.settings.luggageProfile,isLuggageProfile);
 const[edit,setEdit]=useState<Edit|null>(null),[draft,setDraft]=useState<any>(null),[base,setBase]=useState<any>(null),[error,setError]=useState('');
 useEffect(()=>{onEditing(!!edit);return()=>onEditing(false);},[edit]);
 if(!data)return <p className="json-notice">Nenhuma cidade de chegada cadastrada ainda.</p>;
 const d=data,chosenHub=d.hubs.find(h=>h.id===d.chosenHub)||null,chosen=d.chosenFlight,chosenOpt=chosenHub?recommendedOf(chosenHub):null,home=chosen&&chosenOpt?estimateHome(chosen.arr,chosenOpt.duration):null;
 const busy=!online||saving||!!edit,bag=mainBag(profile),bagName=bag?.name||'Mala principal',destName=d.destination?.name||'hospedagem';
 function open(e:Edit,value:any){clearNotice();setError('');setBase(raw);setEdit(e);setDraft(structuredClone(value));}
 function close(){setEdit(null);setDraft(null);setError('');}
 async function commit(next:Data,summary:string,b=base){const r=await save(next,summary,b);if(r===true){close();return true;}setError(r);if(r.startsWith('Alguém'))close();return false;}
 const withHub=(i:number,h:Hub):Data=>({...d,hubs:d.hubs.map((x,j)=>j===i?h:x)});
 async function choose(hi:number,f:Flight){const h=d.hubs[hi],on=same(chosen,h.id,f);clearNotice();const next:Data=on?{...d,chosenHub:null,chosenFlight:null}:{...d,chosenHub:h.id,chosenFlight:{hubId:h.id,date:f.date,dep:f.dep,arr:f.arr,airline:f.airline}};await commit(next,on?'Desmarcou o voo escolhido':'Escolheu o voo '+f.airline+' '+f.dep+' para '+h.city,raw);}
 async function saveTop(){const x=draft;if(!x.status.trim())return setError('Escreva o status (ex.: Comprar depois do embarque).');await commit({...d,responsible:x.responsible.trim(),status:x.status.trim(),destination:{...d.destination,name:x.name.trim(),address:x.address.trim(),note:x.note.trim()}},'Atualizou o status da chegada');}
 async function saveHub(){if(edit?.type!=='hub')return;const h=d.hubs[edit.hub];if(!draft.city.trim())return setError('Escreva o nome da cidade.');await commit(withHub(edit.hub,{...h,city:draft.city.trim(),airport:draft.airport.trim().toUpperCase(),summary:draft.summary.trim()}),'Editou a cidade de chegada '+draft.city.trim());}
 async function saveFlight(){if(edit?.type!=='flight')return;const f:Flight=draft,h=d.hubs[edit.hub];
  if(!ISO.test(f.date))return setError('Escolha a data do voo.');if(!HHMM.test(f.dep)||!HHMM.test(f.arr))return setError('Use horários no formato HH:MM, por exemplo 09:30.');if(!f.airline.trim())return setError('Escreva a companhia.');
  const clean:Flight={...f,from:(f.from||'').trim()||undefined,airline:f.airline.trim(),price:(f.price||'').trim(),note:(f.note||'').trim()||undefined};const old=h.flights[edit.index],flights=[...h.flights];if(old)flights[edit.index]=clean;else flights.push(clean);
  const wasChosen=!!old&&same(chosen,h.id,old),next={...withHub(edit.hub,{...h,flights}),...(wasChosen?{chosenFlight:{hubId:h.id,date:clean.date,dep:clean.dep,arr:clean.arr,airline:clean.airline}}:{})};
  await commit(next,(old?'Editou o voo ':'Adicionou o voo ')+clean.airline+' '+clean.dep+' para '+h.city);}
 async function removeFlight(){if(edit?.type!=='flight')return;const h=d.hubs[edit.hub],f=h.flights[edit.index];if(!f||!confirm('Remover o voo '+f.airline+' das '+f.dep+'? Dá para desfazer logo depois.'))return;const wasChosen=same(chosen,h.id,f);await commit({...withHub(edit.hub,{...h,flights:h.flights.filter((_,i)=>i!==edit.index)}),...(wasChosen?{chosenHub:null,chosenFlight:null}:{})},'Removeu o voo '+f.airline+' '+f.dep+' para '+h.city);}
 async function saveOption(){if(edit?.type!=='option')return;const o:OnwardOption=draft,h=d.hubs[edit.hub];if(!o.title.trim())return setError('Dê um nome para a opção.');const steps=o.steps.map(s=>s.trim()).filter(Boolean);if(!steps.length)return setError('Escreva pelo menos um passo.');
  const t=(s?:string)=>(s||'').trim()||undefined,clean:OnwardOption={...o,title:o.title.trim(),steps,duration:t(o.duration),price:t(o.price),frequency:t(o.frequency),lastDeparture:t(o.lastDeparture),buy:t(o.buy),notes:t(o.notes),recommended:o.recommended||undefined};
  const old=h.onward[edit.index];let list=[...h.onward];if(old)list[edit.index]=clean;else list.push(clean);if(clean.recommended)list=list.map(x=>x===clean?x:{...x,recommended:undefined});
  await commit(withHub(edit.hub,{...h,onward:list}),(old?'Editou ':'Adicionou ')+'o caminho até '+destName+': '+clean.title);}
 async function removeOption(){if(edit?.type!=='option')return;const h=d.hubs[edit.hub],o=h.onward[edit.index];if(!o||!confirm('Remover a opção "'+o.title+'"? Dá para desfazer logo depois.'))return;await commit(withHub(edit.hub,{...h,onward:h.onward.filter((_,i)=>i!==edit.index)}),'Removeu o caminho até '+destName+': '+o.title);}
 return <div className="hubs">
  {notice&&<p className="json-notice" role="alert">{notice}</p>}
  <section className="hub-top" aria-label="Resumo da chegada">
   <div className="hub-top-row"><span className="hub-owner"><UserRound size={18}/>Responsável: <b>{d.responsible||'ninguém ainda'}</b></span><button className="icon-button" aria-label="Editar status e destino" disabled={busy} onClick={()=>open({type:'top'},{responsible:d.responsible||'',status:d.status||'',name:d.destination?.name||'',address:d.destination?.address||'',note:d.destination?.note||''})}><Pencil size={17}/></button></div>
   <p className="hub-status"><span>Status</span>{d.status||'Sem status'}</p>
   <div className="hub-top-grid">
    <div className="hub-choice"><span>Escolha</span>{chosen&&chosenHub?<><strong>{chosenHub.city} · {chosen.airline} {chosen.dep} → {chosen.arr}</strong><small>{dm(chosen.date)}</small></>:<><strong>Nenhum voo escolhido</strong><small>Toquem em "Marcar como escolhido" num voo.</small></>}</div>
    <div className="hub-dest"><span><Home size={15}/>Destino</span><strong>{destName}</strong>{d.destination?.address&&<small>{d.destination.address}</small>}{d.destination?.note&&<small>{d.destination.note}</small>}</div>
   </div>
   {chosen&&chosenOpt&&<p className="hub-eta"><Home size={17}/><span>{home?<>Em {destName} por volta das <b>{home.time}</b>{home.nextDay?' (dia seguinte)':''}</>:<>Sem duração anotada para estimar a chegada.</>}</span><small>Estimativa: chegada do voo + 30 min de desembarque + {chosenOpt.title} ({chosenOpt.duration||'sem duração'}), pelo menor tempo.</small></p>}
  </section>
  
  {d.hubs.map((h,hi)=>{const flights=h.flights.map((f,i)=>({f,i})).sort((a,b)=>(a.f.date+a.f.dep).localeCompare(b.f.date+b.f.dep));return <section className="hub" data-city={h.color||''} key={h.id}>
   <header className="hub-head"><span className="hub-icon"><Plane size={22}/></span><div><h2>{h.city} <small>{h.airport}</small></h2>{h.summary&&<p>{h.summary}</p>}</div><button className="icon-button" aria-label={'Editar '+h.city} disabled={busy} onClick={()=>open({type:'hub',hub:hi},{city:h.city,airport:h.airport,summary:h.summary||''})}><Pencil size={17}/></button></header>
   <div className="flight-grid">{flights.map(({f,i})=>{const on=same(chosen,h.id,f),opt=recommendedOf(h),eta=on&&opt?estimateHome(f.arr,opt.duration):null;return <article className={'flight-card'+(on?' chosen':'')} key={i}>
    <div className="flight-card-head"><span>{dm(f.date)} · {f.airline}</span>{on&&<span className="flight-chosen"><Star size={13} fill="currentColor"/>Escolhido</span>}</div>
    <div className="flight-card-body"><div className="flight-times"><strong>{f.dep}</strong><ArrowRight size={18}/><strong>{f.arr}</strong></div><div className="flight-route">{f.from?f.from+' → ':''}{h.airport}</div><div className="flight-price">{f.price||'Sem preço'}</div>{bag&&<MainBag name={bagName} ok={mainBagCabinOk(profile,f)}/>}{f.note&&<p className="flight-note">{f.note}</p>}{eta&&<p className="flight-eta"><Home size={14}/>{destName} ~{eta.time}{eta.nextDay?' (dia seguinte)':''}</p>}</div>
    <div className="flight-card-actions"><button className={'button'+(on?'':' green')} disabled={busy} onClick={()=>choose(hi,f)}>{on?'Desmarcar':<><Check size={15}/>Marcar como escolhido</>}</button><button className="icon-button" aria-label={'Editar voo '+f.airline+' '+f.dep} disabled={busy} onClick={()=>open({type:'flight',hub:hi,index:i},{...f,price:f.price||'',note:f.note||''})}><Pencil size={16}/></button></div>
   </article>;})}
    {!flights.length&&<p className="flight-empty">Nenhum voo anotado para {h.city}.</p>}
    <button className="flight-add" disabled={busy} onClick={()=>open({type:'flight',hub:hi,index:-1},{date:'',from:'',dep:'',arr:'',airline:'',price:'',note:''})}><Plus size={18}/>Voo</button>
   </div>
   <h3 className="onward-title">Como chegar a {destName}</h3>
   <div className="onward-grid">{h.onward.map((o,oi)=>{const Icon=o.mode==='bus'?Bus:Train;return <article className={'onward-option'+(o.recommended?' recommended':'')} key={o.id||oi}>
    <div className="onward-option-head"><span className="onward-mode"><Icon size={20}/></span><h4>{o.title}</h4><button className="icon-button" aria-label={'Editar '+o.title} disabled={busy} onClick={()=>open({type:'option',hub:hi,index:oi},{...o,steps:[...o.steps]})}><Pencil size={16}/></button></div>{o.recommended&&<span className="hub-badge hub-badge-ok">Recomendado</span>}
    <div className="onward-numbers"><div><span>Duração</span><strong>{o.duration||'a ver'}</strong></div><div><span>Preço</span><strong>{o.price||'a ver'}</strong></div></div>
    <ol className="onward-steps">{o.steps.map((s,si)=><li key={si}>{s}</li>)}</ol>
    {(o.frequency||o.lastDeparture||o.buy)&&<dl className="onward-meta">{o.frequency&&<div><dt>Frequência</dt><dd>{o.frequency}</dd></div>}{o.lastDeparture&&<div><dt>Último horário</dt><dd>{o.lastDeparture}</dd></div>}{o.buy&&<div><dt>Onde comprar</dt><dd>{o.buy}</dd></div>}</dl>}
    {o.notes&&<p className="onward-notes">{o.notes}</p>}
   </article>;})}<button className="flight-add" disabled={busy} onClick={()=>open({type:'option',hub:hi,index:-1},{id:slug(h.id),mode:'train',title:'',steps:[''],duration:'',price:'',frequency:'',lastDeparture:'',buy:'',notes:'',recommended:false})}><Plus size={18}/>Opção</button></div>
  </section>;})}
  {edit?.type==='top'&&draft&&<EditSheet title="Status e destino" saving={saving} online={online} error={error} onCancel={close} onSave={saveTop}>
   <label>Responsável<input value={draft.responsible} maxLength={60} onChange={e=>setDraft({...draft,responsible:e.target.value})}/></label>
   <label className="wide">Status<textarea value={draft.status} maxLength={300} onChange={e=>setDraft({...draft,status:e.target.value})}/></label>
   <label className="wide">Destino final<input value={draft.name} maxLength={100} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
   <label className="wide">Endereço<input value={draft.address} maxLength={200} onChange={e=>setDraft({...draft,address:e.target.value})}/></label>
   <label className="wide">Observação<textarea value={draft.note} maxLength={500} onChange={e=>setDraft({...draft,note:e.target.value})}/></label>
  </EditSheet>}
  {edit?.type==='hub'&&draft&&<EditSheet title={'Cidade: '+(draft.city||'sem nome')} saving={saving} online={online} error={error} onCancel={close} onSave={saveHub}>
   <label>Cidade<input value={draft.city} maxLength={60} onChange={e=>setDraft({...draft,city:e.target.value})}/></label>
   <label>Aeroporto (sigla)<input value={draft.airport} maxLength={5} onChange={e=>setDraft({...draft,airport:e.target.value})}/></label>
   <label className="wide">Resumo<textarea value={draft.summary} maxLength={600} onChange={e=>setDraft({...draft,summary:e.target.value})}/></label>
  </EditSheet>}
  {edit?.type==='flight'&&draft&&<EditSheet title={(edit.index<0?'Novo voo para ':'Voo para ')+d.hubs[edit.hub].city} saving={saving} online={online} error={error} onCancel={close} onSave={saveFlight} onDelete={edit.index>=0?removeFlight:undefined} deleteLabel="Remover voo">
   <label>De onde (sigla)<input value={draft.from||''} maxLength={5} placeholder="LHR" onChange={e=>setDraft({...draft,from:e.target.value.toUpperCase()})}/></label>
   <label>Data do voo<input type="date" value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
   <label>Saída (HH:MM)<input inputMode="numeric" placeholder="09:30" maxLength={5} value={draft.dep} onChange={e=>setDraft({...draft,dep:e.target.value})}/></label>
   <label>Chegada (HH:MM)<input inputMode="numeric" placeholder="11:55" maxLength={5} value={draft.arr} onChange={e=>setDraft({...draft,arr:e.target.value})}/></label>
   <label>Companhia<input list="hub-airlines" value={draft.airline} maxLength={60} onChange={e=>setDraft({...draft,airline:e.target.value})}/><datalist id="hub-airlines">{profile?.airlines.map(a=><option key={a.id} value={a.name}/>)}</datalist></label>
   <label>Preço<input value={draft.price} maxLength={40} placeholder="€ 50 ou R$ 219" onChange={e=>setDraft({...draft,price:e.target.value})}/></label>
   <label className="wide">Nota<textarea value={draft.note} maxLength={500} onChange={e=>setDraft({...draft,note:e.target.value})}/></label>
   <p className="wide json-hint">O selo da mala principal é calculado pelas regras da companhia na tela Malas.</p>
  </EditSheet>}
  {edit?.type==='option'&&draft&&<EditSheet title={edit.index<0?'Nova opção até '+destName:'Caminho até '+destName} saving={saving} online={online} error={error} onCancel={close} onSave={saveOption} onDelete={edit.index>=0?removeOption:undefined} deleteLabel="Remover opção">
   <label className="wide">Nome<input value={draft.title} maxLength={120} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
   <label>Tipo<select value={draft.mode} onChange={e=>setDraft({...draft,mode:e.target.value})}><option value="bus">Ônibus</option><option value="train">Trem</option></select></label>
   <label className="checkbox-field"><input type="checkbox" checked={!!draft.recommended} onChange={e=>setDraft({...draft,recommended:e.target.checked})}/>Recomendado</label>
   <label>Duração<input value={draft.duration||''} maxLength={60} placeholder="~2h–2h30" onChange={e=>setDraft({...draft,duration:e.target.value})}/></label>
   <label>Preço<input value={draft.price||''} maxLength={80} onChange={e=>setDraft({...draft,price:e.target.value})}/></label>
   <fieldset className="wide steps-fieldset"><legend>Passos</legend>{draft.steps.map((s:string,i:number)=><div className="step-row" key={i}><span>{i+1}</span><input aria-label={'Passo '+(i+1)} value={s} maxLength={300} onChange={e=>{const steps=[...draft.steps];steps[i]=e.target.value;setDraft({...draft,steps});}}/><button type="button" className="icon-button" aria-label={'Remover passo '+(i+1)} disabled={draft.steps.length<2} onClick={()=>setDraft({...draft,steps:draft.steps.filter((_:string,j:number)=>j!==i)})}><Trash2 size={16}/></button></div>)}<button type="button" className="text-button" onClick={()=>setDraft({...draft,steps:[...draft.steps,'']})}><Plus size={15}/>Passo</button></fieldset>
   <label>Frequência<input value={draft.frequency||''} maxLength={120} onChange={e=>setDraft({...draft,frequency:e.target.value})}/></label>
   <label>Último horário<input value={draft.lastDeparture||''} maxLength={160} onChange={e=>setDraft({...draft,lastDeparture:e.target.value})}/></label>
   <label className="wide">Onde comprar<input value={draft.buy||''} maxLength={200} onChange={e=>setDraft({...draft,buy:e.target.value})}/></label>
   <label className="wide">Notas<textarea value={draft.notes||''} maxLength={600} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
  </EditSheet>}
 </div>;
}
