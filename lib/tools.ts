import { kv } from './kv';
import type { Customer, Entities, Intent, PendingAction, ToolResult } from './types';

export const DEMO_CUSTOMER: Customer = { id: 'cust_demo', name: 'Amina', tier: 'standard', email: 'amina@example.com' };

interface Order {
  id: string;
  ownerId: string;
  status: 'processing' | 'shipped' | 'delivered';
  total: number;
  carrier?: string;
  tracking?: string;
  etaDays?: number;
  deliveredDaysAgo?: number;
}

/** Stand-in for your order system. Replace with real API calls. */
const ORDERS: Record<string, Order> = {
  'ORD-10042': { id: 'ORD-10042', ownerId: 'cust_demo', status: 'shipped', total: 89, carrier: 'DHL', tracking: 'DHL4417820', etaDays: 2 },
  'ORD-10043': { id: 'ORD-10043', ownerId: 'cust_demo', status: 'delivered', total: 45.5, deliveredDaysAgo: 5 },
  'ORD-10044': { id: 'ORD-10044', ownerId: 'cust_demo', status: 'processing', total: 120 },
  'ORD-10045': { id: 'ORD-10045', ownerId: 'cust_demo', status: 'delivered', total: 60, deliveredDaysAgo: 45 },
  'ORD-20001': { id: 'ORD-20001', ownerId: 'cust_other', status: 'shipped', total: 33, carrier: 'FedEx', tracking: 'FX9921', etaDays: 1 },
};

export const REFUND_WINDOW_DAYS = 30;
const money = (n: number) => `$${n.toFixed(2)}`;
export const maskEmail = (e: string) => {
  const [u, d] = e.split('@');
  return `${u[0] ?? ''}***@${d ?? ''}`;
};

/** Permission check: a customer can only see their own orders. Same answer for "missing" and "not yours". */
function findOrder(id: string, c: Customer): Order | null {
  const o = ORDERS[id];
  return o && o.ownerId === c.id ? o : null;
}
const notFound = (id: string): ToolResult => ({
  name: 'order_lookup',
  ok: false,
  summary: `I can't find an order ${id} on your account. Please check the number in your confirmation email.`,
});

export interface ToolRun {
  results: ToolResult[];
  pending?: PendingAction;
  missing?: string;
}

export async function runTools(intent: Intent, e: Entities, customer: Customer): Promise<ToolRun> {
  const results: ToolResult[] = [];

  if (intent === 'order_status') {
    if (!e.orderId) return { results, missing: 'an order number (it looks like ORD-12345)' };
    const o = findOrder(e.orderId, customer);
    if (!o) return { results: [notFound(e.orderId)] };
    let summary: string;
    if (o.status === 'shipped') {
      const eta = new Date(Date.now() + (o.etaDays ?? 3) * 86400000).toDateString();
      summary = `Order ${o.id} has shipped with ${o.carrier} (tracking ${o.tracking}). Estimated delivery: ${eta}.`;
    } else if (o.status === 'delivered') {
      summary = `Order ${o.id} was delivered ${o.deliveredDaysAgo} days ago.`;
    } else {
      summary = `Order ${o.id} is being prepared and has not shipped yet.`;
    }
    results.push({ name: 'get_order_status', ok: true, summary });
    return { results };
  }

  if (intent === 'refund') {
    if (!e.orderId) return { results, missing: 'the order number you want refunded (it looks like ORD-12345)' };
    const o = findOrder(e.orderId, customer);
    if (!o) return { results: [notFound(e.orderId)] };
    if (await kv.get(`refund:${o.id}`)) {
      return { results: [{ name: 'check_refund', ok: false, summary: `A refund for ${o.id} has already been submitted.` }] };
    }
    if (o.status !== 'delivered') {
      return {
        results: [{ name: 'check_refund', ok: false, summary: `Order ${o.id} has not been delivered yet, so it can't be refunded. If you no longer want it, our team can help cancel it.` }],
      };
    }
    if ((o.deliveredDaysAgo ?? 0) > REFUND_WINDOW_DAYS) {
      return {
        results: [{ name: 'check_refund', ok: false, summary: `Order ${o.id} was delivered ${o.deliveredDaysAgo} days ago, which is outside the ${REFUND_WINDOW_DAYS} day refund window.` }],
      };
    }
    const description = `Refund ${money(o.total)} for ${o.id} to the original payment method`;
    return {
      results: [
        {
          name: 'check_refund',
          ok: true,
          summary: `Order ${o.id} is eligible for a refund of ${money(o.total)} (delivered ${o.deliveredDaysAgo} days ago, within the ${REFUND_WINDOW_DAYS} day window). Reply yes to confirm the refund, or no to cancel.`,
        },
      ],
      pending: { tool: 'refund', args: { orderId: o.id, amount: String(o.total) }, description },
    };
  }

  if (intent === 'password_reset') {
    const email = e.email ?? customer.email;
    if (!e.email) return { results, missing: 'the email address on your account' };
    // Same message whether or not the account exists, to prevent account enumeration.
    results.push({
      name: 'send_password_reset',
      ok: true,
      summary: `If an account exists for ${maskEmail(email ?? e.email)}, a password reset link has been sent. The link expires in 60 minutes.`,
    });
    return { results };
  }

  return { results };
}

/** Runs a state-changing action the customer explicitly confirmed. */
export async function executePending(p: PendingAction, customer: Customer): Promise<ToolResult> {
  if (p.tool === 'refund') {
    const o = findOrder(p.args.orderId, customer);
    if (!o) return notFound(p.args.orderId);
    const key = `refund:${o.id}`;
    if (await kv.get(key)) return { name: 'refund', ok: false, summary: `A refund for ${o.id} has already been submitted.` };
    // TTL keeps the public demo repeatable. Remove it when wired to a real refunds API.
    await kv.set(key, new Date().toISOString(), 3600);
    return {
      name: 'refund',
      ok: true,
      summary: `Done. Your refund of ${money(o.total)} for ${o.id} has been submitted. It reaches your original payment method within 5-7 business days.`,
    };
  }
  return { name: 'unknown', ok: false, summary: 'That action is not available.' };
}
