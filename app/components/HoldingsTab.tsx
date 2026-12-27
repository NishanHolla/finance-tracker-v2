'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { GridColDef } from '@mui/x-data-grid';
import { PieChart } from '@mui/x-charts/PieChart';
import { ThemeProvider, createTheme } from '@mui/material';
import { Holding } from '../types';
import SearchableDataGrid from './SearchableDataGrid';

const chartTheme = createTheme({
  palette: { mode: 'light', primary: { main: '#2563eb' } },
  typography: { fontFamily: 'inherit' },
});

const MAX_SLICES = 8;

function shortScrip(name: string) {
  return name.length > 22 ? `${name.slice(0, 20)}…` : name;
}

/** Keep top N by value; fold the rest into Other. */
function toPieData(
  items: { id: number | string; label: string; value: number }[],
  maxSlices = MAX_SLICES
) {
  const positive = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  if (positive.length === 0) return [];
  if (positive.length <= maxSlices) {
    return positive.map((i, index) => ({ id: index, label: i.label, value: i.value }));
  }
  const top = positive.slice(0, maxSlices - 1);
  const otherValue = positive.slice(maxSlices - 1).reduce((s, i) => s + i.value, 0);
  return [
    ...top.map((i, index) => ({ id: index, label: i.label, value: i.value })),
    { id: maxSlices - 1, label: 'Other', value: otherValue },
  ];
}

export default function HoldingsTab({ holdings }: { holdings: Holding[] }) {
  const total = useMemo(
    () => holdings.reduce((sum, h) => sum + (h.valuation ?? 0), 0),
    [holdings]
  );

  const totalQty = useMemo(
    () => holdings.reduce((sum, h) => sum + Number(h.quantity || 0), 0),
    [holdings]
  );

  const quantityPie = useMemo(
    () =>
      toPieData(
        holdings.map((h) => ({
          id: h.id,
          label: shortScrip(h.scripName),
          value: Number(h.quantity || 0),
        }))
      ),
    [holdings]
  );

  const amountPie = useMemo(
    () =>
      toPieData(
        holdings.map((h) => ({
          id: h.id,
          label: shortScrip(h.scripName),
          value: Number(h.valuation || 0),
        }))
      ),
    [holdings]
  );

  const rows = useMemo(
    () =>
      holdings.map((h) => ({
        id: h.id,
        demat: h.account?.nickname || h.account?.product_name || `Account #${h.accountId}`,
        broker: h.account?.bank || '—',
        isin: h.isin,
        scrip: h.scripName,
        quantity: h.quantity,
        rate: h.rate,
        valuation: h.valuation,
        asOf: h.asOfDate ? new Date(h.asOfDate).toLocaleDateString() : '—',
      })),
    [holdings]
  );

  const columns: GridColDef[] = [
    { field: 'demat', headerName: 'Demat', flex: 1, minWidth: 140 },
    { field: 'broker', headerName: 'Broker', width: 120 },
    { field: 'isin', headerName: 'ISIN', width: 130 },
    { field: 'scrip', headerName: 'Scrip', flex: 1.2, minWidth: 160 },
    {
      field: 'quantity',
      headerName: 'Qty',
      width: 100,
      type: 'number',
    },
    {
      field: 'rate',
      headerName: 'Rate',
      width: 110,
      type: 'number',
      valueFormatter: (value: number | null) =>
        value == null ? '—' : `₹${Number(value).toLocaleString()}`,
    },
    {
      field: 'valuation',
      headerName: 'Valuation',
      width: 130,
      type: 'number',
      valueFormatter: (value: number | null) =>
        value == null ? '—' : `₹${Number(value).toLocaleString()}`,
    },
    { field: 'asOf', headerName: 'As of', width: 110 },
  ];

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Stock Holdings</h2>
          <p className="text-sm text-gray-600">
            All scrips across demat accounts · Total{' '}
            <span className="font-semibold text-gray-900">₹{total.toLocaleString()}</span>
            {totalQty > 0 && (
              <>
                {' '}
                · Qty <span className="font-semibold text-gray-900">{totalQty.toLocaleString()}</span>
              </>
            )}
          </p>
        </div>
        <Link
          href="/holdings-parser"
          className="inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Import Holdings PDF
        </Link>
      </div>

      {holdings.length > 0 && (
        <ThemeProvider theme={chartTheme}>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
            <div className="border border-gray-200 rounded-lg p-4 bg-white">
              <h3 className="text-sm font-semibold text-gray-900 mb-1">Distribution by quantity</h3>
              <p className="text-xs text-gray-500 mb-2">
                Share of units held{quantityPie.some((s) => s.label === 'Other') ? ' (top holdings; rest grouped as Other)' : ''}
              </p>
              {quantityPie.length === 0 ? (
                <p className="text-sm text-gray-500 py-12 text-center">No quantity data</p>
              ) : (
                <PieChart
                  series={[
                    {
                      data: quantityPie,
                      innerRadius: 40,
                      outerRadius: 100,
                      paddingAngle: 1,
                      cornerRadius: 3,
                      arcLabel: (item) =>
                        totalQty > 0 ? `${Math.round((item.value / totalQty) * 100)}%` : '',
                      arcLabelMinAngle: 20,
                      valueFormatter: (item) => `${Number(item.value).toLocaleString()} units`,
                    },
                  ]}
                  height={280}
                  margin={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  slotProps={{
                    legend: {
                      direction: 'vertical',
                      position: { vertical: 'middle', horizontal: 'end' },
                    },
                  }}
                />
              )}
            </div>

            <div className="border border-gray-200 rounded-lg p-4 bg-white">
              <h3 className="text-sm font-semibold text-gray-900 mb-1">Distribution by amount</h3>
              <p className="text-xs text-gray-500 mb-2">
                Share of portfolio valuation{amountPie.some((s) => s.label === 'Other') ? ' (top holdings; rest grouped as Other)' : ''}
              </p>
              {amountPie.length === 0 ? (
                <p className="text-sm text-gray-500 py-12 text-center">No valuation data</p>
              ) : (
                <PieChart
                  series={[
                    {
                      data: amountPie,
                      innerRadius: 40,
                      outerRadius: 100,
                      paddingAngle: 1,
                      cornerRadius: 3,
                      arcLabel: (item) =>
                        total > 0 ? `${Math.round((item.value / total) * 100)}%` : '',
                      arcLabelMinAngle: 20,
                      valueFormatter: (item) => `₹${Number(item.value).toLocaleString()}`,
                    },
                  ]}
                  height={280}
                  margin={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  slotProps={{
                    legend: {
                      direction: 'vertical',
                      position: { vertical: 'middle', horizontal: 'end' },
                    },
                  }}
                />
              )}
            </div>
          </div>
        </ThemeProvider>
      )}

      <SearchableDataGrid
        rows={rows}
        columns={columns}
        emptyMessage="No holdings yet. Create a demat account and import a holdings report."
      />
    </div>
  );
}
