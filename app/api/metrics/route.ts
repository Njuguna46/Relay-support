import { NextResponse } from 'next/server';
import { getMetrics } from '@/lib/analytics';
import { agentAuthorized } from '@/lib/auth';
import { listFeedback } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const [metrics, feedback] = await Promise.all([getMetrics(), listFeedback(20)]);
  return NextResponse.json({ metrics, recentNegativeFeedback: feedback.filter((f) => f.rating === 'down') });
}
