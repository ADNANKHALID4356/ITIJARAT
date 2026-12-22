import React, { useEffect } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Package, Printer } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import OrderService from '../services/orderService';
import LazyImage from '../components/LazyImage';
import OrderLookupForm from '../components/order/OrderLookupForm';
import ReturnPanel from '../components/order/ReturnPanel';
import { formatPKR, getTotals } from '../utils/pricing';
import { needsOrderEmail, rememberOrderEmail, rememberOrderKey } from '../utils/orderAccess';

const METHOD_NAMES = {
  advance_payment: 'Advance payment',
  cash_on_delivery: 'Cash on delivery',
  jazzcash: 'JazzCash',
  easypaisa: 'EasyPaisa',
  bank: 'Bank transfer'
};

const NEXT_STEPS = [
  ['We check your payment', 'Our team compares your receipt with our account.'],
  ['We prepare your order', 'This starts as soon as the payment is confirmed.'],
  ['We ship it', 'You can follow each step on the order page.']
];

const COD_NEXT_STEPS = [
  ['We confirm your order', 'We may call the number you gave to confirm the address.'],
  ['We ship it', 'You can follow each step on the order page.'],
  ['You pay on delivery', 'Pay the courier in cash when the order arrives.']
];

/** Customer words for each stored status (new and older order records). */
const STATUS = {
  placed: 'Order placed', pending: 'Order placed',
  processing: 'Being prepared', confirmed: 'Being prepared',
  shipped: 'On its way', delivered: 'Delivered',
  cancelled: 'Cancelled', cancelled_by_customer: 'Cancelled', cancelled_by_user: 'Cancelled'
};
const statusText = (order) => STATUS[String(order.orderStatus || order.status || 'placed').toLowerCase()] || 'Order placed';

const card = 'rounded-2xl border border-[#E8DED8] bg-white p-5 sm:p-6';
const heading = 'font-body text-lg font-bold text-[#241A1D]';
const outline = 'flex min-h-12 items-center justify-center gap-2 rounded-lg border border-[#D8C9C0] px-5 font-semibold text-[#5B1830] hover:bg-[#FAF7F3]';

