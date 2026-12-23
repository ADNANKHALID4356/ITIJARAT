import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import OrderLookupForm from '../components/order/OrderLookupForm';
import { rememberOrderEmail } from '../utils/orderAccess';

/**
 * /track-order and /track-order/:orderNumber: find an order with its number and
 * email, then show it on the order page.
 */
const TrackOrderPage = () => {
  const { orderNumber } = useParams();
  const navigate = useNavigate();

  const open = (number, email) => {
    rememberOrderEmail(number, email);
    navigate(`/order-confirmation/${encodeURIComponent(number)}`);
  };

  return (
    <div className="min-h-screen bg-[#FAF7F3] px-4 py-10 font-body sm:py-16">
      <Helmet>
        <title>Track your order | International Tijarat</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <OrderLookupForm key={orderNumber || 'new'} defaultNumber={orderNumber} onSubmit={open} title="Track your order"
        intro={orderNumber
          ? `Enter the email address used for order ${orderNumber}, together with its number.`
          : undefined} />
      <p className="mt-6 text-center text-sm text-[#6B6163]">
        Have an account? <Link to="/orders" className="font-semibold text-[#5B1830] underline underline-offset-2">See all your orders</Link>
      </p>
    </div>
  );
};

export default TrackOrderPage;
