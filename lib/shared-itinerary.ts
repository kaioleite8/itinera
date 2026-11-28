import type{TripState,Day}from'./trip-types';
// Um registro de dia por data. Mantido como ponto único caso dados antigos tragam ids diferentes.
export function resolveDayId(id:string){return id;}
export const sharedDay=(day:Day)=>!day.scenario;
export function normalizeSharedDays(state:TripState):TripState{return state;}
