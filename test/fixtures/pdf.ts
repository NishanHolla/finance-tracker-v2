export function textPdf(pages: { text: string; x: number; y: number; color?:[number,number,number] }[][],size={width:1200,height:800},rules: {x1:number;y1:number;x2:number;y2:number}[][]=[]): Uint8Array {
  const objects: string[] = ['', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];
  const kids: string[] = [];
  for (const [pageIndex, lines] of pages.entries()) {
    const pageId = objects.length + 1, streamId = pageId + 1;
    kids.push(`${pageId} 0 R`);
    const escaped = (s: string) => s.replace(/([\\()])/g, '\\$1');
    const stream = (rules[pageIndex]??[]).map(r=>`${r.x1} ${r.y1} m ${r.x2} ${r.y2} l S`).join('\n')+'\n'+lines.map(l => `${(l.color||[0,0,0]).join(' ')} rg BT /F1 10 Tf 1 0 0 1 ${l.x} ${l.y} Tm (${escaped(l.text)}) Tj ET`).join('\n') + '\n';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.width} ${size.height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`);
  }
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  let pdf = '%PDF-1.4\n'; const offsets: number[] = [0];
  objects.forEach((value, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i+1} 0 obj\n${value}\nendobj\n`; });
  const start = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length+1}\n0000000000 65535 f \n` + offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
  pdf += `trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf));
}
