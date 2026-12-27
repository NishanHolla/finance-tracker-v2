import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

type StatementRow = {
  date: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
};

export async function POST(request: NextRequest) {
  try {
    const rows = (await request.json()) as StatementRow[];
    const header = ['Date', 'Description', 'Debit', 'Credit', 'Balance'];
    const lines = [
      header.join(','),
      ...rows.map((row) =>
        [row.date, row.description, row.debit, row.credit, row.balance]
          .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`)
          .join(','),
      ),
    ];

    return new NextResponse(lines.join('\n'), {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename=transactions.csv',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to generate CSV';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
