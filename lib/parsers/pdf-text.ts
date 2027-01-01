import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { InputError } from '../services/ledger-movements';

export type PdfSpan = { text: string; start: number; end: number; x: number; width: number; y?: number; height?: number; color?: string };
export type PdfRule={x1:number;y1:number;x2:number;y2:number};
export type PdfLine = { tableRules?:PdfRule[]; text: string; spans: PdfSpan[]; page: number; y?: number; height?: number; pageWidth?: number; pageHeight?: number };

export function lineFromText(text: string, page = 1): PdfLine {
  return { text, page, spans: [{ text, start: 0, end: text.length, x: 0, width: text.length * 5 }] };
}
export function lineX(line: PdfLine, offset: number): number {
  const span = line.spans.find(s => offset >= s.start && offset <= s.end) ?? line.spans[line.spans.length - 1];
  if (!span) return offset * 5;
  return span.x + Math.max(0, Math.min(1, (offset - span.start) / Math.max(1, span.end - span.start))) * span.width;
}

export async function extractPdfLines(bytes: Uint8Array, options: {colors?:boolean;tableLines?:boolean} = {}): Promise<PdfLine[]> {
  if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024) throw new InputError('Upload a PDF up to 10 MB.');
  if (Buffer.from(bytes.subarray(0, 1024)).indexOf('%PDF-') < 0) throw new InputError('The uploaded file is not a PDF.');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // Resolve the external ESM worker with Node rather than Webpack's require shim.
  const { createRequire } = await import(/* webpackIgnore: true */ 'node:module');
  const nodeRequire = createRequire(path.join(process.cwd(), 'package.json'));
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(nodeRequire.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, useWorkerFetch: false, disableFontFace: true,verbosity:pdfjs.VerbosityLevel.ERRORS });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { void task.destroy().catch(() => {}); reject(new InputError('PDF parsing timed out. Upload a smaller statement.')); }, 30000); });
    return await Promise.race([read(), timeout]);
    async function read() {
      const doc = await task.promise;
      if (doc.numPages > 300) throw new InputError('Upload at most 300 pages at a time.');
      const lines: PdfLine[] = [];
      let totalItems = 0;
      for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
        const page = await doc.getPage(pageNo);
        const content = await page.getTextContent();
        totalItems += content.items.length;
        if (totalItems > 500000) throw new InputError('This PDF is too complex. Split it into smaller files.');
        const colors=options.colors?await textColors(page,pdfjs.OPS):null;
        const rules=!options.colors&&options.tableLines!==false?await tableRules(page,pdfjs.OPS):undefined;
        let colorCursor=0;
        const itemColors=new Map<object,string>();
        if(colors)for(const item of content.items){if(!('str' in item)||!item.str.trim())continue;const normalized=paintText(item.str),index=colors.text.indexOf(normalized,colorCursor);if(index>=0){colorCursor=index+normalized.length;const runs=colors.runs.filter(run=>run.end>index&&run.start<colorCursor);const unique=new Set(runs.map(run=>run.color));if(unique.size===1)itemColors.set(item,[...unique][0]);}}
        const viewport=page.getViewport({scale:1});
        const items = content.items.filter((item): item is import('pdfjs-dist/types/src/display/api').TextItem => 'str' in item && Boolean(item.str.trim()));
        const groups: { y: number; items: typeof items }[] = [];
        for (const item of items.sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
          let group = groups[groups.length - 1];
          if (!group || Math.abs(group.y - item.transform[5]) > Math.max(1.5, Math.min(3, Math.abs(item.height) * 0.2))) { group = { y: item.transform[5], items: [] }; groups.push(group); }
          group.items.push(item);
        }
        for (const group of groups) {
          const spans: PdfSpan[] = [];
          let text = '';
          for (const item of group.items.sort((a, b) => a.transform[4] - b.transform[4])) {
            if (text) text += ' ';
            const start = text.length;
            text += item.str;
            spans.push({ text: item.str, start, end: text.length, x: item.transform[4], width: item.width, y:item.transform[5],height:Math.abs(item.height),...(itemColors.has(item)?{color:itemColors.get(item)}:{}) });
          }
          if (text.trim()) lines.push({ text, spans, page: pageNo,y:group.y,height:Math.max(...spans.map(span=>span.height||0)),pageWidth:viewport.width,pageHeight:viewport.height,...(group===groups[0]&&rules?.length?{tableRules:rules}:{}) });
        }
        page.cleanup();
      }
      if (!lines.length) throw new InputError('No readable text found. Scanned/image-only PDFs need OCR; upload a text-based statement.');
      return lines;
    }
  } catch (error) {
    if (error instanceof InputError) throw error;
    if (error instanceof Error && error.name === 'PasswordException') throw new InputError('This PDF is password-protected. Upload an unlocked copy.');
    throw new InputError('The PDF could not be read. Upload a valid text-based PDF.');
  } finally { if (timer) clearTimeout(timer); await task.destroy().catch(() => {}); }
}

