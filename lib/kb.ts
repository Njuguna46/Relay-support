export interface Article {
  id: string;
  title: string;
  tags: string[];
  body: string;
}

/**
 * Sample knowledge base for a fictional store. In production, ingest your help
 * center into a vector store (see README) and keep the same Article shape.
 */
export const KB: Article[] = [
  {
    id: 'kb-refunds',
    title: 'Refund policy and timing',
    tags: ['refund', 'money back', 'return', 'reimbursement'],
    body: 'You can request a refund within 30 days of delivery. Items must be unused and in their original packaging. Approved refunds are returned to your original payment method within 5-7 business days.',
  },
  {
    id: 'kb-returns',
    title: 'How to return an item',
    tags: ['return', 'send back', 'label', 'exchange'],
    body: 'To return an item, open your order and choose Start a return. We email a prepaid return label. Once the parcel is scanned by the carrier we process your refund or exchange.',
  },
  {
    id: 'kb-shipping',
    title: 'Shipping options and delivery times',
    tags: ['shipping', 'delivery', 'express', 'standard', 'free shipping'],
    body: 'Standard shipping takes 3-5 business days. Express shipping takes 1-2 business days. Orders over $50 qualify for free standard shipping.',
  },
  {
    id: 'kb-tracking',
    title: 'Tracking your order',
    tags: ['track', 'tracking', 'where is my order', 'carrier', 'package'],
    body: 'Once your order ships you receive an email with a tracking number. Tracking updates can take up to 24 hours to appear after the carrier scans the parcel. You can also check order status from the Orders page in your account.',
  },
  {
    id: 'kb-password',
    title: 'Reset your password',
    tags: ['password', 'login', 'sign in', 'locked out', 'reset'],
    body: 'Choose Forgot password on the sign-in page and enter your account email. We send a reset link that expires in 60 minutes. After 5 failed sign-in attempts your account is locked for 15 minutes.',
  },
  {
    id: 'kb-billing',
    title: 'Billing and invoices',
    tags: ['billing', 'invoice', 'receipt', 'charge', 'charged', 'payment'],
    body: 'Subscriptions are billed on the 1st of each month. You can download invoices from Settings, then Billing. If you see a charge you do not recognise, contact us with the last four digits of the card and the date of the charge.',
  },
  {
    id: 'kb-cancel',
    title: 'Cancel your subscription or account',
    tags: ['cancel', 'subscription', 'close account', 'membership', 'delete account'],
    body: 'You can cancel any time from Settings, then Billing, then Cancel subscription. Your access continues until the end of the current billing period and you will not be charged again.',
  },
  {
    id: 'kb-warranty',
    title: 'Warranty coverage',
    tags: ['warranty', 'broken', 'defect', 'faulty', 'repair'],
    body: 'All products include a 12 month limited warranty that covers manufacturing defects. Damage from drops, water or misuse is not covered. To claim, send your order number and a photo of the issue.',
  },
  {
    id: 'kb-payment-methods',
    title: 'Accepted payment methods',
    tags: ['payment', 'pay', 'card', 'mpesa', 'paypal', 'methods'],
    body: 'We accept Visa, Mastercard, PayPal and M-Pesa. Payment is taken when your order is placed. Failed payments are retried once after 24 hours.',
  },
  {
    id: 'kb-support-hours',
    title: 'Support hours and contact',
    tags: ['hours', 'contact', 'open', 'phone', 'support', 'human'],
    body: 'Our support team is available Monday to Friday, 08:00 to 18:00. Messages sent outside these hours are answered the next business day.',
  },
];
