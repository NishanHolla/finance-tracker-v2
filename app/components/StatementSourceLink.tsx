'use client';
import {useState} from 'react';
import StatementViewer from './StatementViewer';
export default function StatementSourceLink({id}:{id?:string|null}){
 const [open,setOpen]=useState(false);if(!id)return null;
 return <><button type="button" onClick={()=>setOpen(true)} className="mt-1 block text-xs text-blue-700 underline">View original PDF</button>{open&&<StatementViewer id={id} onClose={()=>setOpen(false)}/>}</>;
}
