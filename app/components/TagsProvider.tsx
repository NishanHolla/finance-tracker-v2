'use client';
import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {workspaceFetch} from '@/lib/workspaces/client';
type Catalog={tags:any[];rules:any[];loading:boolean;error:string;reload:()=>Promise<void>};
const Context=createContext<Catalog|null>(null);
export function TagsProvider({children}:{children:React.ReactNode}) {
 const [data,setData]=useState({tags:[] as any[],rules:[] as any[]}),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const sequence=useRef(0);
 const reload=useCallback(async()=>{
  const request=++sequence.current;setLoading(true);setError('');
  try{
   for(let attempt=0;attempt<2;attempt++){
    try{
     const response=await workspaceFetch('/api/v1/tags');const catalog=await response.json();if(!response.ok)throw new Error(catalog.error||'Could not load classifications.');
     if(!Array.isArray(catalog.tags)||!catalog.tags.length)throw new Error('No classification options were returned. Retry loading classifications.');
     if(request===sequence.current){setData({tags:catalog.tags,rules:Array.isArray(catalog.rules)?catalog.rules:[]});setError('');}return;
    }catch(e){
     if(request!==sequence.current)return;
     if(attempt===1)throw e;
     await new Promise(resolve=>setTimeout(resolve,600));
    }
   }
  }catch(e){if(request===sequence.current)setError(e instanceof Error?e.message:'Could not load classifications.');}
  finally{if(request===sequence.current)setLoading(false);}
 },[]);
 useEffect(()=>{void reload();const refresh=()=>void reload();window.addEventListener('finance-tags-changed',refresh);return()=>{sequence.current++;window.removeEventListener('finance-tags-changed',refresh);};},[reload]);
 return <Context.Provider value={{...data,loading,error,reload}}>{children}</Context.Provider>;
}
export function useTags(){const value=useContext(Context);if(!value)throw new Error('Tags require an active workspace.');return value;}
export function tagsChanged(){window.dispatchEvent(new Event('finance-tags-changed'));}
