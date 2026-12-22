import React, { useCallback, useEffect, useRef, useState } from 'react';
import { rememberOrderKey } from '../utils/orderAccess';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import API from '../api';
import { Banknote, Check, Landmark, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import { useCart } from '../contexts/CartContext';
import { useAuth } from '../contexts/AuthContext';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import AdvancePaymentSection from '../components/AdvancePaymentSection';
import CartSuggestions from '../components/shop/CartSuggestions';
import OrderSummary from '../components/shop/OrderSummary';
import OrderService from '../services/orderService';
import { analyzeCart, generateDeliveryEstimate, getOrderTypeDisplayName } from '../utils/cartAnalysis';
import { COUNTRIES } from '../utils/countries';
import { formatPKR, FREE_SHIPPING_FROM, getTotals } from '../utils/pricing';

const STEPS = ['Delivery', 'Payment', 'Review'];
const ADVANCE = 'advance_payment';
const COD = 'cash_on_delivery';
const BUY_NOW_KEY = 'buyNowItem';

// Pakistani (+92… or 0…), international (+code) or plain 10–15 digit numbers
const isValidPhone = (phone) => /^(\+\d{7,15}|\d{10,15})$/.test(phone.replace(/[\s()-]/g, ''));

/** "Buy now" checks out one product without touching the saved cart. */
const readBuyNow = () => {
  try {
    // Product pages store one item; this page stores the list once extras are added
    const items = [JSON.parse(localStorage.getItem(BUY_NOW_KEY))].flat().filter((i) => i?.productData?._id);
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
};

const validateDelivery = (form) => {
  const errors = {};
  if (!form.name.trim()) errors.name = 'Enter your full name';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'Enter a valid email address';
  if (!isValidPhone(form.phone)) errors.phone = 'Enter a valid phone number, for example 0300 1234567';
  if (!form.street.trim()) errors.street = 'Enter your street address';
  if (!form.city.trim()) errors.city = 'Enter your city';
  if (!form.state.trim()) errors.state = 'Enter your province or state';
  if (!form.country) errors.country = 'Choose your country';
  return errors;
};

const orderErrorMessage = (err, items) => {
  const data = err.response?.data;
  if (data?.unavailableItems?.length) {
    const names = data.unavailableItems.map((u) => items.find((i) => i.productData?._id === u.productId)?.productData.title).filter(Boolean);
    return `${names.length ? names.join(', ') : 'An item in your order'} is no longer available in this quantity. Your order was not placed.`;
  }
  if (err.response?.status >= 400 && err.response.status < 500 && data?.message) return `${data.message.replace(/\.+$/, '')}. Your order was not placed.`;
  // No clear answer from the server: the order may or may not exist
  return 'We could not confirm your order. Please check your email for a confirmation before trying again, or contact us.';
};

const Steps = ({ current, onSelect }) => (
  <ol className="flex items-center" aria-label="Checkout steps">
    {STEPS.map((title, i) => {
      const done = i < current;
      const active = i === current;
      return (
        <li key={title} className={`flex items-center ${i > 0 ? 'flex-1' : ''}`} aria-current={active ? 'step' : undefined}>
          {i > 0 && <span className={`mx-2 h-0.5 flex-1 sm:mx-4 ${i <= current ? 'bg-[#5B1830]' : 'bg-[#DDD1CA]'}`} aria-hidden="true" />}
          <button type="button" disabled={!done} onClick={() => onSelect(i)} className={`flex items-center gap-2 text-sm font-semibold ${active || done ? 'text-[#5B1830]' : 'text-[#6B6163]'} ${done ? 'hover:underline' : ''}`}>
            <span className={`flex h-8 w-8 items-center justify-center rounded-full ${active || done ? 'bg-[#5B1830] text-white' : 'border border-[#CFC2BA] bg-white'}`}>
              {done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
            </span>
            {title}{done && <span className="sr-only"> (completed, go back)</span>}
          </button>
        </li>
      );
    })}
  </ol>
);

const CheckoutPage = () => {
  const navigate = useNavigate();
  const { cartItems, addToCart, clearCart, ready } = useCart();
  const { user } = useAuth();

  const [buyNowItems, setBuyNowItems] = useState(readBuyNow);
  const isBuyNow = Boolean(buyNowItems);
  const items = buyNowItems || cartItems;
  const totals = getTotals(items);
  const delivery = analyzeCart(items);

  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [method, setMethod] = useState(ADVANCE);
  const [account, setAccount] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const placedRef = useRef(false);
  const titleRef = useRef(null);
  const formRef = useRef(null);

  const saved = user?.address;
  const [form, setForm] = useState({
    name: user?.name || user?.fullName || '',
    email: user?.email || '',
    phone: user?.phone || user?.phoneNumber || '',
    street: saved?.street || '',
    city: saved?.city || '',
    state: saved?.state || '',
    zipCode: saved?.zipCode || '',
    // Accounts default to another country until an address is saved
    country: saved?.street && COUNTRIES.includes(saved.country) ? saved.country : 'Pakistan'
  });

  // After a page refresh the account loads a moment later: fill what is still empty
  useEffect(() => {
    if (!user) return;
    setForm((f) => ({ ...f, name: f.name || user.name || '', email: user.email || f.email, phone: f.phone || user.phone || '' }));
  }, [user]);

  useEffect(() => { document.title = 'Checkout - International Tijarat'; }, []);

  // Leaving without ordering ends "Buy now", so the cart is used next time
  useEffect(() => () => localStorage.removeItem(BUY_NOW_KEY), []);
  // Keep it while the page is open, so a refresh does not lose it
  useEffect(() => {
    if (buyNowItems && !placedRef.current) localStorage.setItem(BUY_NOW_KEY, JSON.stringify(buyNowItems));
  }, [buyNowItems]);

  // The admin switches each payment method on or off (and limits cash on delivery); the server checks again
  const { checkout, refreshSiteSettings } = useSiteSettings();
  useEffect(() => { refreshSiteSettings(); }, [refreshSiteSettings]);
  // Advance payment also needs somewhere to pay: at least one active account (same query as AdvancePaymentSection)
  const { data: payAccounts } = useQuery({
    queryKey: ['payment-accounts'],
    queryFn: async () => (await API.get('/payment-accounts/active')).data.data || [],
    staleTime: 5 * 60 * 1000
  });
  const advanceSwitchedOn = checkout?.advancePayment?.enabled !== false;
  const advanceOn = advanceSwitchedOn && !(Array.isArray(payAccounts) && payAccounts.length === 0);
  const cod = checkout?.cashOnDelivery;
  const codLimit = cod?.maxOrderTotal || 0;
  const codOverLimit = Boolean(cod?.enabled && codLimit > 0 && totals.total > codLimit);
  const abroad = Boolean(form.country) && form.country !== 'Pakistan';
  const codAvailable = Boolean(cod?.enabled) && !codOverLimit && !abroad;
  const codReason = abroad ? 'Available for addresses in Pakistan' : codOverLimit ? `Available for orders up to ${formatPKR(codLimit)}` : 'Pay the courier in cash when it arrives';
  // The customer's choice if it can be used, otherwise whichever method is available
  const payMethod = method === COD && codAvailable ? COD
    : method === ADVANCE && advanceOn ? ADVANCE
      : advanceOn ? ADVANCE : codAvailable ? COD : null;
  const payOnDelivery = payMethod === COD;

  const empty = items.length === 0;
  useEffect(() => {
    if (ready && empty && !placedRef.current) navigate('/cart', { replace: true });
  }, [ready, empty, navigate]);

  const goTo = (next) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => titleRef.current?.focus());
  };

  const showErrors = (found) => {
    setErrors(found);
    requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
  };

  const next = (e) => {
    e.preventDefault();
    const found = step === 0 ? validateDelivery(form) : {};
    if (step === 1 && !payMethod) return; // nothing to choose; the page explains why
    if (step === 1 && payMethod === ADVANCE) {
      if (!account) found.account = 'Choose where to pay';
      if (!receipt) found.receipt = 'Attach your payment receipt to continue';
    }
    if (Object.keys(found).length > 0) return showErrors(found);
    setErrors({});
    goTo(step + 1);
  };

  const chooseAccount = useCallback((a) => { setAccount(a); setErrors((e) => ({ ...e, account: '' })); }, []);
  const chooseReceipt = (file) => { setReceipt(file); setErrors((e) => ({ ...e, receipt: '' })); };

  const addSuggestion = async (product) => {
    if (!isBuyNow) return addToCart(product, 1, null, { silent: true });
    setBuyNowItems((list) => [...list, { quantity: 1, selectedSize: null, productData: product }]);
    return { success: true };
  };

  const placeOrder = async () => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const orderData = {
        userId: user?._id,
        items: items.map((item) => {
          const p = item.productData || item;
          return {
            productId: p._id, name: p.title || p.name, price: p.price, shipping: p.shipping || 0,
            quantity: item.quantity, selectedSize: item.selectedSize || null, image: p.image
          };
        }),
        customerInfo: { name: form.name.trim(), email: user?.email || form.email.trim(), phone: form.phone.trim() },
        shippingInfo: { street: form.street.trim(), city: form.city.trim(), state: form.state.trim(), zipCode: form.zipCode.trim(), country: form.country },
        paymentInfo: payOnDelivery
          ? { method: COD }
          : { method: ADVANCE, selectedPaymentAccount: account._id, advancePaymentAmount: totals.total },
        totals,
        orderType: delivery.type,
        orderTypeDisplay: getOrderTypeDisplayName(delivery.type)
      };
      const body = new FormData();
      body.append('orderData', JSON.stringify(orderData));
      if (!payOnDelivery) body.append('paymentReceipt', receipt);

      const response = await OrderService.createOrderWithReceipt(body);
      const order = response.order || response;
      // Lets this browser reopen the order without an account
      rememberOrderKey(order.orderNumber, response.accessKey);
      placedRef.current = true;
      if (isBuyNow) localStorage.removeItem(BUY_NOW_KEY);
      else await clearCart();
      navigate(`/order-confirmation/${order.orderNumber}`, { replace: true, state: { justPlaced: true } });
    } catch (err) {
      // The shop may have just changed its payment methods: show the current choice
      if (['COD_UNAVAILABLE', 'PAYMENT_METHOD_UNAVAILABLE'].includes(err.response?.data?.code)) refreshSiteSettings();
      setSubmitError(orderErrorMessage(err, items));
      setSubmitting(false);
    }
  };

  if (empty) {
    return <div className="min-h-screen bg-[#FAF7F3]" aria-busy="true"><p role="status" className="py-24 text-center text-[#6B6163]">Loading your order…</p></div>;
  }

  const field = (name, label, { optional, hint, options, className = '', ...input } = {}) => {
    const error = errors[name];
    const props = {
      id: `co-${name}`,
      name,
      value: form[name],
      onChange: (e) => { setForm((f) => ({ ...f, [name]: e.target.value })); if (error) setErrors((x) => ({ ...x, [name]: '' })); },
      'aria-invalid': error ? true : undefined,
      'aria-required': !optional,
      'aria-describedby': error || hint ? `co-${name}-note` : undefined,
      className: `mt-1.5 h-12 w-full rounded-lg border bg-white px-3.5 text-base text-[#241A1D] focus:outline-none focus:ring-2 focus:ring-[#5B1830]/25 [&[readonly]]:bg-[#F5F1EE] ${error ? 'border-[#B3261E]' : 'border-[#CFC2BA] focus:border-[#5B1830]'}`
    };
    return (
      <div className={className}>
        <label htmlFor={props.id} className="text-sm font-semibold text-[#241A1D]">{label}{optional && <span className="font-normal text-[#6B6163]"> (optional)</span>}</label>
        {options ? <select {...props} {...input}>{options.map((o) => <option key={o}>{o}</option>)}</select> : <input {...props} {...input} />}
        {(error || hint) && <p id={`co-${name}-note`} className={`mt-1 text-sm ${error ? 'font-medium text-[#B3261E]' : 'text-[#6B6163]'}`}>{error || hint}</p>}
      </div>
    );
  };

  const card = 'rounded-2xl border border-[#E8DED8] bg-white p-5 sm:p-7';
  const title = (text) => <h2 ref={titleRef} tabIndex={-1} className="font-display text-2xl font-bold text-[#241A1D] focus:outline-none">{text}</h2>;
  const primary = 'min-h-12 rounded-lg bg-[#5B1830] px-8 font-semibold text-white hover:bg-[#350A1B] disabled:cursor-not-allowed disabled:opacity-60';
  const back = <button type="button" disabled={submitting} onClick={() => goTo(step - 1)} className="min-h-12 rounded-lg px-4 font-semibold text-[#5B1830] hover:bg-[#F4E9ED] disabled:opacity-50">Back</button>;
  const actions = 'mt-7 flex flex-col-reverse gap-2 border-t border-[#EDE5DF] pt-5 sm:flex-row sm:justify-between';
  // Once a receipt is attached the amount has been paid, so the order must not change
  const editable = step === 0 && (payOnDelivery || !receipt);

  return (
    <div className="min-h-screen bg-[#FAF7F3] pb-12">
      <div className="mx-auto max-w-6xl px-4 pt-5 lg:px-6 lg:pt-8">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-3xl font-bold text-[#241A1D]">Checkout</h1>
          <p className="flex items-center gap-1.5 text-sm font-medium text-[#1C6E49]"><Lock className="h-4 w-4" aria-hidden="true" /> Secure checkout</p>
        </div>
        <div className="my-5 lg:my-7"><Steps current={step} onSelect={(i) => !submitting && goTo(i)} /></div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_390px] lg:gap-7">
          <aside className="space-y-4 lg:sticky lg:top-28 lg:order-2">
            <OrderSummary
              items={items}
              totals={totals}
              editable={editable}
              onRemove={isBuyNow ? (index) => setBuyNowItems((list) => list.filter((_, i) => i !== index)) : undefined}
            />
            <ul className="hidden space-y-2.5 px-2 text-sm text-[#6B6163] lg:block">
              <li className="flex gap-2"><ShieldCheck className="h-5 w-5 shrink-0 text-[#1C6E49]" aria-hidden="true" /> {payOnDelivery ? 'Pay in cash when your order arrives' : 'Our team checks your payment before your order is processed'}</li>
              <li className="flex gap-2"><RotateCcw className="h-5 w-5 shrink-0 text-[#1C6E49]" aria-hidden="true" /> 30-day returns on unused items</li>
            </ul>
          </aside>

          <div className="min-w-0 space-y-5 lg:order-1">
            {step === 0 && (
              <form ref={formRef} onSubmit={next} noValidate className={card}>
                {title('Contact and delivery')}
                <div className="mt-5 grid gap-x-4 gap-y-4 sm:grid-cols-2">
                  {field('name', 'Full name', { autoComplete: 'name', className: 'sm:col-span-2' })}
                  {field('email', 'Email', { type: 'email', autoComplete: 'email', readOnly: Boolean(user?.email), hint: user?.email ? 'Your account email' : 'For your order confirmation' })}
                  {field('phone', 'Phone number', { type: 'tel', autoComplete: 'tel', placeholder: '0300 1234567', hint: 'For delivery updates' })}
                  {field('street', 'Street address', { autoComplete: 'street-address', placeholder: 'House, street, area', className: 'sm:col-span-2' })}
                  {field('city', 'City', { autoComplete: 'address-level2' })}
                  {field('state', 'Province or state', { autoComplete: 'address-level1' })}
                  {field('zipCode', 'Postal code', { autoComplete: 'postal-code', optional: true })}
                  {field('country', 'Country', { autoComplete: 'country-name', options: COUNTRIES })}
                </div>
                {abroad && (
                  <p role="note" className="mt-4 rounded-lg border border-[#E8DED8] bg-[#FAF7F3] px-4 py-3 text-sm text-[#4B4143]">
                    Prices and payment are in Pakistani rupees (PKR). The delivery times on our site are for Pakistan; delivery to {form.country} takes longer. Your bank or wallet may charge for paying in PKR.
                  </p>
                )}
                <div className={actions}><span /><button type="submit" className={primary}>Continue to payment</button></div>
              </form>
            )}

            {step === 1 && (
              <form ref={formRef} onSubmit={next} noValidate className={card}>
                {title('Payment')}
                {advanceSwitchedOn && cod?.enabled ? (
                  <fieldset className="mb-6 mt-4">
                    <legend className="text-sm font-semibold text-[#241A1D]">How would you like to pay?</legend>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      <PayOption value={ADVANCE} current={payMethod} onChange={setMethod} disabled={!advanceOn} icon={<Landmark className="h-5 w-5 text-[#5B1830]" aria-hidden="true" />}
                        name="Advance payment" text={advanceOn ? 'Bank transfer or mobile wallet, then attach the receipt' : 'Not available right now'} />
                      <PayOption value={COD} current={payMethod} onChange={setMethod} disabled={!codAvailable} icon={<Banknote className="h-5 w-5 text-[#5B1830]" aria-hidden="true" />}
                        name="Cash on delivery" text={codReason} />
                    </div>
                  </fieldset>
                ) : payMethod === ADVANCE ? (
                  <p className="mb-6 mt-1 text-[#4B4143]">Orders are paid in advance. Send the amount below, then attach your receipt.</p>
                ) : payMethod === COD ? (
                  <p className="mb-4 mt-1 text-[#4B4143]">Orders are paid in cash on delivery.</p>
                ) : null}
                {payMethod === COD && (
                  <p className="rounded-lg border border-[#CFE3D7] bg-[#F1F8F4] px-4 py-3 text-[#1F4D36]">
                    You pay <strong>{formatPKR(totals.total)}</strong> in cash when your order arrives. Please keep the amount ready.
                  </p>
                )}
                {payMethod === ADVANCE && (
                  <AdvancePaymentSection total={totals.total} account={account} receipt={receipt} onAccountChange={chooseAccount} onReceiptChange={chooseReceipt} errors={errors} />
                )}
                {!payMethod && (
                  <p role="alert" className="mt-4 rounded-xl border border-[#E5C98F] bg-[#FFF8E8] p-4 text-sm text-[#5C4300]">
                    {cod?.enabled ? `Cash on delivery is ${codReason.charAt(0).toLowerCase()}${codReason.slice(1)}, and it is the only way to pay right now. ` : 'Online ordering is paused right now. '}
                    Please <Link to="/contact" className="font-semibold underline">contact us</Link> and we will help you complete your order.
                  </p>
                )}
                <div className={actions}>{back}<button type="submit" className={primary}>Review order</button></div>
              </form>
            )}

            {step === 2 && (
              <section className={card}>
                {title('Review your order')}
                <dl className="mt-4 divide-y divide-[#EDE5DF] text-sm text-[#4B4143] [&_dt]:font-semibold [&_dt]:text-[#241A1D] [&>div]:relative [&>div]:py-4 [&>div]:pr-16">
                  <div><dt>Contact</dt><dd>{form.name}<br />{user?.email || form.email}<br />{form.phone}</dd><EditButton label="contact and address" onClick={() => goTo(0)} /></div>
                  <div><dt>Deliver to</dt><dd className="break-words">{form.street}<br />{form.city}, {[form.state, form.zipCode].filter(Boolean).join(' ')}<br />{form.country}</dd></div>
                  <div><dt>Delivery</dt><dd>{generateDeliveryEstimate(delivery)}</dd></div>
                  <div><dt>Payment</dt><dd className="break-words">{payOnDelivery ? <>Cash on delivery<br />Pay {formatPKR(totals.total)} when it arrives</> : <>{account?.paymentType}, {account?.title}<br />Receipt: {receipt?.name}</>}</dd><EditButton label="payment" onClick={() => goTo(1)} /></div>
                </dl>
                {delivery.notification && (
                  <p className="mt-2 rounded-lg border border-[#E5C98F] bg-[#FFF8E8] px-4 py-3 text-sm text-[#5C4300]">Your items come from different sellers, so they may arrive separately.</p>
                )}
                {submitError && <p role="alert" className="mt-4 rounded-lg border border-[#E9B9B5] bg-[#FDF1F0] px-4 py-3 text-sm font-medium text-[#8C1D18]">{submitError}</p>}
                <div className={actions}>{back}
                  <button type="button" onClick={placeOrder} disabled={submitting} className={primary}>{submitting ? 'Placing your order…' : `Place order · ${formatPKR(totals.total)}`}</button>
                </div>
              </section>
            )}

            {editable && (
              <div className="rounded-2xl border border-[#E8DED8] bg-white px-5 py-4 empty:hidden sm:px-7">
                <CartSuggestions
                  productIds={items.map((i) => i.productData?._id || i._id)}
                  title="Add before you order"
                  note={totals.shipping > 0 ? `${formatPKR(FREE_SHIPPING_FROM - totals.subtotal)} more gets you free shipping.` : 'Picked to go with your order.'}
                  max={3}
                  onAdd={addSuggestion}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const PayOption = ({ value, current, onChange, disabled, icon, name, text }) => (
  <label className={`flex gap-3 rounded-xl border p-4 ${disabled ? 'cursor-not-allowed border-[#E8DED8] bg-[#F7F4F2] opacity-70' : 'cursor-pointer hover:border-[#5B1830]'} ${current === value && !disabled ? 'border-[#5B1830] bg-[#FBF5F7] ring-1 ring-[#5B1830]' : 'border-[#CFC2BA]'}`}>
    <input type="radio" name="payment-method" value={value} checked={current === value && !disabled} disabled={disabled} onChange={() => onChange(value)} className="mt-1 h-4 w-4 accent-[#5B1830]" />
    <span>
      <span className="flex items-center gap-2 font-semibold text-[#241A1D]">{icon}{name}</span>
      <span className="mt-0.5 block text-sm text-[#6B6163]">{text}</span>
    </span>
  </label>
);

const EditButton = ({ label, onClick }) => (
  <button type="button" onClick={onClick} aria-label={`Edit ${label}`} className="absolute right-0 top-3 py-1 font-semibold text-[#5B1830] hover:underline">Edit</button>
);

export default CheckoutPage;
