'use client';

import { workspaceFetch } from '@/lib/workspaces/client';

import { useEffect, useRef, useState } from 'react';

type Quote = { perGram: string; updatedAt: string };

export default function GoldRateSettings({ onSaved }: { onSaved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rate, setRate] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function open() {
    setError('');
    setNotice('');
    setRate('');
    setQuote(null);
    dialog.current?.showModal();
    setLoading(true);
    try {
      const response = await workspaceFetch('/api/v1/gold-rate', { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load the saved gold rate.');
      const data = await response.json();
      setQuote(data.rate);
      setRate(data.rate?.perGram ?? '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load gold rate.'); }
    finally { setLoading(false); }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await workspaceFetch('/api/v1/gold-rate', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ perGram: rate.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save gold rate.');
      setQuote(data.rate);
      setNotice('Gold rate saved. Gold valuations have been refreshed.');
      dialog.current?.close();
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save gold rate.'); }
    finally { setSaving(false); }
  }

  // Native modal provides focus containment, Escape support and focus restoration.
  useEffect(() => { const element = dialog.current; return () => element?.close(); }, []);

  return <>
    <button type="button" onClick={open} className="inline-flex items-center justify-center rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100">Gold rate</button>
    <span role="status" className="sr-only">{notice}</span>
    <dialog ref={dialog} aria-labelledby="gold-rate-heading" className="m-auto w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-xl backdrop:bg-black/40">
      <form onSubmit={save} className="space-y-4">
        <h2 id="gold-rate-heading" className="text-xl font-semibold text-gray-900">Current gold rate</h2>
        <p className="text-sm text-gray-600">Set the price per gram for the purity of gold you track. This one rate applies to all your gold accounts; use matching purity throughout.</p>
        <div>
          <label htmlFor="gold-rate" className="mb-1 block text-sm font-medium text-gray-700">Rate per gram (INR)</label>
          <input id="gold-rate" type="number" min="0.01" max="99999999.99" step="0.01" required value={rate} onChange={e => setRate(e.target.value)} disabled={loading || saving} className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900" placeholder="Enter rate" />
        </div>
        <p className="text-sm text-gray-600">Gold value = weight in grams × this rate. Manually entered values remain stored as a fallback. Rates do not update automatically.</p>
        <p className="text-sm text-gray-500">{loading ? 'Loading saved rate…' : quote ? `Last updated: ${new Date(quote.updatedAt).toLocaleString()}` : 'No rate saved yet.'}</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" disabled={saving} onClick={() => dialog.current?.close()} className="rounded-md border border-gray-300 px-4 py-2 text-gray-700">Cancel</button>
          <button type="submit" disabled={loading || saving} className="rounded-md bg-amber-700 px-4 py-2 font-medium text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save rate'}</button>
        </div>
      </form>
    </dialog>
  </>;
}
