export type StayTextField = 'room'|'occupancy'|'bathroom'|'breakfast'|'payment'|'cancellation'|'luggage'|'access'|'sourceNote'|'notes';
export type StayListField = 'included'|'notIncluded'|'paidExtras'|'toConfirm';
export type StayDetails = {version:1}&Record<StayTextField,string>&Record<StayListField,string[]>;
export const STAY_TEXT_FIELDS:readonly StayTextField[];
export const STAY_LIST_FIELDS:readonly StayListField[];
export function stayDetailsKey(city:string):string;
export function emptyStayDetails():StayDetails;
export function parseStayDetails(raw:unknown):StayDetails;
export function serializeStayDetails(value:StayDetails):string;
