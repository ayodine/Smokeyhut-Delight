import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  CircleChevronDown,
  LogOut,
  Menu as MenuIcon,
  Package,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { motion as Motion } from 'motion/react';
import { useCart } from '../../context/CartContext';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useDesktopShell } from './DesktopShellContext';

const NAV_ITEM_FONT_CLASS =
  'font-[family-name:var(--font-heading)] font-bold text-[15.5px] sm:text-[16px] tracking-[-0.05em]';

const BRAND_PILL_FONT_CLASS =
  'font-[family-name:var(--font-heading)] font-bold text-[15.5px] sm:text-[16px] tracking-[-0.03em]';

const RUBBER_PILL_SPRING = {
  type: 'spring',
  stiffness: 420,
  damping: 20,
  mass: 0.72,
};

export default function DesktopNavbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { itemCount } = useCart();
  const { user, signInWithGoogle, signOut } = useCustomerAuth();
  const { openCart } = useDesktopShell();

  const routeKey = `${location.pathname}${location.hash}`;
  const [menuState, setMenuState] = useState({ name: null, routeKey });
  const [optimisticNav, setOptimisticNav] = useState({ key: null, routeKey });
  const [bounceState, setBounceState] = useState({ key: null, count: 0 });

  const activeMenu = menuState.routeKey === routeKey ? menuState.name : null;
  const moreOpen = activeMenu === 'more';
  const accountOpen = activeMenu === 'account';
  const mobileMenuOpen = activeMenu === 'mobile';

  const closeAllMenus = () => setMenuState({ name: null, routeKey });
  const toggleMenu = (name) =>
    setMenuState((prev) =>
      prev.routeKey === routeKey && prev.name === name
        ? { name: null, routeKey }
        : { name, routeKey }
    );

  const navRootRef = useRef(null);

  useEffect(() => {
    const handleOutside = (event) => {
      if (navRootRef.current && !navRootRef.current.contains(event.target)) {
        setMenuState((prev) => (prev.name ? { name: null, routeKey: prev.routeKey } : prev));
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const triggerNavRubber = (navKey) => {
    setOptimisticNav({ key: navKey, routeKey });
    setBounceState((prev) => ({ key: navKey, count: prev.count + 1 }));
  };

  const handleAnchorNav = (hash, navKey = null) => {
    closeAllMenus();
    if (navKey) triggerNavRubber(navKey);
    if (location.pathname === '/') {
      const target = document.getElementById(hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        navigate(`/#${hash}`, { replace: true });
        return;
      }
    }
    navigate(`/#${hash}`);
  };

  const meta = user?.user_metadata || {};
  const customerFirstName = meta.given_name || (meta.full_name || user?.email || 'Account').split(' ')[0];

  const isMenuRoute = location.pathname === '/menu' || location.pathname === '/shop';
  const isOrdersRoute = location.pathname.startsWith('/orders');
  const isAreasRoute = location.hash === '#delivery-areas';
  const resolvedRouteNav = isMenuRoute ? 'menu' : isOrdersRoute ? 'orders' : isAreasRoute ? 'areas' : null;
  const currentActiveNav = optimisticNav.routeKey === routeKey ? optimisticNav.key : resolvedRouteNav;

  const isMenuActive = currentActiveNav === 'menu';
  const isOrdersActive = currentActiveNav === 'orders';
  const isAreasActive = currentActiveNav === 'areas';

  const rubberAnimate = (key) =>
    bounceState.key === key
      ? {
          scaleX: [1, 1.15, 0.93, 1.04, 1],
          scaleY: [1, 0.85, 1.07, 0.97, 1],
        }
      : { scaleX: 1, scaleY: 1 };

  return (
    <header ref={navRootRef} className="fixed top-4 sm:top-6 lg:top-[clamp(24px,4.8svh,44px)] inset-x-0 z-[320] pointer-events-none">
      <div className="relative w-full max-w-[1512px] mx-auto px-4 sm:px-6 lg:px-[6.33%] flex items-center justify-between gap-3">
        {/* Left: Figma Red Brand Pill */}
        <Link
          to="/"
          onClick={() => setOptimisticNav({ key: null, routeKey })}
          className={`smh-btn-micro pointer-events-auto h-[44px] sm:h-[48px] px-3.5 sm:px-4 rounded-full bg-[#C31C1A] text-[#FFEFE9] shadow-[0_8px_24px_rgba(147,3,3,0.22)] inline-flex items-center gap-2 no-underline hover:bg-[#a81716] shrink-0 ${BRAND_PILL_FONT_CLASS}`}
        >
          <img
            src="/logo.svg"
            alt="Smokeyhut Delight"
            width="26"
            height="26"
            className="w-[24px] h-[24px] sm:w-[26px] sm:h-[26px] object-contain"
          />
          <span className="whitespace-nowrap">Smokeyhut Delight</span>
        </Link>

        {/* Center Desktop Navigation Pill (Figma 229:7430 — centered horizontally + rubber switcher) */}
        <nav
          aria-label="Desktop navigation"
          className="pointer-events-auto hidden lg:inline-flex lg:absolute lg:left-1/2 lg:-translate-x-1/2 items-center gap-1.5 h-[48px] p-[3px] rounded-full bg-white shadow-[0_8px_24px_rgba(20,27,52,0.10)]"
        >
          <Motion.div
            key={bounceState.key === 'menu' ? `menu-${bounceState.count}` : 'menu'}
            animate={rubberAnimate('menu')}
            transition={{ duration: 0.42, ease: [0.34, 1.56, 0.64, 1] }}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scaleX: 1.14, scaleY: 0.86 }}
            className="relative"
          >
            <Link
              to="/menu"
              onClick={() => triggerNavRubber('menu')}
              className={`relative z-10 h-[42px] px-5 rounded-full no-underline inline-flex items-center whitespace-nowrap transition-colors ${NAV_ITEM_FONT_CLASS} ${
                isMenuActive
                  ? 'text-[#C31C1A]'
                  : 'text-[#57534E] hover:text-[#1c1917] hover:bg-[#fafaf9]'
              }`}
            >
              {isMenuActive && (
                <Motion.span
                  layoutId="desktop-nav-active-pill"
                  transition={RUBBER_PILL_SPRING}
                  className="absolute inset-0 rounded-full bg-[#FFF0EE] -z-10"
                  aria-hidden="true"
                />
              )}
              <span>Menu</span>
            </Link>
          </Motion.div>

          <Motion.div
            key={bounceState.key === 'orders' ? `orders-${bounceState.count}` : 'orders'}
            animate={rubberAnimate('orders')}
            transition={{ duration: 0.42, ease: [0.34, 1.56, 0.64, 1] }}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scaleX: 1.14, scaleY: 0.86 }}
            className="relative"
          >
            <Link
              to="/orders"
              onClick={() => triggerNavRubber('orders')}
              className={`relative z-10 h-[42px] px-3.5 rounded-full no-underline inline-flex items-center whitespace-nowrap transition-colors ${NAV_ITEM_FONT_CLASS} ${
                isOrdersActive
                  ? 'text-[#C31C1A]'
                  : 'text-[#57534E] hover:text-[#1c1917] hover:bg-[#fafaf9]'
              }`}
            >
              {isOrdersActive && (
                <Motion.span
                  layoutId="desktop-nav-active-pill"
                  transition={RUBBER_PILL_SPRING}
                  className="absolute inset-0 rounded-full bg-[#FFF0EE] -z-10"
                  aria-hidden="true"
                />
              )}
              <span>Orders</span>
            </Link>
          </Motion.div>

          <Motion.div
            key={bounceState.key === 'areas' ? `areas-${bounceState.count}` : 'areas'}
            animate={rubberAnimate('areas')}
            transition={{ duration: 0.42, ease: [0.34, 1.56, 0.64, 1] }}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scaleX: 1.14, scaleY: 0.86 }}
            className="relative"
          >
            <button
              type="button"
              onClick={() => handleAnchorNav('delivery-areas', 'areas')}
              className={`relative z-10 h-[42px] px-3.5 rounded-full border-0 cursor-pointer inline-flex items-center whitespace-nowrap transition-colors ${NAV_ITEM_FONT_CLASS} ${
                isAreasActive
                  ? 'bg-transparent text-[#C31C1A]'
                  : 'bg-transparent text-[#57534E] hover:text-[#1c1917] hover:bg-[#fafaf9]'
              }`}
            >
              {isAreasActive && (
                <Motion.span
                  layoutId="desktop-nav-active-pill"
                  transition={RUBBER_PILL_SPRING}
                  className="absolute inset-0 rounded-full bg-[#FFF0EE] -z-10"
                  aria-hidden="true"
                />
              )}
              <span>Delivery Areas</span>
            </button>
          </Motion.div>

          {/* Red "More" Dropdown Trigger + Figma Frame 91 Floating Pill Stack */}
          <div className="relative">
            <button
              type="button"
              onClick={() => toggleMenu('more')}
              aria-expanded={moreOpen}
              className={`smh-btn-micro h-[42px] px-5 rounded-full bg-[#C31C1A] text-[#FFEFE9] border-0 cursor-pointer inline-flex items-center gap-2 whitespace-nowrap hover:bg-[#a81716] ${NAV_ITEM_FONT_CLASS}`}
            >
              <span>More</span>
              <CircleChevronDown
                size={18}
                strokeWidth={1.9}
                className={`transition-transform duration-200 ${moreOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {moreOpen && (
              <div className="absolute right-0 top-[50px] flex flex-col items-stretch gap-[4px] min-w-[118px]">
                <Link
                  to="/about"
                  onClick={closeAllMenus}
                  className={`smh-btn-micro h-[36px] px-4 rounded-full bg-white shadow-[0_4px_14px_rgba(20,27,52,0.08)] border-0 no-underline inline-flex items-center justify-center text-[#57534E] hover:bg-[#FFF0EE] hover:text-[#C31C1A] whitespace-nowrap cursor-pointer ${NAV_ITEM_FONT_CLASS}`}
                >
                  Our Story
                </Link>
                <Link
                  to="/store-rules"
                  onClick={closeAllMenus}
                  className={`smh-btn-micro h-[36px] px-4 rounded-full bg-white shadow-[0_4px_14px_rgba(20,27,52,0.08)] border-0 no-underline inline-flex items-center justify-center text-[#57534E] hover:bg-[#FFF0EE] hover:text-[#C31C1A] whitespace-nowrap cursor-pointer ${NAV_ITEM_FONT_CLASS}`}
                >
                  Store Rules
                </Link>
                <button
                  type="button"
                  onClick={() => handleAnchorNav('faqs')}
                  className={`smh-btn-micro h-[36px] px-4 rounded-full bg-white shadow-[0_4px_14px_rgba(20,27,52,0.08)] border-0 no-underline inline-flex items-center justify-center text-[#57534E] hover:bg-[#FFF0EE] hover:text-[#C31C1A] whitespace-nowrap cursor-pointer ${NAV_ITEM_FONT_CLASS}`}
                >
                  Faq
                </button>
              </div>
            )}
          </div>
        </nav>

        {/* Right Desktop Cluster: Sign in pill + Circular Red Cart */}
        <div className="pointer-events-auto hidden lg:flex items-center gap-[4px]">
          {!user ? (
            <button
              type="button"
              onClick={signInWithGoogle}
              className={`smh-btn-micro h-[48px] px-[16px] rounded-full bg-white shadow-[0_8px_24px_rgba(20,27,52,0.10)] border-0 inline-flex items-center gap-2 text-[#141210] cursor-pointer hover:bg-[#FFF0EE] hover:text-[#C31C1A] whitespace-nowrap ${NAV_ITEM_FONT_CLASS}`}
            >
              <span>Sign in</span>
            </button>
          ) : (
            <div className="relative">
              <button
                type="button"
                onClick={() => toggleMenu('account')}
                aria-expanded={accountOpen}
                className={`smh-btn-micro h-[48px] px-4 rounded-full bg-white shadow-[0_8px_24px_rgba(20,27,52,0.10)] border-0 inline-flex items-center gap-2 text-[#141210] cursor-pointer whitespace-nowrap ${NAV_ITEM_FONT_CLASS}`}
              >
                {meta.avatar_url ? (
                  <img src={meta.avatar_url} alt="" className="w-[24px] h-[24px] rounded-full object-cover" />
                ) : (
                  <User size={16} className="text-[#C31C1A]" aria-hidden="true" />
                )}
                <span>{customerFirstName}</span>
                <ChevronDown size={14} className="text-[#78716c]" aria-hidden="true" />
              </button>

              {accountOpen && (
                <div className="absolute right-0 top-[54px] w-[190px] bg-white border border-[#e7e5e4] rounded-[16px] shadow-[var(--elev-12)] overflow-hidden py-1.5">
                  <Link
                    to="/orders"
                    onClick={closeAllMenus}
                    className={`flex items-center gap-2.5 px-4 py-2.5 text-[#141210] no-underline hover:bg-[#fafaf9] ${NAV_ITEM_FONT_CLASS}`}
                  >
                    <Package size={15} className="text-[#c31c1a]" aria-hidden="true" />
                    <span>My Orders</span>
                  </Link>
                  <Link
                    to="/account"
                    onClick={closeAllMenus}
                    className={`flex items-center gap-2.5 px-4 py-2.5 text-[#141210] no-underline hover:bg-[#fafaf9] ${NAV_ITEM_FONT_CLASS}`}
                  >
                    <User size={15} className="text-[#57534e]" aria-hidden="true" />
                    <span>Account</span>
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      closeAllMenus();
                      await signOut();
                    }}
                    className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-[#c31c1a] bg-transparent border-0 border-t border-[#f5f5f4] cursor-pointer hover:bg-[#fff0ee] text-left ${NAV_ITEM_FONT_CLASS}`}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={openCart}
            aria-label={`Open shopping bag (${itemCount} items)`}
            className="smh-btn-micro relative w-[48px] h-[48px] rounded-full bg-[#C31C1A] text-white border-0 shadow-[0_8px_22px_rgba(147,3,3,0.28)] inline-flex items-center justify-center cursor-pointer hover:bg-[#a81716]"
          >
            <ShoppingBag size={19} strokeWidth={2} aria-hidden="true" />
            {itemCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[#141210] text-white text-[11px] font-bold flex items-center justify-center border-2 border-white leading-none">
                {itemCount}
              </span>
            )}
          </button>
        </div>

        {/* Right Mobile & Tablet Cluster */}
        <div className="pointer-events-auto flex lg:hidden items-center gap-2">
          <Link
            to="/menu"
            className={`smh-btn-micro h-[44px] px-3.5 rounded-full bg-white shadow-[0_8px_20px_rgba(20,27,52,0.12)] no-underline inline-flex items-center text-[#141210] ${NAV_ITEM_FONT_CLASS}`}
          >
            Menu
          </Link>

          <button
            type="button"
            onClick={openCart}
            aria-label={`Open shopping bag (${itemCount} items)`}
            className="smh-btn-micro relative w-[44px] h-[44px] rounded-full bg-[#C31C1A] text-white border-0 shadow-[0_8px_20px_rgba(147,3,3,0.28)] inline-flex items-center justify-center cursor-pointer"
          >
            <ShoppingBag size={18} strokeWidth={2} aria-hidden="true" />
            {itemCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#141210] text-white text-[10px] font-bold flex items-center justify-center border-2 border-white leading-none">
                {itemCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleMenu('mobile')}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="smh-btn-micro w-[44px] h-[44px] rounded-full bg-white text-[#141210] border-0 shadow-[0_8px_20px_rgba(20,27,52,0.12)] inline-flex items-center justify-center cursor-pointer"
          >
            {mobileMenuOpen ? <X size={19} aria-hidden="true" /> : <MenuIcon size={19} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Slide-Down Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden pointer-events-auto max-w-[1340px] mx-auto px-4 sm:px-6 mt-2">
          <div className="bg-white rounded-[22px] border border-[#e7e5e4] shadow-[var(--elev-12)] p-3 flex flex-col gap-1">
            <Link
              to="/menu"
              onClick={closeAllMenus}
              className={`px-3.5 py-2.5 rounded-[12px] text-[#141210] no-underline hover:bg-[#fafaf9] ${NAV_ITEM_FONT_CLASS}`}
            >
              Menu
            </Link>
            <Link
              to="/orders"
              onClick={closeAllMenus}
              className={`px-3.5 py-2.5 rounded-[12px] text-[#141210] no-underline hover:bg-[#fafaf9] ${NAV_ITEM_FONT_CLASS}`}
            >
              Orders
            </Link>
            <button
              type="button"
              onClick={() => handleAnchorNav('delivery-areas')}
              className={`w-full text-left px-3.5 py-2.5 rounded-[12px] bg-transparent border-0 text-[#141210] cursor-pointer hover:bg-[#fafaf9] ${NAV_ITEM_FONT_CLASS}`}
            >
              Delivery Areas
            </button>
            <Link
              to="/about"
              onClick={closeAllMenus}
              className={`px-3.5 py-2.5 rounded-[12px] text-[#141210] no-underline hover:bg-[#fafaf9] ${NAV_ITEM_FONT_CLASS}`}
            >
              Our Story
            </Link>
            <Link
              to="/store-rules"
              onClick={closeAllMenus}
              className={`px-3.5 py-2.5 rounded-[12px] text-[#141210] no-underline hover:bg-[#fafaf9] ${NAV_ITEM_FONT_CLASS}`}
            >
              Store Rules
            </Link>
            <button
              type="button"
              onClick={() => handleAnchorNav('faqs')}
              className={`w-full text-left px-3.5 py-2.5 rounded-[12px] bg-transparent border-0 text-[#141210] cursor-pointer hover:bg-[#fafaf9] ${NAV_ITEM_FONT_CLASS}`}
            >
              Faq
            </button>
            <div className="pt-2 mt-1 border-t border-[#f5f5f4]">
              {!user ? (
                <button
                  type="button"
                  onClick={() => {
                    closeAllMenus();
                    signInWithGoogle();
                  }}
                  className={`w-full h-[44px] rounded-full bg-[#141210] text-white border-0 cursor-pointer ${NAV_ITEM_FONT_CLASS}`}
                >
                  Sign in
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2 px-1">
                  <Link
                    to="/account"
                    onClick={closeAllMenus}
                    className={`text-[#141210] no-underline ${NAV_ITEM_FONT_CLASS}`}
                  >
                    {customerFirstName} — Account
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      closeAllMenus();
                      await signOut();
                    }}
                    className={`px-3 py-1.5 rounded-full bg-[#fff0ee] text-[#C31C1A] border-0 cursor-pointer ${NAV_ITEM_FONT_CLASS}`}
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
