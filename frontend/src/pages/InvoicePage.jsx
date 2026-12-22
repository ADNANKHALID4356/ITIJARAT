import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Helmet } from 'react-helmet-async';
import { Printer } from 'lucide-react';
import OrderService from '../services/orderService';
import { formatPKR, getTotals } from '../utils/pricing';
import { needsOrderEmail } from '../utils/orderAccess';

const METHOD = { advance_payment: 'Advance payment (bank transfer / mobile wallet)', cash_on_delivery: 'Cash on delivery' };
const PAID = ['verified', 'completed'];
const dateText = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

/**
 * Printable invoice for one order. Same access rules as the order page:
 * this device's order key, the order email, the owner's account, or an admin.
 */
const InvoicePage = () => {
  const { orderNumber } = useParams();
  const { data: order, isPending, error } = useQuery({
    queryKey: ['order-confirmation', orderNumber],
    queryFn: async () => {
      const response = await OrderService.getOrderById(orderNumber);
      return response.order || response;
    },
    retry: (count, err) => !needsOrderEmail(err) && count < 1,
  });

  if (isPending) return <p role="status" className="py-24 text-center text-[#6B6163]">Loading invoice…</p>;
  if (error || !order?._id) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-[#4B4143]">To see this invoice, open the order first.</p>
        <Link to={`/order-confirmation/${encodeURIComponent(orderNumber)}`} className="mt-4 inline-block font-semibold text-[#5B1830] underline underline-offset-2">Open order {orderNumber}</Link>
      </div>
    );
  }

  const items = order.cart || [];
  const computed = getTotals(items);
  const shipping = order.shippingCost ?? computed.shipping;
  const total = computed.subtotal + shipping;
  const paid = PAID.includes(order.paymentStatus);
  const refund = order.returnRequest?.status === 'refunded' ? order.returnRequest.refundAmount : 0;

  return (
    <div className="min-h-screen bg-[#FAF7F3] px-4 py-8 print:bg-white print:p-0">
      <Helmet><title>{`Invoice ${order.orderNumber} | International Tijarat`}</title><meta name="robots" content="noindex" /></Helmet>
      <div className="mx-auto mb-4 flex max-w-3xl justify-between print:hidden">
        <Link to={`/order-confirmation/${encodeURIComponent(order.orderNumber)}`} className="font-semibold text-[#5B1830] hover:underline">← Back to order</Link>
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#5B1830] px-5 font-semibold text-white hover:bg-[#350A1B]">
          <Printer className="h-4 w-4" aria-hidden="true" /> Print or save as PDF
        </button>
      </div>

      <article className="mx-auto max-w-3xl rounded-2xl border border-[#E8DED8] bg-white p-6 text-[#241A1D] sm:p-10 print:rounded-none print:border-0 print:p-0" aria-label={`Invoice ${order.orderNumber}`}>
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-[#EDE5DF] pb-6">
          <div>
            <p className="font-display text-2xl font-bold text-[#5B1830]">International Tijarat</p>
            <p className="mt-1 text-sm text-[#6B6163]">support@internationaltijarat.com · +92 300 5567507</p>
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-bold">Invoice</h1>
            <p className="mt-1 text-sm">No. <strong>{order.orderNumber}</strong></p>
            <p className="text-sm text-[#6B6163]">Date {dateText(order.createdAt)}</p>
          </div>
        </header>

        <section className="grid gap-6 border-b border-[#EDE5DF] py-6 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wide text-[#6B6163]">Billed and delivered to</h2>
            <address className="mt-2 not-italic leading-relaxed">{order.name}<br />{order.address}<br />{order.city}<br />{order.phone}<br />{order.email}</address>
          </div>
          <div className="sm:text-right">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[#6B6163]">Payment</h2>
            <p className="mt-2">{METHOD[order.paymentMethod] || order.paymentMethod}</p>
            <p className={`mt-1 font-semibold ${paid ? 'text-[#1C6E49]' : 'text-[#7A4A12]'}`}>{paid ? 'Paid' : order.paymentMethod === 'cash_on_delivery' ? 'To be paid on delivery' : 'Payment being checked'}</p>
          </div>
        </section>

        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b border-[#EDE5DF] text-left text-xs uppercase tracking-wide text-[#6B6163]">
              <th scope="col" className="pb-2 font-bold">Item</th>
              <th scope="col" className="pb-2 text-right font-bold">Qty</th>
              <th scope="col" className="pb-2 text-right font-bold">Unit price</th>
              <th scope="col" className="pb-2 text-right font-bold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={`${item.productId}-${i}`} className="border-b border-[#F3EEEA] align-top">
                <td className="py-3 pr-3">{item.title}{item.selectedSize ? <span className="text-[#6B6163]"> · Size {item.selectedSize}</span> : null}</td>
                <td className="py-3 text-right">{item.quantity}</td>
                <td className="whitespace-nowrap py-3 text-right">{formatPKR(item.price)}</td>
                <td className="whitespace-nowrap py-3 text-right">{formatPKR(item.price * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm [&>div]:flex [&>div]:justify-between">
          <div><dt className="text-[#6B6163]">Subtotal</dt><dd>{formatPKR(computed.subtotal)}</dd></div>
          <div><dt className="text-[#6B6163]">Shipping</dt><dd>{shipping > 0 ? formatPKR(shipping) : 'Free'}</dd></div>
          <div className="border-t border-[#EDE5DF] pt-2 text-base font-bold"><dt>Total</dt><dd>{formatPKR(total)}</dd></div>
          {refund > 0 && <div className="text-[#1C6E49]"><dt>Refunded</dt><dd>−{formatPKR(refund)}</dd></div>}
        </dl>

        <footer className="mt-10 border-t border-[#EDE5DF] pt-4 text-xs text-[#6B6163]">
          Prices in Pakistani rupees. Returns accepted within 30 days of delivery (internationaltijarat.com/returns).
        </footer>
      </article>
    </div>
  );
};

export default InvoicePage;
