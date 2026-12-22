import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChevronRight, FileText, Heart, Info, KeyRound, LayoutDashboard, LogOut, MessageCircle, Newspaper, Package, ShieldCheck, Store, UserRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useVendorAuth } from '../contexts/VendorAuthContext';

const CUSTOMER_LINKS = [
  { icon: Package, title: 'My orders', to: '/orders' },
  { icon: UserRound, title: 'My profile', to: '/profile' },
  { icon: KeyRound, title: 'Change password', to: '/change-password' }
];
const HELP_LINKS = [
  { icon: Heart, title: 'Saved items', to: '/wishlist' },
  { icon: MessageCircle, title: 'Contact us', to: '/contact' },
  { icon: Info, title: 'About us', to: '/about' },
  { icon: Newspaper, title: 'Blog', to: '/blog' },
  { icon: ShieldCheck, title: 'Privacy policy', to: '/privacy' },
  { icon: FileText, title: 'Terms and conditions', to: '/terms' }
];

const row = 'flex min-h-14 w-full items-center gap-4 px-4 text-left font-medium text-[#241A1D] hover:bg-[#FAF7F3]';

const LinkList = ({ title, links, children }) => (
  <section className="mt-6">
    <h2 className="font-body text-sm font-bold text-[#6B6163]">{title}</h2>
    <ul className="mt-2 divide-y divide-[#EDE5DF] overflow-hidden rounded-2xl border border-[#E8DED8] bg-white">
      {links.map(({ icon, title: name, to }) => (
        <li key={to}>
          <Link to={to} className={row}>
            {React.createElement(icon, { className: 'h-5 w-5 text-[#5B1830]', strokeWidth: 1.7, 'aria-hidden': true })}
            <span className="flex-1">{name}</span>
            <ChevronRight className="h-5 w-5 text-[#8B6F63]" aria-hidden="true" />
          </Link>
        </li>
      ))}
      {children}
    </ul>
  </section>
);

/** Account hub behind the "Account" tab on phones: customers, sellers and guests. */
const AccountPage = () => {
  const { isAuthenticated, user, logout } = useAuth();
  const { isAuthenticated: isVendor, vendor, logout: vendorLogout } = useVendorAuth();
  const name = isVendor ? (vendor?.businessName || vendor?.name) : user?.name;
  const signedIn = isVendor || isAuthenticated;

  return (
    <main className="min-h-screen bg-[#FAF7F3] px-3 pb-10 pt-5 font-body sm:px-6">
      <Helmet><title>Account | International Tijarat</title><meta name="robots" content="noindex" /></Helmet>
      <div className="mx-auto max-w-xl">
        <header className="rounded-2xl bg-[#5B1830] p-5 text-white">
          <h1 className="font-display text-2xl font-bold !text-white">{signedIn ? `Hello${name ? `, ${name}` : ''}` : 'Welcome'}</h1>
          {signedIn ? <p className="mt-0.5 text-sm text-[#E9D9DC]">{isVendor ? 'Seller account' : user?.email}</p> : (
            <>
              <p className="mt-0.5 text-sm text-[#E9D9DC]">Log in to shop, follow your orders and write reviews.</p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-center font-semibold">
                <Link to="/login" className="flex min-h-12 items-center justify-center rounded-lg bg-white text-[#5B1830]">Log in</Link>
                <Link to="/register" className="flex min-h-12 items-center justify-center rounded-lg border border-white/60">Create account</Link>
              </div>
            </>
          )}
        </header>

        {isVendor && <LinkList title="Your shop" links={[{ icon: LayoutDashboard, title: 'Seller dashboard', to: '/vendor/dashboard' }]} />}
        {isAuthenticated && !isVendor && <LinkList title="Your account" links={CUSTOMER_LINKS} />}
        {!signedIn && <LinkList title="Sell with us" links={[{ icon: Store, title: 'Seller login', to: '/vendor/login' }]} />}
        <LinkList title="Help and information" links={HELP_LINKS} />
        {signedIn && (
          <button type="button" onClick={isVendor ? vendorLogout : logout} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#E8DED8] bg-white font-semibold text-[#B3261E] hover:bg-[#FBECEE]">
            <LogOut className="h-5 w-5" aria-hidden="true" /> Log out
          </button>
        )}
      </div>
    </main>
  );
};

export default AccountPage;
