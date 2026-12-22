import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bars3Icon, BuildingStorefrontIcon, HomeIcon, ShoppingBagIcon, Squares2X2Icon } from '@heroicons/react/24/solid';
import { Building2, ChevronRight, Heart, Info, MessageCircle, Newspaper, Package, PackageSearch, Recycle, Trophy, X } from 'lucide-react';
import { hidesTabBar } from '../utils/mobileNav';

const TABS = [
  { label: 'Home', to: '/', icon: HomeIcon, match: /^\/$/ },
  { label: 'Shop', to: '/products', icon: ShoppingBagIcon, match: /^\/(products|search)$/ },
  { label: 'Categories', to: '/categories', icon: Squares2X2Icon, match: /^\/(categories|category-group)(\/|$)/ },
  { label: 'Wholesale', to: '/contact-wholeseller', icon: BuildingStorefrontIcon, match: /^\/(contact-wholeseller|wholesale)(\/|$)/ }
];
const MORE = [
  { icon: Trophy, title: 'Best sellers', text: 'Popular choices from across the shop', to: '/best-sellers' },
  { icon: Recycle, title: 'Used products', text: 'Buy or sell second-hand items', to: '/used-products' },
  { icon: Building2, title: 'Property', text: 'Houses, plots and shops for sale', to: '/properties' },
  { icon: Heart, title: 'Saved items', text: 'Products you saved with the heart', to: '/wishlist' },
  { icon: Package, title: 'My orders', text: 'Orders on your account', to: '/orders' },
  { icon: PackageSearch, title: 'Track an order', text: 'With your order number and email', to: '/track-order' },
  { icon: MessageCircle, title: 'Contact us', to: '/contact' },
  { icon: Info, title: 'About us', to: '/about' },
  { icon: Newspaper, title: 'Blog', to: '/blog' }
];
const MORE_MATCH = /^\/(best-sellers|used-products|sell-used-products|properties|sell-property|orders?|track-order|order-confirmation|wishlist|contact|about|blog)(\/|$)/i;

/**
 * Main navigation on phones (below 768px). Search, cart and account are in the
 * header, so this bar holds pages only. Styles: .tabbar in index.css.
 */
const MobileTabBar = () => {
  const { pathname } = useLocation();
  const sheetRef = useRef(null);
  const hidden = hidesTabBar(pathname);

  // Leaves room under the page, so the bar never covers the footer
  useEffect(() => {
    document.body.classList.toggle('has-tabbar', !hidden);
    return () => document.body.classList.remove('has-tabbar');
  }, [hidden]);

  if (hidden) return null;
  const close = () => sheetRef.current.close();

  return (
    <>
      <nav className="tabbar" aria-label="Main">
        {TABS.map(({ label, to, icon, match }) => (
          <Link key={to} to={to} className="tabbar-item" aria-current={match.test(pathname) ? 'page' : undefined}>
            {React.createElement(icon, { className: 'h-6 w-6', 'aria-hidden': true })}
            {label}
          </Link>
        ))}
        <button type="button" className="tabbar-item" aria-haspopup="dialog" aria-current={MORE_MATCH.test(pathname) ? 'true' : undefined} onClick={() => sheetRef.current.showModal()}>
          <Bars3Icon className="h-6 w-6" aria-hidden="true" />
          More
        </button>
      </nav>

      <dialog ref={sheetRef} className="cart-panel" aria-labelledby="more-title" onClick={(e) => { if (e.target === sheetRef.current) close(); }}>
        <div className="max-h-[inherit] overflow-y-auto px-4 pb-6 pt-3 font-body">
          <div className="flex items-center justify-between">
            <h2 id="more-title" className="font-display text-2xl font-bold">More</h2>
            <button type="button" onClick={close} aria-label="Close" className="-mr-1 flex h-11 w-11 items-center justify-center rounded-full text-[#6B6163] hover:bg-[#F5EFEB]"><X className="h-5 w-5" /></button>
          </div>
          <ul className="mt-1 divide-y divide-[#EDE5DF]">
            {MORE.map(({ icon, title, text, to }) => (
              <li key={to}>
                <Link to={to} onClick={close} className="flex min-h-14 items-center gap-4 py-2">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4E9ED] text-[#5B1830]">{React.createElement(icon, { className: 'h-5 w-5', strokeWidth: 1.7, 'aria-hidden': true })}</span>
                  <span className="flex-1"><span className="block font-semibold">{title}</span>{text && <span className="block text-sm text-[#6B6163]">{text}</span>}</span>
                  <ChevronRight className="h-5 w-5 text-[#8B6F63]" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
};

export default MobileTabBar;
