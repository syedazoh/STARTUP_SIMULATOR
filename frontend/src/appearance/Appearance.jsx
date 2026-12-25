'use client';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {DEFAULT_APPEARANCE,normalizeAppearance,resolveTheme} from './preferences.mjs';
const KEY='startup-appearance',EVENT='startup-appearance-change';
function read(){try{const shared=document.cookie.split('; ').find(row=>row.startsWith('startup_appearance='));if(shared)return normalizeAppearance({...JSON.parse(decodeURIComponent(shared.slice('startup_appearance='.length))),preset:'glass',palette:'autosim'})}catch{}try{const saved=localStorage.getItem(KEY);return saved?normalizeAppearance({...JSON.parse(saved),preset:'glass',palette:'autosim'}):normalizeAppearance({...DEFAULT_APPEARANCE,mode:localStorage.getItem('startup-landing-theme')||'dark'})}catch{return {...DEFAULT_APPEARANCE}}}

export function useAppearance(){
 const [preferences,setPreferences]=useState(DEFAULT_APPEARANCE),[dark,setDark]=useState(true);
 useEffect(()=>{const media=matchMedia('(prefers-color-scheme: dark)');setDark(media.matches);setPreferences(read());const sync=event=>setPreferences(event.detail||read()),system=()=>setDark(media.matches);window.addEventListener(EVENT,sync);window.addEventListener('storage',sync);media.addEventListener('change',system);return()=>{window.removeEventListener(EVENT,sync);window.removeEventListener('storage',sync);media.removeEventListener('change',system)}},[]);
 function update(patch){const next=normalizeAppearance({...preferences,...patch,preset:'glass',palette:'autosim'});try{localStorage.setItem(KEY,JSON.stringify(next));localStorage.removeItem('startup-landing-theme')}catch{}try{document.cookie=`startup_appearance=${encodeURIComponent(JSON.stringify(next))}; Path=/; SameSite=Lax; Max-Age=31536000${location.protocol==='https:'?'; Secure':''}`}catch{}window.dispatchEvent(new CustomEvent(EVENT,{detail:next}));setPreferences(next)}
 return {preferences,theme:resolveTheme(preferences.mode,dark),update};
}
export default function Appearance(){
 const {theme,update}=useAppearance();const [host,setHost]=useState(null);const [squashing,setSquashing]=useState(false);const [onLanding,setOnLanding]=useState(false);
 useEffect(()=>{const move=event=>setHost(event.detail||null);window.addEventListener('startup-immersive-change',move);return()=>window.removeEventListener('startup-immersive-change',move)},[]);
 useEffect(()=>{const check=()=>setOnLanding(Boolean(document.querySelector('.launch-page')));check();const observer=new MutationObserver(check);observer.observe(document.body,{childList:true,subtree:true});return()=>observer.disconnect()},[]);
 useEffect(()=>{document.documentElement.dataset.appearance='glass';document.documentElement.dataset.palette='autosim';document.documentElement.dataset.interfaceTheme=theme;document.documentElement.style.colorScheme=theme},[theme]);
 if(onLanding)return null;
 const toggle=()=>{setSquashing(true);update({mode:theme==='dark'?'light':'dark'});setTimeout(()=>setSquashing(false),340)};
 const content=<div className="appearance-dock" aria-label="Theme toggle"><button type="button" className="theme-quick-toggle ux-toggle-squash" data-squashing={squashing?'true':'false'} aria-label={`Switch to ${theme==='dark'?'light':'dark'} theme`} onClick={toggle}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d={theme==='dark'?'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0':'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z'}/></svg><span>{theme==='dark'?'Light':'Dark'} mode</span></button></div>;
 return host?createPortal(content,host):content;
}
