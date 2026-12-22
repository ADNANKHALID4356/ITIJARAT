import { Headphones, RotateCcw, Truck, Wallet } from 'lucide-react';

/**
 * The shop's four promises. Each statement matches the checkout rules, and each
 * link opens the matching answer on the contact page (ContactUsPage FAQ ids).
 */
export const PROMISES = [
  { icon: Truck, title: 'Free shipping', text: 'On orders of PKR 10,000 or more', short: 'Free shipping over PKR 10,000', to: '/contact#faq-shipping' },
  { icon: RotateCcw, title: '30-day returns', text: 'On every unused item', short: '30-day returns', to: '/returns' },
  { icon: Wallet, title: 'Local payments', text: 'EasyPaisa, JazzCash, bank transfer', short: 'EasyPaisa, JazzCash, bank transfer', to: '/contact#faq-payment' },
  { icon: Headphones, title: 'Customer support', text: 'Call or write to our team', short: 'Help: +92 300 5567507', to: '/contact' }
];
