"use client";
import{BedDouble,Luggage,Plane,Train,Footprints,Landmark,Ticket,Utensils,ShieldCheck,PiggyBank,Wallet,ShoppingBag,type LucideIcon,type LucideProps}from'lucide-react';
import type{IconKey}from'../lib/trip-icon-keys';

// Os mesmos desenhos no Roteiro, no Mapa e nos Gastos.
export const TRIP_ICONS:Record<IconKey,LucideIcon>={stay:BedDouble,luggage:Luggage,flight:Plane,train:Train,food:Utensils,walk:Footprints,museum:Landmark,ticket:Ticket,insurance:ShieldCheck,reserve:PiggyBank,shopping:ShoppingBag,other:Wallet};
export function TripIcon({name,...props}:{name:IconKey}&LucideProps){const I=TRIP_ICONS[name]||Wallet;return <I aria-hidden="true" {...props}/>;}
