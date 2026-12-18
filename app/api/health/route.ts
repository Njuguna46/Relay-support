import { NextResponse } from 'next/server';
import { kv } from '@/lib/kv';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({
    ok: true,
    store: kv.kind,
    llm: process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'mock',
    time: new Date().toISOString(),
  });
}