const OrderConfirmationPage = () => {
  const { orderNumber } = useParams();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { state, pathname } = useLocation();
  const [params] = useSearchParams();
  const justPlaced = Boolean(state?.justPlaced);

  // A private key from the order email link: keep it on this device, then take it out of the address bar
  const linkKey = params.get('key');
  if (linkKey) rememberOrderKey(orderNumber, linkKey);
  useEffect(() => {
    if (linkKey) navigate(pathname, { replace: true, state });
  }, [linkKey, navigate, pathname, state]);

  const { data: order, isPending, error, refetch, isRefetching } = useQuery({
    queryKey: ['order-confirmation', orderNumber],
    queryFn: async () => {
      const response = await OrderService.getOrderById(orderNumber);
      return response.order || response;
    },
    // asking again does not help when the server wants the order email
    retry: (count, err) => !needsOrderEmail(err) && count < 1
  });

  useEffect(() => {
    document.title = `Order ${orderNumber} | International Tijarat`;
  }, [orderNumber]);

  if (needsOrderEmail(error)) {
    const wrong = error.response?.status === 404;
    return (
      <div className="min-h-screen bg-[#FAF7F3] px-4 py-10 font-body sm:py-16">
        <OrderLookupForm
          orderNumber={orderNumber}
          title="View your order"
          intro={<>To protect your details, enter the email address used for order <strong className="break-all text-[#241A1D]">{orderNumber}</strong>.</>}
          error={wrong ? 'That email address does not match this order. Check it and try again.' : null}
          busy={isRefetching}
          onSubmit={(num, email) => { rememberOrderEmail(orderNumber, email); refetch(); }}
        />
        <p className="mt-6 text-center text-sm text-[#6B6163]">
          {isAuthenticated
            ? <Link to="/orders" className="font-semibold text-[#5B1830] underline underline-offset-2">See all your orders</Link>
            : <>Placed it with an account? <Link to="/login" state={{ from: { pathname } }} className="font-semibold text-[#5B1830] underline underline-offset-2">Log in</Link></>}
        </p>
      </div>
    );
  }

  if (isPending) {
    return <div className="min-h-screen bg-[#FAF7F3] py-24 text-center font-body text-[#6B6163]" role="status">Loading your order…</div>;
  }

  if (!order?._id) {
    return (
      <div className="min-h-screen bg-[#FAF7F3] px-4 py-24 text-center font-body">
        <h1 className="font-display text-3xl font-bold text-[#241A1D]">We could not load this order</h1>
        <p className="mx-auto mt-2 max-w-md text-[#6B6163]">
          {error?.response?.status === 429
            ? 'Too many attempts from this connection. For your security, please wait 15 minutes and try again.'
            : `Check your connection and refresh the page. If it still does not appear, contact us with order number ${orderNumber}.`}
        </p>
        <Link to="/contact" className="mt-6 inline-flex min-h-12 items-center rounded-lg bg-[#5B1830] px-8 font-semibold text-white hover:bg-[#350A1B]">Contact support</Link>
      </div>
    );
  }

  const items = order.cart || [];
  const computed = getTotals(items);
  const shipping = order.shippingCost ?? computed.shipping; // older orders did not store it
  const paymentChecked = ['verified', 'completed'].includes(order.paymentStatus);
  const cashOnDelivery = order.paymentMethod === 'cash_on_delivery';
  const waiting = !paymentChecked && order.status === 'placed';
  const nextSteps = cashOnDelivery ? COD_NEXT_STEPS : NEXT_STEPS;

  return (
    <div className="min-h-screen bg-[#FAF7F3] px-4 py-8 font-body sm:py-12">
      <div className="mx-auto max-w-5xl">
        <header className="text-center">
          {justPlaced
            ? <CheckCircle2 className="mx-auto h-14 w-14 text-[#1C6E49]" strokeWidth={1.5} aria-hidden="true" />
            : <Package className="mx-auto h-14 w-14 text-[#5B1830]" strokeWidth={1.5} aria-hidden="true" />}
          <h1 className="mt-3 font-display text-3xl font-bold text-[#241A1D] sm:text-4xl">
            {justPlaced ? 'Thank you, we have your order' : 'Your order'}
          </h1>
          <p className="mt-2 text-[#6B6163]">Order number <strong className="break-all text-[#241A1D]">{order.orderNumber || orderNumber}</strong></p>
          <p className="mt-3 inline-flex rounded-full bg-[#F4E9ED] px-4 py-1 text-sm font-semibold text-[#5B1830]">
            <span className="sr-only">Status: </span>{statusText(order)}
          </p>
        </header>

        <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-5">
            {waiting && (
              <section className={card} aria-labelledby="next-title">
                <h2 id="next-title" className={heading}>What happens next</h2>
                <ol className="mt-4 space-y-4">
                  {nextSteps.map(([name, text], i) => (
                    <li key={name} className="flex gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F4E9ED] text-sm font-bold text-[#5B1830]" aria-hidden="true">{i + 1}</span>
                      <p className="text-sm text-[#6B6163]"><strong className="block text-base font-semibold text-[#241A1D]">{name}</strong>{text}</p>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <section className={card} aria-labelledby="items-title">
              <h2 id="items-title" className={heading}>Items</h2>
              <ul className="mt-2 divide-y divide-[#EDE5DF]">
                {items.map((item, i) => (
                  <li key={`${item.productId}-${i}`} className="flex gap-4 py-4">
                    <LazyImage src={item.image} alt="" sizes="72px" className="h-[72px] w-[72px] shrink-0 rounded-lg border border-[#EDE5DF] bg-white object-contain" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-[#241A1D]">{item.title}</p>
                      <p className="mt-0.5 text-sm text-[#6B6163]">
                        Quantity {item.quantity}{item.selectedSize && ` · Size ${item.selectedSize}`}
                        {item.vendor?.businessName && ` · Sold by ${item.vendor.businessName}`}
                      </p>
                    </div>
                    <p className="whitespace-nowrap font-semibold text-[#241A1D]">{formatPKR(item.price * item.quantity)}</p>
                  </li>
                ))}
              </ul>
            </section>

            <section className={`${card} grid gap-6 sm:grid-cols-2`} aria-label="Delivery and payment">
              <div>
                <h2 className={heading}>Delivery</h2>
                <address className="mt-2 not-italic leading-relaxed text-[#6B6163]">
                  {order.name}<br />{order.address}<br />{order.city}<br />{order.phone}
                </address>
              </div>
              <div>
                <h2 className={heading}>Payment</h2>
                <p className="mt-2 text-[#6B6163]">{METHOD_NAMES[order.paymentMethod] || order.paymentMethod}</p>
                <p className={`mt-1 text-sm font-semibold ${paymentChecked ? 'text-[#1C6E49]' : 'text-[#7A4A12]'}`}>
                  {paymentChecked ? 'Payment received' : cashOnDelivery ? `Pay ${formatPKR(order.totalAmount ?? computed.total)} in cash on delivery` : 'Waiting for our team to check the payment'}
                </p>
              </div>
            </section>

            <ReturnPanel order={order} />
          </div>

          <aside className="space-y-5">
            <section className={card} aria-labelledby="total-title">
              <h2 id="total-title" className={heading}>Order total</h2>
              <dl className="mt-4 space-y-2 text-sm [&>div]:flex [&>div]:justify-between">
                <div><dt className="text-[#6B6163]">Subtotal</dt><dd className="text-[#241A1D]">{formatPKR(computed.subtotal)}</dd></div>
                <div><dt className="text-[#6B6163]">Shipping</dt><dd className={shipping > 0 ? 'text-[#241A1D]' : 'font-semibold text-[#1C6E49]'}>{shipping > 0 ? formatPKR(shipping) : 'Free'}</dd></div>
                <div className="border-t border-[#EDE5DF] pt-3 text-lg font-bold"><dt className="text-[#241A1D]">Total</dt><dd className="text-[#5B1830]">{formatPKR(computed.subtotal + shipping)}</dd></div>
              </dl>
            </section>
            <nav className="grid gap-2 print:hidden" aria-label="Order actions">
              {isAuthenticated && (
                <Link to={`/order/${order._id}`} className="flex min-h-12 items-center justify-center rounded-lg bg-[#5B1830] px-5 font-semibold text-white hover:bg-[#350A1B]">Track this order</Link>
              )}
              <Link to={`/order-confirmation/${encodeURIComponent(order.orderNumber || orderNumber)}/invoice`} className={outline}>View invoice</Link>
              <Link to="/products" className={outline}>Continue shopping</Link>
              <button type="button" onClick={() => window.print()} className={outline}>
                <Printer className="h-4 w-4" aria-hidden="true" /> Print
              </button>
            </nav>
            <p className="text-center text-sm text-[#6B6163] print:hidden">
              Need help? <Link to="/contact" className="font-semibold text-[#5B1830] underline underline-offset-2">Contact us</Link> or call{' '}
              <a href="tel:+923005567507" className="whitespace-nowrap font-semibold text-[#5B1830] underline underline-offset-2">+92 300 5567507</a>
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default OrderConfirmationPage;
