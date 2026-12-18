export type Channel = 'web' | 'email' | 'whatsapp' | 'voice';
export const CHANNELS: Channel[] = ['web', 'email', 'whatsapp', 'voice'];

export type Intent =
  | 'order_status'
  | 'refund'
  | 'password_reset'
  | 'billing'
  | 'shipping'
  | 'product_info'
  | 'cancel_account'
  | 'human_request'
  | 'complaint'
  | 'greeting'
  | 'other';

export interface Customer {
  id: string;
  name: string;
  tier: 'standard' | 'vip';
  email?: string;
}

export interface Entities {
  orderId?: string;
  email?: string;
  amount?: string;
}

export interface MessageMeta {
  intent?: Intent;
  confidence?: number;
  llm?: 'anthropic' | 'mock' | 'none';
}

export interface Message {
  role: 'user' | 'assistant' | 'agent';
  content: string;
  ts: number;
  meta?: MessageMeta;
}

export interface PendingAction {
  tool: 'refund';
  args: Record<string, string>;
  description: string;
}

export interface Session {
  id: string;
  channel: Channel;
  customer: Customer;
  messages: Message[];
  failedTurns: number;
  pendingAction?: PendingAction;
  escalated: boolean;
  handoffId?: string;
  context: { orderId?: string };
  createdAt: number;
  lastUserAt: number;
}

export interface TraceStep {
  stage: string;
  ms: number;
  status: 'ok' | 'flag' | 'skip';
  detail: string;
}

export interface Source {
  id: string;
  title: string;
  score: number;
}

export interface ToolResult {
  name: string;
  ok: boolean;
  summary: string;
}

export type Priority = 'normal' | 'high' | 'urgent';

export interface HandoffPacket {
  id: string;
  sessionId: string;
  channel: Channel;
  createdAt: number;
  priority: Priority;
  slaMinutes: number;
  status: 'open' | 'claimed' | 'resolved';
  summary: string;
  intent: Intent;
  entities: Entities;
  attempted: string[];
  sources: Source[];
  reasons: string[];
  transcript: Message[];
  customer: Customer;
  afterHours: boolean;
}

export interface EscalationDecision {
  escalate: boolean;
  reasons: string[];
  priority: Priority;
}

export interface PipelineResult {
  sessionId: string;
  reply: string;
  messages: Message[];
  intent: Intent;
  entities: Entities;
  sources: Source[];
  confidence: number;
  escalation: EscalationDecision;
  handoffId?: string;
  pendingAction?: PendingAction;
  trace: TraceStep[];
  llm: 'anthropic' | 'mock' | 'none';
  totalMs: number;
}
