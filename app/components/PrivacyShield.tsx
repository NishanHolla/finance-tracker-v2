'use client';
import {useEffect,useRef,useState} from 'react';
const STORAGE='finance-privacy-hidden';
export default function PrivacyShield(){
 const [hidden,setHidden]=useState(true),[ready,setReady]=useState(false);
 const shield=useRef<HTMLDialogElement>(null);
 function hide(){setHidden(true);try{sessionStorage.setItem(STORAGE,'1');}catch{}}
 function reveal(){setHidden(false);try{sessionStorage.removeItem(STORAGE);}catch{}}
 useEffect(()=>{try{setHidden(sessionStorage.getItem(STORAGE)==='1');}catch{setHidden(false);}setReady(true);},[]);
 useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.altKey&&event.code==='KeyH'){event.preventDefault();event.stopPropagation();hide();}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);},[]);
 useEffect(()=>{if(hidden){if(!shield.current?.open)shield.current?.showModal();}else shield.current?.close();},[hidden]);
 return <>
  <button type="button" onClick={hide} aria-label="Hide financial details" title="Hide financial details (Alt + H)" aria-keyshortcuts="Alt+H" className="fixed bottom-5 right-5 z-[9999] flex h-12 w-12 items-center justify-center rounded-full bg-gray-900 text-white shadow-lg ring-2 ring-white"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button>
  <dialog ref={shield} onCancel={event=>event.preventDefault()} aria-labelledby="privacy-title" className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-gray-950 p-6 text-white backdrop:bg-gray-950"><div className="flex h-full flex-col items-center justify-center gap-5"><h2 id="privacy-title" className="text-2xl font-semibold">Screen hidden</h2><p className="text-sm text-gray-300">Your financial details are covered.</p><button type="button" disabled={!ready} onClick={reveal} className="rounded-lg bg-white px-5 py-3 font-medium text-gray-950 disabled:opacity-50">Show finances</button></div></dialog>
 </>;
}