export async function pdfUpload(request: Request): Promise<Uint8Array> {
  if (Number(request.headers.get('content-length') ?? 0) > 11 * 1024 * 1024) throw new InputError('Upload a PDF up to 10 MB.');
  const form = await request.formData(), file = form.get('file');
  if (!(file instanceof File) || file.size === 0 || file.size > 10 * 1024 * 1024) throw new InputError('Choose a PDF up to 10 MB.');
  return new Uint8Array(await file.arrayBuffer());
}

const paintText=(value:string)=>value.normalize('NFKC').replace(/\s+/g,'');
async function textColors(page:import('pdfjs-dist/types/src/display/api').PDFPageProxy,ops:typeof import('pdfjs-dist/legacy/build/pdf.mjs').OPS){
 const list=await page.getOperatorList({annotationMode:0}),runs:{start:number;end:number;color:string}[]=[];let text='',color='#000000';const stack:string[]=[];
 const hex=(values:number[])=>'#'+values.map(value=>Math.round(Math.max(0,Math.min(1,value))*255).toString(16).padStart(2,'0')).join('');
 for(let index=0;index<list.fnArray.length;index++){
  const operation=list.fnArray[index],args=list.argsArray[index];
  if(operation===ops.save)stack.push(color);
  else if(operation===ops.restore)color=stack.pop()||'#000000';
  else if(operation===ops.setFillRGBColor)color=typeof args[0]==='string'?args[0]:hex(args);
  else if(operation===ops.setFillGray)color=hex([args[0],args[0],args[0]]);
  else if(operation===ops.setFillCMYKColor){const [c,m,y,k]=args;color=hex([1-Math.min(1,c+k),1-Math.min(1,m+k),1-Math.min(1,y+k)]);}
  else if(operation===ops.setFillColorN)color='pattern';
  else if(operation===ops.showText||operation===ops.showSpacedText||operation===ops.nextLineShowText||operation===ops.nextLineSetSpacingShowText){
   const glyphs:unknown[]|undefined=args.find((arg:unknown)=>Array.isArray(arg));if(!glyphs)continue;
   const value=paintText(glyphs.map(glyph=>typeof glyph==='object'&&glyph!==null&&'unicode' in glyph&&typeof glyph.unicode==='string'?glyph.unicode:'').join(''));if(!value)continue;
   runs.push({start:text.length,end:text.length+value.length,color});text+=value;
  }
 }
 return {text,runs};
}

// Preserve ruled-table geometry in PDF coordinates for multiline bank rows.
async function tableRules(page:import('pdfjs-dist/types/src/display/api').PDFPageProxy,ops:typeof import('pdfjs-dist/legacy/build/pdf.mjs').OPS):Promise<PdfRule[]>{
 const list=await page.getOperatorList({annotationMode:0}),result:PdfRule[]=[];
 type Matrix=[number,number,number,number,number,number];
 let matrix:Matrix=[1,0,0,1,0,0];const stack:Matrix[]=[];
 const point=(x:number,y:number)=>[matrix[0]*x+matrix[2]*y+matrix[4],matrix[1]*x+matrix[3]*y+matrix[5]];
 const segment=(a:number[],b:number[])=>{if((Math.abs(a[0]-b[0])<.1||Math.abs(a[1]-b[1])<.1)&&Math.hypot(a[0]-b[0],a[1]-b[1])>15)result.push({x1:a[0],y1:a[1],x2:b[0],y2:b[1]});};
 for(let index=0;index<list.fnArray.length;index++){
  const op=list.fnArray[index],args=list.argsArray[index];
  if(op===ops.save)stack.push([...matrix]);
  else if(op===ops.restore)matrix=stack.pop()||[1,0,0,1,0,0];
  else if(op===ops.transform){const [a,b,c,d,e,f]=matrix,[g,h,i,j,k,l]=args;matrix=[a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f];}
  else if(op===ops.constructPath){
   const data=args[1]?.[0];if(!data)continue;
   let previous:number[]|null=null,first:number[]|null=null;
   for(let i=0;i<data.length;){
    const command=data[i++];
    if(command===0){previous=first=point(data[i++],data[i++]);}
    else if(command===1){const next=point(data[i++],data[i++]);if(previous)segment(previous,next);previous=next;}
    else if(command===2){i+=4;previous=point(data[i++],data[i++]);}
    else if(command===3){i+=2;previous=point(data[i++],data[i++]);}
    else if(command===4){if(previous&&first)segment(previous,first);previous=first;}
    else break;
   }
  }
 }
 return result;
}
