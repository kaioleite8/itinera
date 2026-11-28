"use client";
import{lazy,Suspense,useEffect,useState}from'react';
import{readTripResponse,SessionExpiredError}from'../lib/trip-network';
import ThemeToggle from'./theme-toggle';
import LoginScreen from './login-screen';
import {isDeviceLocked,lockDevice,watchDeviceLock} from '../public/device-lock.js';
import'./trip.css';

// The shared data stays behind the authenticated API. Rendering the large
// itinerary in the browser avoids spending the Free Worker's CPU on every visit.
const TripApp=lazy(()=>import('./trip-app'));
type Snapshot=Awaited<ReturnType<typeof readTripResponse>>;

export default function TripBootstrap(){
 const[snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[locked,setLocked]=useState(false);
 useEffect(()=>watchDeviceLock(next=>{if(next){setSnapshot(null);setError('');setLocked(true);}}),[]);
 useEffect(()=>{
  if(locked||isDeviceLocked()){setSnapshot(null);setLocked(true);return;}
  let active=true,timeoutSignal:AbortSignal|null=null;
  const controller=new AbortController(),abort=()=>controller.abort();
  setError('');
  // Forward the helper's deadline to the same controller used on unmount.
  // Keep the listener until JSON finishes, so its timeout also covers the body.
  const request:typeof fetch=(input,init)=>{
   timeoutSignal=init?.signal||null;
   if(timeoutSignal?.aborted)controller.abort();
   else timeoutSignal?.addEventListener('abort',abort,{once:true});
   return fetch(input,{...init,signal:controller.signal});
  };
  readTripResponse(request).then(data=>{if(active)setSnapshot(data);}).catch(reason=>{
   if(active){if(reason instanceof SessionExpiredError){lockDevice();setLocked(true);return;}setError(reason instanceof Error?reason.message:'Não foi possível abrir a viagem agora.');}
  }).finally(()=>timeoutSignal?.removeEventListener('abort',abort));
  return()=>{active=false;controller.abort();};
 },[attempt,locked]);

 const loading=<main className="trip-app auth-page">
  <div className="auth-theme"><ThemeToggle/></div>
  <section className="recovery-card">
   <img src="/brand/app-icon-192.png" width="72" height="72" alt="Itinera"/>
   <span className="eyebrow">ITINERA</span>
   <h1>{error?'Vamos tentar abrir a viagem novamente?':'Abrindo a viagem de vocês…'}</h1>
   <p role={error?'alert':'status'}>{error||'Preparando o roteiro, os mapas e os gastos compartilhados.'}</p>
   <div>
    {error&&<button className="button green" onClick={()=>setAttempt(value=>value+1)}>Tentar novamente</button>}
    <a className="button" href="/offline.html">Abrir viagem salva</a>
    {error&&<button className="button" onClick={()=>location.reload()}>Entrar novamente</button>}
   </div>
   <small>A cópia preparada neste aparelho pode ser usada mesmo sem internet.</small>
   <noscript><p>Ativem o JavaScript no navegador para usar o aplicativo.</p></noscript>
  </section>
 </main>;
 return locked?<LoginScreen/>:snapshot?<Suspense fallback={loading}><TripApp initialState={snapshot.state} initialRevision={snapshot.revision} validatedAtLoad/></Suspense>:loading;
}
