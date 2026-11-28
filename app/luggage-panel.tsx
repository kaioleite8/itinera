"use client";
import{useEffect,useState,type ReactNode}from'react';
import{Luggage,Pencil,Plus,Plane,ExternalLink}from'lucide-react';
import type{TripState}from'../lib/trip-types';
import{bagVerdict,isLuggageProfile,type Airline,type Bag,type Dims,type LuggageProfile}from'../lib/luggage-fit';
import{useJsonSetting,EditSheet,numText,parseNum,slug,type Patch}from'./json-setting';

const SIDES=['Altura','Largura','Profundidade'];

/** Medidas com "a medir" em amarelo no lugar de cada lado vazio. */
export function DimsView({dims,unit='cm'}:{dims?:Dims|null;unit?:string}){
 if(!dims)return <span className="dim-missing">a medir</span>;
 return <span className="dims">{dims.map((v,i)=><span key={i}>{i>0&&<span className="dims-x"> × </span>}{typeof v==='number'?numText(v):<span className="dim-missing">a medir</span>}</span>)}{dims.some(v=>typeof v==='number')&&<span className="dims-unit"> {unit}</span>}</span>;
}

/** Selo de uma mala numa companhia. */
export function FitBadge({bag,airline,showName}:{bag:Bag;airline:Airline;showName?:boolean}){
 const v=bagVerdict(bag,airline);
 return <div className={'fit-badge fit-'+v.kind}><span className="fit-label">{showName&&<b>{bag.name}: </b>}{v.label}</span>{v.kind!=='fits'&&v.detail&&<small>{v.detail}</small>}</div>;
}

const isUrl=(s?:string)=>!!s&&/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s.trim())&&!/\s/.test(s.trim());
function Source({text}:{text?:string}){if(!text)return <>Sem fonte</>;if(isUrl(text)){const url=/^https?:/.test(text)?text:'https://'+text;return <a href={url} target="_blank" rel="noreferrer">{text}<ExternalLink size={12}/></a>;}return <>{text}</>;}

type BagDraft={name:string;dims:[string,string,string];weight:string;note:string};
type AirlineDraft={name:string;legs:string;personal:[string,string,string];cabin:[string,string,string];kg:string;included:boolean;cabinHow:string;checked:string;gateFee:string;notes:string;source:string};
const dimsDraft=(d?:Dims|null):[string,string,string]=>[numText(d?.[0]),numText(d?.[1]),numText(d?.[2])];
function readDims(d:[string,string,string]):Dims|undefined{const out=d.map(parseNum);return out.some(v=>v===undefined)?undefined:out as Dims;}

function DimsInputs({label,value,onChange}:{label:string;value:[string,string,string];onChange:(v:[string,string,string])=>void}){
 return <fieldset className="dims-fieldset wide"><legend>{label} <small>(cm; vazio = a medir)</small></legend><div className="dims-inputs">{SIDES.map((s,i)=><label key={s}>{s}<input inputMode="decimal" value={value[i]} onChange={e=>{const n=[...value] as [string,string,string];n[i]=e.target.value;onChange(n);}}/></label>)}</div></fieldset>;
}

