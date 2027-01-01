export type ExploreSortOrder='date-newest'|'date-oldest'|'amount-highest'|'amount-lowest';
type ExploreEntry={date:string;amount:number|string};

export function sortExploreEntries<T extends ExploreEntry>(entries:readonly T[],order:ExploreSortOrder):T[] {
 return [...entries].sort((a,b)=>{
  const byDate=String(b.date).localeCompare(String(a.date));
  const byAmount=Math.abs(Number(b.amount))-Math.abs(Number(a.amount));
  if(order==='date-oldest')return -byDate;
  if(order==='amount-highest')return byAmount||byDate;
  if(order==='amount-lowest')return -byAmount||byDate;
  return byDate;
 });
}
