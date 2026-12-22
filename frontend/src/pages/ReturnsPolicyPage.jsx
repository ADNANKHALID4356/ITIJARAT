import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { PackageCheck, RotateCcw, Wallet } from 'lucide-react';

const STEPS = [
  ['Open your order', <>Use <Link to="/track-order" className="font-semibold text-[#5B1830] underline underline-offset-2">Track an order</Link> (or the link in your order email) and choose <strong>Request a return</strong>.</>],
  ['Tell us what and why', 'Pick the items and the reason. Photos help for damaged or wrong items: reply to our email with them.'],
  ['We review it', 'We email you our decision. If approved, we tell you how the items will be collected or where to send them.'],
  ['You get your refund', 'Once the items reach us and pass a quick check, we send the refund and email you.'],
];

const ReturnsPolicyPage = () => (
  <>
    <Helmet>
      <title>Returns and refunds - International Tijarat</title>
      <meta name="description" content="Return unused items within 30 days of delivery. How to request a return and how refunds are paid." />
    </Helmet>

    <div className="min-h-screen bg-[#FAF7F3] font-body text-[#241A1D]">
      <header className="border-b border-[#B97855]/20 bg-[#350A1B] py-12 text-white sm:py-14">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Returns and refunds</h1>
          <p className="mt-3 text-[#FAF7F3]">Changed your mind or something is not right? You have 30 days from delivery.</p>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-10 px-6 py-12">
        <ul className="grid gap-4 sm:grid-cols-3">
          {[
            [<RotateCcw className="h-6 w-6 text-[#5B1830]" aria-hidden="true" />, '30 days', 'from the day your order is delivered'],
            [<PackageCheck className="h-6 w-6 text-[#5B1830]" aria-hidden="true" />, 'Every product', 'sold on International Tijarat, from us or our sellers'],
            [<Wallet className="h-6 w-6 text-[#5B1830]" aria-hidden="true" />, 'Full refund', 'of the item price once we receive it'],
          ].map(([icon, title, text]) => (
            <li key={title} className="rounded-2xl border border-[#E8DED8] bg-white p-5">
              {icon}
              <p className="mt-2 font-semibold">{title}</p>
              <p className="text-sm text-[#6B6163]">{text}</p>
            </li>
          ))}
        </ul>

        <section aria-labelledby="how">
          <h2 id="how" className="font-display text-2xl font-bold">How to return an item</h2>
          <ol className="mt-4 space-y-4">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#5B1830] text-sm font-bold text-white" aria-hidden="true">{i + 1}</span>
                <p className="text-[#4B4143]"><strong className="block text-[#241A1D]">{title}</strong>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="conditions">
          <h2 id="conditions" className="font-display text-2xl font-bold">What can be returned</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-[#4B4143]">
            <li>Items must be unused, in the condition you received them, with their original packaging, tags and any accessories.</li>
            <li>Ask for the return within 30 days of delivery. You can return part of an order.</li>
            <li>If an item arrived damaged, faulty or is not what you ordered, tell us as soon as you can and include photos. We cover the cost of returning it.</li>
            <li>For other returns we tell you about any return delivery cost before you send the item.</li>
          </ul>
        </section>

        <section aria-labelledby="refunds">
          <h2 id="refunds" className="font-display text-2xl font-bold">Refunds</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-[#4B4143]">
            <li>Orders paid in advance are refunded to the bank account or mobile wallet you paid from.</li>
            <li>Cash on delivery orders are refunded by bank transfer or mobile wallet to an account you give us.</li>
            <li>When the return is because of our mistake (damaged, faulty or wrong item), the original delivery charge is refunded too.</li>
            <li>We email you when the refund is sent. Banks and wallets can take a few working days to show it.</li>
          </ul>
        </section>

        <p className="rounded-2xl border border-[#E8DED8] bg-white p-5 text-[#4B4143]">
          Questions about a return? <Link to="/contact" className="font-semibold text-[#5B1830] underline underline-offset-2">Contact us</Link> with your order number. These rules are part of our <Link to="/terms" className="font-semibold text-[#5B1830] underline underline-offset-2">Terms and Conditions</Link>.
        </p>
      </main>
    </div>
  </>
);

export default ReturnsPolicyPage;
