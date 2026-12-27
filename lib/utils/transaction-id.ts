import crypto from 'crypto';

export function calculateTxnId(opts: {
  date: string | Date;
  direction: string;
  amount: number | string;
  description: string;
}): string {
  const d = new Date(opts.date);
  const dateStr = !isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : String(opts.date || '').trim().slice(0, 10);
  const dirStr = String(opts.direction || '').toUpperCase().trim();
  const amtStr = Number(opts.amount || 0).toFixed(2);
  const descStr = String(opts.description || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  const key = `${dateStr}|${dirStr}|${amtStr}|${descStr}`;
  return 'txid_' + crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
}
