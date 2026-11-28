"use client";
import './trip.css';
export default function TripError({reset}:{error:Error;reset:()=>void}){
 return <main className="trip-app auth-page"><section className="recovery-card"><img src="/brand/app-icon-192.png" width="72" height="72" alt="Itinera"/><h1>A viagem online não abriu agora.</h1><p>Isso pode acontecer com uma conexão instável. Tentem novamente ou usem a cópia preparada neste aparelho.</p><div><button className="button green" onClick={reset}>Tentar novamente</button><a className="button" href="/offline.html">Abrir viagem salva</a></div><small>Seus dados e edições salvas continuam guardados.</small></section></main>;
}
