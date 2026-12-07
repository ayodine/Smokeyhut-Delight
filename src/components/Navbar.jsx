import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';

const HIDDEN_NAV_PREFIXES = [
  '/onboarding',
  '/checkout',
  '/payment-success',
  '/payment/success',
  '/address',
  '/admin',
  '/ops',
  '/login',
  '/signup',
];

const HomeSvg = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M3.00073 11.9896V14.5C3.00073 17.7998 3.00073 19.4497 4.02586 20.4749C5.05098 21.5 6.7009 21.5 10.0007 21.5H14.0007C17.3005 21.5 18.9504 21.5 19.9756 20.4749C21.0007 19.4497 21.0007 17.7998 21.0007 14.5V11.9896C21.0007 10.3083 21.0007 9.46773 20.6448 8.74005C20.2889 8.01237 19.6254 7.49628 18.2983 6.46411L16.2983 4.90855C14.2338 3.30285 13.2016 2.5 12.0007 2.5C10.7998 2.5 9.76762 3.30285 7.70315 4.90855L5.70314 6.46411C4.37606 7.49628 3.71252 8.01237 3.35663 8.74005C3.00073 9.46773 3.00073 10.3083 3.00073 11.9896Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M15.0002 13.502C15.0002 11.8451 13.657 10.502 12.0002 10.502C10.3433 10.502 9.00024 11.8451 9.00024 13.502C9.00024 15.1588 10.3433 16.502 12.0002 16.502C13.657 16.502 15.0002 15.1588 15.0002 13.502Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  </svg>
);

const MenusSvg = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M2.00024 17H22.0002" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path
      d="M12 7C12 7 13.5 5.96638 13.5 4.69135C13.5 2.43622 10.5 2.43622 10.5 4.69135C10.5 5.96638 12 7 12 7Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <path
      d="M3.00024 17L3.62151 19.4851C3.84409 20.3754 4.64406 21 5.56179 21H18.4386C19.3564 21 20.1563 20.3754 20.3789 19.4851L21.0002 17"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M20.5 14.5C20.0017 10.2768 16.3861 7 12 7C7.61386 7 3.99834 10.2768 3.5 14.5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

const CartSvg = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M2.50049 8.5H21.5005L20.3361 15.4864C19.937 17.8809 19.7375 19.0781 18.8982 19.7891C18.059 20.5 16.8453 20.5 14.4177 20.5H9.58325C7.15574 20.5 5.94198 20.5 5.10275 19.7891C4.26351 19.0781 4.06397 17.8809 3.66489 15.4864L2.50049 8.5Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M12.0005 12.5V16.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16.0007 12.5V16.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8.00024 12.5V16.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M22.5002 8.5H1.50024" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M18.0002 8.5L15.0002 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M6 8.5L9 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const OrdersSvg = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M7 3.5H17C18.6569 3.5 20 4.84315 20 6.5V19.5C20 20.1306 19.2994 20.5112 18.7695 20.1691L16.5 18.7045L14.2305 20.1691C13.9242 20.3668 13.5258 20.3668 13.2195 20.1691L12 19.3821L10.7805 20.1691C10.4742 20.3668 10.0758 20.3668 9.76952 20.1691L7.5 18.7045L5.23048 20.1691C4.70055 20.5112 4 20.1306 4 19.5V6.5C4 4.84315 5.34315 3.5 7 3.5Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M8.5 9H15.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M8.5 13H13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const TABS = [
  {
    id: 'home',
    to: '/',
    label: 'Home',
    Icon: HomeSvg,
    isActive: (pathname) => pathname === '/',
  },
  {
    id: 'menus',
    to: '/menu',
    label: 'Menus',
    Icon: MenusSvg,
    isActive: (pathname) => pathname === '/menu' || pathname === '/shop' || pathname.startsWith('/shop/'),
  },
  {
    id: 'cart',
    to: '/cart',
    label: 'Cart',
    Icon: CartSvg,
    isActive: (pathname) => pathname === '/cart',
  },
  {
    id: 'orders',
    to: '/orders',
    label: 'Orders',
    Icon: OrdersSvg,
    isActive: (pathname) => pathname.startsWith('/orders'),
  },
];

export default function Navbar() {
  const location = useLocation();
  const { itemCount } = useCart();
  const showBottomNav = !HIDDEN_NAV_PREFIXES.some(
    (prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
  );

  if (!showBottomNav) return null;

  const handleTabTap = (active, targetPath) => {
    try {
      navigator.vibrate?.(10);
    } catch {
      // Ignore vibration restrictions
    }
    if (active && location.pathname === targetPath && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <>
      <nav
        className="fig56-bottom-nav fixed left-1/2 -translate-x-1/2 bottom-[max(12px,env(safe-area-inset-bottom))] w-[min(356px,calc(100vw-32px))] h-[54px] bg-[#f5f5f4] border border-[#e7e5e4] rounded-full p-[3px] shadow-[var(--elev-8)] z-[320]"
        aria-label="Mobile navigation"
      >
        <div className="h-full flex items-center justify-center gap-[3px]">
          {TABS.map((tab) => {
            const Icon = tab.Icon;
            const active = tab.isActive(location.pathname);
            return (
              <Link
                key={tab.id}
                to={tab.to}
                onClick={() => handleTabTap(active, tab.to)}
                className={`relative h-full flex-1 flex flex-col items-center justify-center gap-[4px] py-[4px] px-[8px] rounded-full no-underline font-[family-name:var(--font-body)] text-[12px] font-medium tracking-[-0.02em] leading-none transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--ds-red-600)] text-[#f5f5f4]'
                    : 'text-[#78716c]'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon />
                  {tab.id === 'cart' && itemCount > 0 && (
                    <span
                      className={`absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center border ${
                        active
                          ? 'bg-white text-[var(--ds-red-600)] border-white'
                          : 'bg-[var(--ds-red-600)] text-white border-[#f5f5f4]'
                      }`}
                    >
                      {itemCount}
                    </span>
                  )}
                </span>
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      <div className="block h-[78px] bg-white" />
    </>
  );
}
