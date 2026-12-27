import { NextResponse } from 'next/server';
export async function POST() { return NextResponse.json({ error: 'Import bank statements and match the existing entries in Transactions → Own-account transfers. Manual movements are disabled.' }, { status: 405 }); }
