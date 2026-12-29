'use client';
type Report={view:string;from:string;to:string;account:string;workspace:string;entries?:string;filename:string};
export async function downloadInsightsPdf(root:HTMLElement,report:Report,signal:AbortSignal){
 const [{jsPDF},{toPng}]=await Promise.all([import('jspdf'),import('html-to-image')]);
 const check=()=>{if(signal.aborted||sessionStorage.getItem('finance-privacy-hidden')==='1')throw new DOMException('Export cancelled','AbortError');};
 check();await document.fonts.ready;
 const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 doc.setProperties({title:`Finance Tracker - Insights - ${report.view}`,subject:`${report.from} to ${report.to}`,creator:'Finance Tracker'});
 const width=186,top=14,bottom=282;let y=top;
 const context=document.createElement('div');context.style.cssText=`position:fixed;left:-10000px;top:0;width:${Math.max(root.clientWidth,600)}px;padding:24px;background:#fff;color:#172033;font-family:inherit;box-sizing:border-box;`;
 for(const [text,size,weight] of [[`Finance Tracker / Insights / ${report.view}`,24,650],[`Period: ${report.from} to ${report.to} | India | INR`,14,500],[`Workspace: ${report.workspace} | Account: ${report.account}`,14,400],[`Generated: ${new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST`,12,400],[report.entries||'Current view, selected filters and chart settings.',12,400],['Recorded bank flows; statement coverage is unverified. This report is not a tax statement.',12,400]] as [string,number,number][]){const p=document.createElement('p');p.textContent=text;p.style.cssText=`font-size:${size}px;font-weight:${weight};line-height:1.5;margin:0 0 8px;`;context.appendChild(p);}
 document.body.appendChild(context);
 const visible=(element:HTMLElement)=>!element.hasAttribute('data-pdf-ignore')&&element.getBoundingClientRect().width>0&&element.getBoundingClientRect().height>0;
 const blocks=[context,...Array.from(root.children).filter((node):node is HTMLElement=>node instanceof HTMLElement&&visible(node))];
 try{
  for(const block of blocks){
   check();
   const source=await toPng(block,{pixelRatio:2,cacheBust:false,backgroundColor:getComputedStyle(block).backgroundColor==='rgba(0, 0, 0, 0)'?getComputedStyle(document.documentElement).getPropertyValue('--app-surface').trim()||'#fff':undefined,filter:node=>!(node instanceof HTMLElement&&node.hasAttribute('data-pdf-ignore'))});
   check();const image=new Image();image.src=source;await image.decode();check();
   const fullHeight=image.naturalHeight/image.naturalWidth*width;
   if(fullHeight<=bottom-top){if(y+fullHeight>bottom){doc.addPage();y=top;}doc.addImage(source,'PNG',12,y,width,fullHeight,undefined,'FAST');y+=fullHeight+5;continue;}
   // Long tables/sections are split across A4 pages rather than shrunk into unreadable text.
   let offset=0;
   while(offset<image.naturalHeight){
    check();if(y>top){doc.addPage();y=top;}
    const pixelsPerMm=image.naturalWidth/width;
    const height=Math.min(image.naturalHeight-offset,Math.floor((bottom-top)*pixelsPerMm));
    const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=height;
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Could not render PDF page.');
    ctx.drawImage(image,0,offset,image.naturalWidth,height,0,0,image.naturalWidth,height);
    doc.addImage(canvas.toDataURL('image/png'),'PNG',12,y,width,height/pixelsPerMm,undefined,'FAST');
    offset+=height;y+=height/pixelsPerMm+5;canvas.width=0;canvas.height=0;
   }
  }
  check();const pages=doc.getNumberOfPages();
  for(let i=1;i<=pages;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(100);doc.text(`Finance Tracker | ${report.from} to ${report.to}`,12,291);doc.text(`${i} / ${pages}`,198,291,{align:'right'});}
  check();doc.save(report.filename);
 }finally{context.remove();}
}
