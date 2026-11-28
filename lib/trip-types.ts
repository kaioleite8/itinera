export type Place = { id:string; city:string; name:string; address:string; lat:number|null; lng:number|null; accuracy?:string; source?:string; note?:string; category?:string };
export type Stop = { id:string; placeId:string; title?:string; time:string; duration:number; kind:string; fixed?:boolean; timeLocked?:boolean; status:string; notes:string; travelMode?:string; travelMin?:number; travelMax?:number; costNote?:string; travelNote?:string; travelHidden?:boolean };
export type Day = { id:string; date:string; city:string; title:string; notes:string; luggage:string; stops:Stop[]; scenario?:string };
export type City = { id:string; name:string; country:string; hotelId:string; arrival:string; departure:string; checkin:string; checkout:string; notes:string; status:string };
export type BudgetItem = { id:string; label:string; city:string; category:string; amount:number|null; currency:string; quantity:number; share:number; paid:boolean; actual?:boolean; enabled:boolean; scenario?:string; date?:string; rule?:string; note:string; source?:string };
export type TripState = { places:Record<string,Place>; days:Record<string,Day>; cities:Record<string,City>; budget:Record<string,BudgetItem>; settings:Record<string,any>; checklist:Record<string,any>; cityNotes:Record<string,string> };
// Um único roteiro. O campo `scenario` continua existindo nos dados por compatibilidade.
export const SCENARIOS = [{id:'main',label:'Roteiro',arrival:'',days:0,nights:0,attempt:1,board:''}];
export const SCENARIO_IDS = SCENARIOS.map(s=>s.id);
export const DEFAULT_SCENARIO = 'main';
