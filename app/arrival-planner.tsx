"use client";
import type{TripState}from'../lib/trip-types';
import ArrivalHubs from'./arrival-hubs';

/** Chegada: cidades de chegada, voos anotados e o caminho até a primeira hospedagem. */
export default function ArrivalPlanner({state,scenario,online,saving,patch,onEditing}:{state:TripState;scenario:string;online:boolean;saving:boolean;patch:any;onScenario?:(id:string)=>void;onBudget?:()=>void;onEditing:(v:boolean)=>void;onDay?:(id:string)=>void}){
 return <><div className="page-heading"><div><h1>Chegada</h1><p>Voos anotados por cidade de chegada e o caminho até o destino.</p></div></div><ArrivalHubs state={state} scenario={scenario} online={online} saving={saving} patch={patch} onEditing={onEditing}/></>;
}