export default function LuggagePanel({state,online,saving,patch,onEditing}:{state:TripState;online:boolean;saving:boolean;patch:Patch;onEditing:(v:boolean)=>void}){
 const{data,raw,save,notice,clearNotice}=useJsonSetting<LuggageProfile>(state.settings,'luggageProfile',isLuggageProfile,patch);
 const[edit,setEdit]=useState<{type:'bag'|'airline';index:number;base:any}|null>(null),[bagDraft,setBagDraft]=useState<BagDraft|null>(null),[airDraft,setAirDraft]=useState<AirlineDraft|null>(null),[error,setError]=useState('');
 useEffect(()=>{onEditing(!!edit);return()=>onEditing(false);},[edit]);
 const profile:LuggageProfile=data||{version:1,bags:[],airlines:[]};
 function close(){setEdit(null);setBagDraft(null);setAirDraft(null);setError('');}
 function openBag(index:number){const b=profile.bags[index];clearNotice();setError('');setEdit({type:'bag',index,base:raw});setBagDraft({name:b?.name||'',dims:dimsDraft(b?.dims||[null,null,null]),weight:numText(b?.weightKg),note:b?.note||''});}
 function openAirline(index:number){const a=profile.airlines[index];clearNotice();setError('');setEdit({type:'airline',index,base:raw});setAirDraft({name:a?.name||'',legs:a?.legs||'',personal:dimsDraft(a?.personal),cabin:dimsDraft(a?.cabin),kg:numText(a?.cabinKg),included:!!a?.cabinIncluded,cabinHow:a?.cabinHow||'',checked:a?.checked||'',gateFee:a?.gateFee||'',notes:a?.notes||'',source:a?.source||''});}
 async function commit(next:LuggageProfile,summary:string){const r=await save(next,summary,edit?.base);if(r===true)close();else{setError(r);if(r.startsWith('Alguém'))close();}}
 async function saveBag(){if(!edit||!bagDraft)return;const name=bagDraft.name.trim(),dims=readDims(bagDraft.dims),w=parseNum(bagDraft.weight);if(!name)return setError('Dê um nome para a mala.');if(!dims)return setError('As medidas precisam ser números (ex.: 55 ou 25,5).');if(w===undefined)return setError('O peso precisa ser um número em kg.');const old=profile.bags[edit.index],bag:Bag={...(old||{}),id:old?.id||slug(name),name,dims,weightKg:w,note:bagDraft.note.trim()};const bags=[...profile.bags];if(old)bags[edit.index]=bag;else bags.push(bag);await commit({...profile,bags},(old?'Editou a mala ':'Adicionou a mala ')+name);}
 async function removeBag(){if(!edit)return;const b=profile.bags[edit.index];if(!b||!confirm('Remover a mala "'+b.name+'"? Dá para desfazer logo depois.'))return;await commit({...profile,bags:profile.bags.filter((_,i)=>i!==edit.index)},'Removeu a mala '+b.name);}
 async function saveAirline(){if(!edit||!airDraft)return;const d=airDraft,name=d.name.trim(),personal=readDims(d.personal),cabin=readDims(d.cabin),kg=parseNum(d.kg);if(!name)return setError('Dê o nome da companhia.');if(!personal||!cabin)return setError('As medidas precisam ser números (ex.: 55 ou 25,5).');if(kg===undefined)return setError('O peso da cabine precisa ser um número em kg.');const old=profile.airlines[edit.index],clean=(s:string)=>s.trim()||undefined,a:Airline={...(old||{}),id:old?.id||slug(name),name,legs:d.legs.trim(),personal,cabin,cabinKg:kg,cabinIncluded:d.included,cabinHow:clean(d.cabinHow),checked:clean(d.checked),gateFee:clean(d.gateFee),notes:clean(d.notes),source:clean(d.source)};const airlines=[...profile.airlines];if(old)airlines[edit.index]=a;else airlines.push(a);await commit({...profile,airlines},(old?'Editou as regras da ':'Adicionou a companhia ')+name);}
 async function removeAirline(){if(!edit)return;const a=profile.airlines[edit.index];if(!a||!confirm('Remover a companhia "'+a.name+'"? Dá para desfazer logo depois.'))return;await commit({...profile,airlines:profile.airlines.filter((_,i)=>i!==edit.index)},'Removeu a companhia '+a.name);}
 const cabinText=(a:Airline)=><><DimsView dims={a.cabin}/>{typeof a.cabinKg==='number'&&<span className="kg"> · {numText(a.cabinKg)} kg</span>}</>;
 const rows:[string,(a:Airline)=>ReactNode][]= [['Trecho',a=>a.legs||'Não informado'],['Item pessoal grátis',a=><DimsView dims={a.personal}/>],['Bagagem de cabine',cabinText],['Cabine incluída?',a=><><span className={a.cabinIncluded?'pill-ok':'pill-pay'}>{a.cabinIncluded?'Incluída':'Paga'}</span>{a.cabinHow&&<span className="cabin-how">{a.cabinHow}</span>}</>],['Despachada',a=>a.checked||'Não informado'],['Taxa no portão',a=>a.gateFee||'Não informada'],['Fonte',a=><Source text={a.source}/>]];
 return <section className="luggage-panel">
  <div className="page-heading"><div><h1>Malas</h1><p>Suas malas e se cada uma vai na cabine de cada companhia.</p></div></div>
  {notice&&<p className="json-notice" role="alert">{notice}</p>}
  {!data&&<p className="json-notice">Ainda não há dados de malas salvos. Adicionem a primeira mala abaixo.</p>}
  <div className="section-title luggage-title"><h2><Luggage size={20}/>Malas</h2><button className="button" disabled={!online||saving||!!edit} onClick={()=>openBag(-1)}><Plus size={16}/>Mala</button></div>
  <div className="bag-grid">{profile.bags.map((b,i)=><article className="bag-card" key={b.id||i}><div className="bag-card-head"><span className="bag-icon"><Luggage size={22}/></span><h3>{b.name}</h3><button className="icon-button" aria-label={'Editar '+b.name} disabled={!online||saving||!!edit} onClick={()=>openBag(i)}><Pencil size={17}/></button></div><dl><div><dt>A × L × P</dt><dd><DimsView dims={b.dims}/></dd></div><div><dt>Peso</dt><dd>{typeof b.weightKg==='number'?numText(b.weightKg)+' kg':<span className="dim-missing">a pesar</span>}</dd></div></dl>{b.note&&<p className="bag-note">{b.note}</p>}</article>)}</div>
  <div className="section-title luggage-title"><h2><Plane size={20}/>Regras por companhia</h2><button className="button" disabled={!online||saving||!!edit} onClick={()=>openAirline(-1)}><Plus size={16}/>Companhia</button></div>
  <p className="luggage-help">Medidas comparadas da maior para a menor, então não importa se a mala foi medida em pé ou deitada. Conferir sempre no site da companhia antes de comprar.</p>
  <div className="airline-cards">{profile.airlines.map((a,i)=><article className="airline-card" key={a.id||i}><div className="airline-card-head"><div><h3>{a.name}</h3>{a.legs&&<p>{a.legs}</p>}</div><button className="icon-button" aria-label={'Editar '+a.name} disabled={!online||saving||!!edit} onClick={()=>openAirline(i)}><Pencil size={17}/></button></div><div className="fit-badges">{profile.bags.map(b=><FitBadge key={b.id} bag={b} airline={a} showName/>)}</div><dl>{rows.slice(1).map(([label,get])=><div key={label}><dt>{label}</dt><dd>{get(a)}</dd></div>)}</dl>{a.notes&&<p className="bag-note">{a.notes}</p>}</article>)}</div>
  <div className="airline-table-wrap"><table className="airline-table"><thead><tr><th>Companhia</th><th>Trecho</th><th>Item pessoal grátis</th><th>Cabine</th><th>Cabine incluída?</th><th>Despachada</th><th>Taxa no portão</th><th>Fonte</th>{profile.bags.map(b=><th key={b.id}>{b.name}</th>)}<th><span className="sr-only">Editar</span></th></tr></thead><tbody>{profile.airlines.map((a,i)=><tr key={a.id||i}><th scope="row">{a.name}{a.notes&&<small>{a.notes}</small>}</th><td>{a.legs}</td><td><DimsView dims={a.personal}/></td><td>{cabinText(a)}</td><td><span className={a.cabinIncluded?'pill-ok':'pill-pay'}>{a.cabinIncluded?'Incluída':'Paga'}</span>{a.cabinHow&&<small>{a.cabinHow}</small>}</td><td>{a.checked}</td><td>{a.gateFee||'Não informada'}</td><td><Source text={a.source}/></td>{profile.bags.map(b=><td key={b.id}><FitBadge bag={b} airline={a}/></td>)}<td><button className="icon-button" aria-label={'Editar '+a.name} disabled={!online||saving||!!edit} onClick={()=>openAirline(i)}><Pencil size={16}/></button></td></tr>)}</tbody></table></div>
  {edit?.type==='bag'&&bagDraft&&<EditSheet title={edit.index<0?'Nova mala':'Editar mala'} saving={saving} online={online} error={error} onCancel={close} onSave={saveBag} onDelete={edit.index>=0?removeBag:undefined} deleteLabel="Remover mala">
   <label className="wide">Nome<input value={bagDraft.name} maxLength={80} onChange={e=>setBagDraft({...bagDraft,name:e.target.value})}/></label>
   <DimsInputs label="Medidas" value={bagDraft.dims} onChange={dims=>setBagDraft({...bagDraft,dims})}/>
   <label>Peso (kg)<input inputMode="decimal" value={bagDraft.weight} placeholder="a pesar" onChange={e=>setBagDraft({...bagDraft,weight:e.target.value})}/></label>
   <label className="wide">Observação<textarea value={bagDraft.note} maxLength={1000} onChange={e=>setBagDraft({...bagDraft,note:e.target.value})}/></label>
  </EditSheet>}
  {edit?.type==='airline'&&airDraft&&<EditSheet title={edit.index<0?'Nova companhia':'Regras da '+(airDraft.name||'companhia')} saving={saving} online={online} error={error} onCancel={close} onSave={saveAirline} onDelete={edit.index>=0?removeAirline:undefined} deleteLabel="Remover companhia">
   <label className="wide">Companhia<input value={airDraft.name} maxLength={80} onChange={e=>setAirDraft({...airDraft,name:e.target.value})}/></label>
   <label className="wide">Em que trecho pode entrar<input value={airDraft.legs} maxLength={200} onChange={e=>setAirDraft({...airDraft,legs:e.target.value})}/></label>
   <DimsInputs label="Item pessoal grátis" value={airDraft.personal} onChange={personal=>setAirDraft({...airDraft,personal})}/>
   <DimsInputs label="Bagagem de cabine" value={airDraft.cabin} onChange={cabin=>setAirDraft({...airDraft,cabin})}/>
   <label>Peso máximo da cabine (kg)<input inputMode="decimal" value={airDraft.kg} onChange={e=>setAirDraft({...airDraft,kg:e.target.value})}/></label>
   <label className="checkbox-field"><input type="checkbox" checked={airDraft.included} onChange={e=>setAirDraft({...airDraft,included:e.target.checked})}/>Cabine incluída na tarifa</label>
   <label className="wide">Como ter a cabine<input value={airDraft.cabinHow} maxLength={300} placeholder="Ex.: comprar Priority" onChange={e=>setAirDraft({...airDraft,cabinHow:e.target.value})}/></label>
   <label className="wide">Despachada<input value={airDraft.checked} maxLength={300} onChange={e=>setAirDraft({...airDraft,checked:e.target.value})}/></label>
   <label>Taxa no portão<input value={airDraft.gateFee} maxLength={100} onChange={e=>setAirDraft({...airDraft,gateFee:e.target.value})}/></label>
   <label>Fonte<input value={airDraft.source} maxLength={300} onChange={e=>setAirDraft({...airDraft,source:e.target.value})}/></label>
   <label className="wide">Observações<textarea value={airDraft.notes} maxLength={1000} onChange={e=>setAirDraft({...airDraft,notes:e.target.value})}/></label>
  </EditSheet>}
 </section>;
}
