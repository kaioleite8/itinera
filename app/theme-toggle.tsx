"use client";
import{useEffect,useState}from'react';
import{Moon,Sun}from'lucide-react';
export default function ThemeToggle(){
 const[dark,setDark]=useState(false);
 useEffect(()=>{const update=()=>{let value=false;try{value=localStorage.getItem('itinera-theme')==='dark';}catch{}setDark(value);document.documentElement.dataset.theme=value?'dark':'light';};update();const sync=(event:StorageEvent)=>{if(event.key==='itinera-theme')update();};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);},[]);
 function toggle(){const value=!dark;setDark(value);document.documentElement.dataset.theme=value?'dark':'light';try{localStorage.setItem('itinera-theme',value?'dark':'light');}catch{}}
 return <button className="icon-button theme-toggle" aria-label={dark?'Ativar modo claro':'Ativar modo escuro'} title={dark?'Modo claro azul':'Modo escuro laranja'} aria-pressed={dark} onClick={toggle}>{dark?<Sun size={20}/>:<Moon size={20}/>}</button>;
}
