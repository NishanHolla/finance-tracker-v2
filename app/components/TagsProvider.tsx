'use client';
import {createContext,useCallback,useContext,useEffect,useState} from 'react';
import {workspaceFetch} from '@/lib/workspaces/client';
type Catalog={tags:any[];rules:any[];loading:boolean;error:string;reload:()=>Promise<void>};
const Context=createContext<Catalog|null>(null);
export function TagsProvider({children}:{children:React.ReactNode}) {
 const [data,setData]=useState({tags:[] as any[],rules:[] as any[]}),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const reload=useCallback(async()=>{setLoading(true);try{const r=await workspaceFetch('/api/v1/tags');const d=await r.json();if(!r.ok)throw new Error(d.error);setData(d);setError('');}catch(e){setError(e instanceof Error?e.message:'Could not load tags');}finally{setLoading(false);}},[]);
 useEffect(()=>{void reload();const refresh=()=>void reload();window.addEventListener('finance-tags-changed',refresh);return()=>window.removeEventListener('finance-tags-changed',refresh);},[reload]);
 return <Context.Provider value={{...data,loading,error,reload}}>{children}</Context.Provider>;
}
export function useTags(){const value=useContext(Context);if(!value)throw new Error('Tags require an active workspace.');return value;}
export function tagsChanged(){window.dispatchEvent(new Event('finance-tags-changed'));}
