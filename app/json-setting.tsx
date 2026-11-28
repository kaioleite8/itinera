"use client";
import{useEffect,useRef,useState,type ReactNode}from'react';
import{Drawer}from'vaul';
import{X,Check}from'lucide-react';
import{readJson}from'../lib/luggage-fit';

export type Patch=(bucket:string,key:string,value:any,baseValue:any,summary:string)=>Promise<boolean>;
export const CONFLICT='Alguém mudou isso agora, confira.';

/**
 * Lê um campo de settings guardado como texto JSON e salva o JSON inteiro com baseValue igual ao valor lido.
 * O Desfazer de 15 s vem do patch do app. Em conflito, o app recarrega os dados e aqui aparece o aviso.
 */
export function useJsonSetting<T>(settings:Record<string,any>,key:string,check:(v:any)=>boolean,patch:Patch){
 const raw=settings[key]??null,data=readJson<T>(raw,check),latest=useRef(raw);latest.current=raw;
 const[notice,setNotice]=useState('');
 async function save(next:T,summary:string,base:any=raw):Promise<true|string>{
  const value=JSON.stringify({...next as any,updatedAt:new Date().toISOString().slice(0,10)});
  if(await patch('settings',key,value,base,summary)){setNotice('');return true;}
  await new Promise(r=>setTimeout(r,0));
  if(latest.current!==base){setNotice(CONFLICT);return CONFLICT;}
  return 'Não foi salvo. Confiram a internet e tentem de novo.';
 }
 return{data,raw,save,notice,clearNotice:()=>setNotice('')};
}

/** Folha que sobe de baixo, com campos grandes, para editar um item. */
export function EditSheet({title,eyebrow,saving,online,error,onCancel,onSave,onDelete,deleteLabel,children}:{title:string;eyebrow?:string;saving:boolean;online:boolean;error:string;onCancel:()=>void;onSave:()=>void;onDelete?:()=>void;deleteLabel?:string;children:ReactNode}){
 const[root,setRoot]=useState<HTMLElement|null>(null);
 useEffect(()=>{setRoot(document.querySelector('main.trip-app') as HTMLElement|null);},[]);
 return <Drawer.Root open dismissible={false} handleOnly repositionInputs={false}><Drawer.Portal container={root}><Drawer.Overlay className="sheet-overlay" onClick={()=>{if(!saving)onCancel();}}/><Drawer.Content className="edit-modal edit-sheet json-sheet" aria-describedby={undefined} onEscapeKeyDown={e=>{e.preventDefault();if(!saving)onCancel();}}><div className="sheet-handle" aria-hidden="true"/><div className="modal-heading"><div><span className="eyebrow">{eyebrow||'ALTERAÇÃO COMPARTILHADA'}</span><Drawer.Title>{title}</Drawer.Title></div><button className="icon-button" type="button" aria-label="Fechar edição" onClick={onCancel} disabled={saving}><X/></button></div><form onSubmit={e=>{e.preventDefault();onSave();}}><div className="form-grid json-form">{children}</div>{error&&<p className="route-error json-error" role="alert">{error}</p>}<div className="modal-footer">{onDelete&&<button className="delete-button" type="button" onClick={onDelete} disabled={saving||!online}>{deleteLabel||'Remover'}</button>}<span>Salva para quem tem acesso</span><button className="button" type="button" onClick={onCancel} disabled={saving}>Cancelar</button><button className="button green" type="submit" disabled={!online||saving}><Check size={16}/>{saving?'Salvando…':'Salvar'}</button></div></form></Drawer.Content></Drawer.Portal></Drawer.Root>;
}

/** Campo de número que aceita vazio (vira null) e vírgula decimal. */
export const numText=(n:number|null|undefined)=>typeof n==='number'&&Number.isFinite(n)?String(n).replace('.',','):'';
export function parseNum(text:string):number|null|undefined{const t=text.trim().replace(',','.');if(!t)return null;const n=Number(t);return Number.isFinite(n)&&n>=0&&n<1000?n:undefined;}
export const slug=(s:string)=>(s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')||'item').slice(0,40)+'_'+Math.random().toString(36).slice(2,6);
