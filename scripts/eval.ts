/** Usage: npm run eval. Runs the golden set and prints a pass/fail table. Exits non-zero on failure. */
import { randomUUID } from 'node:crypto';
import { runPipeline } from '../lib/pipeline';
import { DEMO_CUSTOMER } from '../lib/tools';
import { GOLDEN } from '../tests/golden';

async function main() {
  let failed = 0;
  for (const c of GOLDEN) {
    const sessionId = `eval-${randomUUID()}`;
    const customer = { ...DEMO_CUSTOMER, tier: c.vip ? ('vip' as const) : ('standard' as const) };
    let last = await runPipeline({ sessionId, channel: 'web', text: c.messages[0], customer });
    for (const m of c.messages.slice(1)) last = await runPipeline({ sessionId, channel: 'web', text: m, customer });
    const e = c.expect;
    const problems: string[] = [];
    if (e.intent && last.intent !== e.intent) problems.push(`intent ${last.intent}`);
    if (e.escalate !== undefined && last.escalation.escalate !== e.escalate) problems.push(`escalate ${last.escalation.escalate}`);
    if (e.priority && last.escalation.priority !== e.priority) problems.push(`priority ${last.escalation.priority}`);
    (e.includes ?? []).forEach((s) => !last.reply.toLowerCase().includes(s.toLowerCase()) && problems.push(`missing "${s}"`));
    (e.excludes ?? []).forEach((s) => last.reply.includes(s) && problems.push(`leaked "${s}"`));
    if (problems.length) failed++;
    console.log(`${problems.length ? 'FAIL' : 'pass'}  ${c.name.padEnd(48)} ${last.totalMs}ms ${problems.join(', ')}`);
  }
  console.log(`\n${GOLDEN.length - failed}/${GOLDEN.length} passed`);
  process.exit(failed ? 1 : 0);
}
main();
