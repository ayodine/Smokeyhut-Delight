import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { AlertCircle, X } from 'lucide-react';
import { queryClient } from './lib/queryClient';
import { trackPageView } from './lib/analytics';
import { initAttribution } from './lib/attribution';

// Prefetch products as early as possible
import { prefetchProducts } from './lib/productsCache';
prefetchProducts();
initAttribution();

// Context
import { AuthProvider } from './context/AuthContext';
import { CustomerAuthProvider } from './context/CustomerAuthContext';
import { CartProvider } from './context/CartContext';
import { ToastProvider } from './context/ToastContext';
import { SettingsProvider } from './context/SettingsContext';
import { PwaInstallProvider } from './context/PwaInstallContext';

// Components (eager — needed for storefront PWA shell)
import Navbar from './components/Navbar';
import PwaInstallSheet from './components/PwaInstallSheet';
import PopupBannerOverlay from './components/PopupBannerOverlay';
import MealUpsellSheet from './components/MealUpsellSheet';
import SplashOverlay from './components/SplashOverlay';
import OfflineBanner from './components/OfflineBanner';
import { readSavedDeliveryZone } from './components/DeliveryAreaSheet';
import { hasCompletedOnboarding } from './lib/onboardingProfile';
import { useIsDesktop } from './hooks/useIsDesktop';
import DesktopLayout from './components/desktop/DesktopLayout';
import DesktopFlowFrame from './components/desktop/DesktopFlowFrame';
import DesktopHome from './pages/storefront/desktop/DesktopHome';
import DesktopShop from './pages/storefront/desktop/DesktopShop';
import ProtectedRoute from './components/ProtectedRoute';

// Storefront PWA Pages (eager — user-facing, prefetch already running)
import Home from './pages/storefront/Home';
import OnboardingAddress from './pages/storefront/OnboardingAddress';
import OnboardingAddressDetails from './pages/storefront/OnboardingAddressDetails';
import OnboardingSignUp from './pages/storefront/OnboardingSignUp';
import OnboardingLogin from './pages/storefront/OnboardingLogin';
import AddressInfo from './pages/storefront/AddressInfo';
import Shop from './pages/storefront/Shop';
import CartPage from './pages/storefront/Cart';
import Checkout from './pages/storefront/Checkout';
import PaymentSuccess from './pages/storefront/PaymentSuccess';
import StorefrontOrders from './pages/storefront/Orders';
import StorefrontOrderDetail from './pages/storefront/OrderDetail';
import StorefrontTrackOrder from './pages/storefront/TrackOrder';
import About from './pages/storefront/About';
import FAQ from './pages/storefront/FAQ';
import Contact from './pages/storefront/Contact';
import StoreRules from './pages/storefront/StoreRules';
import Privacy from './pages/storefront/Privacy';
import Refund from './pages/storefront/Refund';
import Account from './pages/storefront/Account';
import DesignSystemShowcase from './pages/storefront/DesignSystemShowcase';

// Dashboard Pages (lazy — only loaded when admin navigates to /admin)
const Login         = lazy(() => import('./pages/dashboard/Login'));
const ResetPassword = lazy(() => import('./pages/dashboard/ResetPassword'));
const DashboardLayout = lazy(() => import('./pages/dashboard/Layout'));
const Overview      = lazy(() => import('./pages/dashboard/Overview'));
const Orders        = lazy(() => import('./pages/dashboard/Orders'));
const Pos           = lazy(() => import('./pages/dashboard/Pos'));
const AbandonedCarts = lazy(() => import('./pages/dashboard/AbandonedCarts'));
const Shipping      = lazy(() => import('./pages/dashboard/Shipping'));
const Payments      = lazy(() => import('./pages/dashboard/Payments'));
const Stores        = lazy(() => import('./pages/dashboard/Stores'));
const Products      = lazy(() => import('./pages/dashboard/Products'));
const Customers     = lazy(() => import('./pages/dashboard/Customers'));
const Staff         = lazy(() => import('./pages/dashboard/Staff'));
const Settings      = lazy(() => import('./pages/dashboard/Settings'));
const DeliveryZones = lazy(() => import('./pages/dashboard/DeliveryZones'));
const Coupons       = lazy(() => import('./pages/dashboard/Coupons'));
const PromoOffers   = lazy(() => import('./pages/dashboard/PromoOffers'));
const SalesReport   = lazy(() => import('./pages/dashboard/finance/SalesReport'));
const Expenses      = lazy(() => import('./pages/dashboard/finance/Expenses'));
const Inventory     = lazy(() => import('./pages/dashboard/finance/Inventory'));
const ProductStats  = lazy(() => import('./pages/dashboard/ProductStats'));
const ProductsSold  = lazy(() => import('./pages/dashboard/ProductsSold'));
const MenuPage      = lazy(() => import('./pages/storefront/MenuPage'));

function AdminLoader() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--bg)' }}>
      <div style={{ width: 32, height: 32, border: '3px solid var(--border-subtle)', borderTopColor: 'var(--red)', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
    </div>
  );
}

function DashSubLoader() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '320px' }}>
      <div style={{ width: 28, height: 28, border: '3px solid var(--border-subtle, #333)', borderTopColor: 'var(--red, #c0201f)', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
    </div>
  );
}

class AdminErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Admin Error caught by boundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg, #0d0d0d)',
          color: '#fff',
          padding: '24px',
          textAlign: 'center',
          fontFamily: "'DM Sans', sans-serif"
        }}>
          <div style={{
            background: 'var(--card-bg, #1a1a1a)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '16px',
            padding: '36px',
            maxWidth: '480px',
            width: '100%',
            boxShadow: '0 10px 40px rgba(0,0,0,0.5)'
          }}>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: '0 0 12px', color: 'var(--red, #c0201f)' }}>
              Dashboard Notice
            </h2>
            <p style={{ color: '#aaa', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '24px' }}>
              We encountered an issue loading this section of the admin dashboard.
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button
                onClick={() => window.location.reload()}
                style={{
                  background: 'var(--red, #c0201f)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '10px 20px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Reload Dashboard
              </button>
              <button
                onClick={() => { this.setState({ hasError: false }); window.location.href = '/admin'; }}
                style={{
                  background: 'rgba(255,255,255,0.1)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '10px 20px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Go to Overview
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ScrollToTop() {
  const { pathname, search } = useLocation();
  const isFirstMount = useRef(true);

  useEffect(() => {
    window.scrollTo(0, 0);
    initAttribution();
    if (isFirstMount.current) {
      isFirstMount.current = false;
      // index.html already fires the initial PageView for GA4, Meta, and Snap pixels on full load
      return;
    }
    trackPageView();
  }, [pathname, search]);

  return null;
}

// Redirect visitors from smokeyhutdelight.store straight to the menu page
function StoreHostRedirect() {
  const hostname = window.location.hostname;
  if (hostname === 'smokeyhutdelight.store' || hostname === 'www.smokeyhutdelight.store') {
    return <Navigate to="/menu" replace />;
  }
  return null;
}

function StorefrontLayout() {
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const [splashVisible, setSplashVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    const isHoldMode = new URLSearchParams(window.location.search).get('splash') === 'hold';
    if (isHoldMode) return true;
    try {
      return window.sessionStorage.getItem('smokeyhut_splash_shown') !== '1';
    } catch {
      return true;
    }
  });

  const handleSplashComplete = () => {
    try {
      window.sessionStorage.setItem('smokeyhut_splash_shown', '1');
    } catch {
      // ignore storage errors
    }
    setSplashVisible(false);
  };

  const isFirstTimeVisitor = !readSavedDeliveryZone() && !hasCompletedOnboarding();

  if (isDesktop) {
    return (
      <DesktopLayout>
        <Routes>
          <Route index element={<DesktopHome />} />
          <Route path="onboarding" element={<DesktopFlowFrame><OnboardingAddress /></DesktopFlowFrame>} />
          <Route path="onboarding/address-details" element={<DesktopFlowFrame><OnboardingAddressDetails /></DesktopFlowFrame>} />
          <Route path="onboarding/signup" element={<DesktopFlowFrame><OnboardingSignUp /></DesktopFlowFrame>} />
          <Route path="onboarding/login" element={<DesktopFlowFrame><OnboardingLogin /></DesktopFlowFrame>} />
          <Route path="address" element={<DesktopFlowFrame><AddressInfo /></DesktopFlowFrame>} />
          <Route path="shop" element={<DesktopShop />} />
          <Route path="menu" element={<DesktopShop isMenuRoute />} />
          <Route path="cart" element={<DesktopFlowFrame><CartPage /></DesktopFlowFrame>} />
          <Route path="checkout" element={<DesktopFlowFrame><Checkout /></DesktopFlowFrame>} />
          <Route path="payment/success" element={<DesktopFlowFrame><PaymentSuccess /></DesktopFlowFrame>} />
          <Route path="orders" element={<DesktopFlowFrame><StorefrontOrders /></DesktopFlowFrame>} />
          <Route path="orders/:orderId" element={<DesktopFlowFrame><StorefrontOrderDetail /></DesktopFlowFrame>} />
          <Route path="orders/:orderId/track" element={<DesktopFlowFrame><StorefrontTrackOrder /></DesktopFlowFrame>} />
          <Route path="about" element={<div className="desktop-editorial-page"><About /></div>} />
          <Route path="faq" element={<div className="desktop-editorial-page"><FAQ /></div>} />
          <Route path="contact" element={<div className="desktop-editorial-page"><Contact /></div>} />
          <Route path="store-rules" element={<div className="desktop-editorial-page"><StoreRules /></div>} />
          <Route path="privacy" element={<div className="desktop-editorial-page"><Privacy /></div>} />
          <Route path="refund" element={<div className="desktop-editorial-page"><Refund /></div>} />
          <Route path="account" element={<DesktopFlowFrame><Account /></DesktopFlowFrame>} />
          <Route path="design-system" element={<div className="desktop-editorial-page"><DesignSystemShowcase /></div>} />
        </Routes>
        <PopupBannerOverlay isDesktop />
        <MealUpsellSheet isDesktop />
      </DesktopLayout>
    );
  }

  return (
    <div className="pwa-app-outer">
      <div className="pwa-app-shell">
        <OfflineBanner />
        <Routes>
          <Route index element={isFirstTimeVisitor ? <Navigate to="/onboarding" replace /> : <Home />} />
          <Route path="onboarding" element={<OnboardingAddress />} />
          <Route path="onboarding/address-details" element={<OnboardingAddressDetails />} />
          <Route path="onboarding/signup" element={<OnboardingSignUp />} />
          <Route path="onboarding/login" element={<OnboardingLogin />} />
          <Route path="address" element={<AddressInfo />} />
          <Route path="shop" element={<Shop />} />
          <Route path="menu" element={<Suspense fallback={<AdminLoader />}><MenuPage /></Suspense>} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="payment/success" element={<PaymentSuccess />} />
          <Route path="orders" element={<StorefrontOrders />} />
          <Route path="orders/:orderId" element={<StorefrontOrderDetail />} />
          <Route path="orders/:orderId/track" element={<StorefrontTrackOrder />} />
          <Route path="about" element={<About />} />
          <Route path="faq" element={<FAQ />} />
          <Route path="contact" element={<Contact />} />
          <Route path="store-rules" element={<StoreRules />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="refund" element={<Refund />} />
          <Route path="account" element={<Account />} />
          <Route path="design-system" element={<DesignSystemShowcase />} />
        </Routes>
        <Navbar />
        <SplashOverlay visible={!isDesktop && splashVisible} onComplete={handleSplashComplete} />
        <PopupBannerOverlay isDesktop={false} blocked={splashVisible} />
        <MealUpsellSheet isDesktop={false} blocked={splashVisible} />
        {!location.pathname.startsWith('/payment') && !location.pathname.startsWith('/onboarding') && (
          <PwaInstallSheet />
        )}
      </div>
    </div>
  );
}

// Emergency notification modal component (auto-dismissible, auto-expires today at 5:00 PM Lagos Time)
function EmergencyNoticeModal() {
  const location = useLocation();
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const checkExpiry = () => {
      // Lagos timezone UTC+1. 5:00 PM is 17:00:00
      const expiry = new Date('2026-05-31T17:00:00+01:00').getTime();
      setActive(Date.now() < expiry);
    };
    checkExpiry();
    const interval = setInterval(checkExpiry, 10000);
    return () => clearInterval(interval);
  }, []);

  if (dismissed || !active || location.pathname.startsWith('/admin')) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
  };

  return (
    <>
      {/* Overlay backdrop */}
      <div 
        onClick={handleDismiss}
        style={{ 
          position: 'fixed', 
          inset: 0, 
          zIndex: 99999, 
          background: 'rgba(0,0,0,0.85)', 
          backdropFilter: 'blur(5px)',
          transition: 'all 0.3s ease'
        }} 
      />
      {/* Modal box */}
      <div 
        style={{
          position: 'fixed', 
          top: '50%', 
          left: '50%', 
          transform: 'translate(-50%, -50%)',
          zIndex: 100000, 
          background: 'var(--card-bg, #1a1a1a)', 
          width: '90%', 
          maxWidth: 460,
          borderRadius: 20, 
          padding: '36px 28px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.5)', 
          color: 'var(--text, #fff)',
          border: '1px solid var(--border-subtle, #333)',
          fontFamily: "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif",
          textAlign: 'center',
          animation: 'fadeInScale 0.3s ease-out'
        }}
      >
        {/* Close "X" Button */}
        <button 
          onClick={handleDismiss} 
          style={{ 
            position: 'absolute', 
            top: 20, 
            right: 20, 
            background: 'rgba(255, 255, 255, 0.05)', 
            border: 'none', 
            color: 'var(--text-muted, #888)', 
            width: 36, 
            height: 36, 
            borderRadius: '50%', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            cursor: 'pointer',
            transition: 'background 0.2s, color 0.2s'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
            e.currentTarget.style.color = '#fff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
            e.currentTarget.style.color = 'var(--text-muted, #888)';
          }}
        >
          <X size={20} />
        </button>

        {/* Warning Icon Badge */}
        <div style={{
          width: 60,
          height: 60,
          borderRadius: '50%',
          background: 'rgba(239, 68, 68, 0.1)',
          color: '#ef4444',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px',
          border: '1px solid rgba(239, 68, 68, 0.2)'
        }}>
          <AlertCircle size={28} />
        </div>

        {/* Title */}
        <h3 style={{ 
          margin: '0 0 12px 0', 
          fontSize: '1.4rem', 
          fontWeight: 800, 
          fontFamily: "'Mona Sans', sans-serif" 
        }}>
          Important Notice
        </h3>

        <p style={{ 
          margin: '0 0 28px 0', 
          fontSize: '0.92rem', 
          color: 'var(--text-muted, #aaa)', 
          lineHeight: 1.6,
          fontWeight: 500
        }}>
          Due to operational scheduling, all new orders will be delivered with the first batch tomorrow.
        </p>

        {/* Action Button */}
        <button 
          onClick={handleDismiss}
          style={{ 
            width: '100%',
            padding: '14px 28px', 
            borderRadius: 12, 
            border: 'none', 
            background: 'var(--red, #c0201f)', 
            color: '#fff', 
            fontWeight: 800, 
            fontSize: '0.95rem',
            cursor: 'pointer', 
            fontFamily: "'DM Sans', sans-serif",
            boxShadow: '0 4px 16px rgba(192, 32, 31, 0.3)',
            transition: 'transform 0.2s, background 0.2s, boxShadow 0.2s'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = '#d92c2b';
            e.currentTarget.style.transform = 'translateY(-2px)';
            e.currentTarget.style.boxShadow = '0 6px 20px rgba(192, 32, 31, 0.4)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'var(--red, #c0201f)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = '0 4px 16px rgba(192, 32, 31, 0.3)';
          }}
        >
          I Understand
        </button>
      </div>
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SettingsProvider>
        <AuthProvider>
          <CustomerAuthProvider>
          <CartProvider>
            <ToastProvider>
              <PwaInstallProvider>
              <ScrollToTop />
              <StoreHostRedirect />
              <EmergencyNoticeModal />
              <Routes>
                {/* Admin (lazy-loaded with error boundary & visible loaders) */}
                <Route path="/admin/login" element={
                  <AdminErrorBoundary>
                    <Suspense fallback={<AdminLoader />}><Login /></Suspense>
                  </AdminErrorBoundary>
                } />
                <Route path="/admin/reset-password" element={
                  <AdminErrorBoundary>
                    <Suspense fallback={<AdminLoader />}><ResetPassword /></Suspense>
                  </AdminErrorBoundary>
                } />
                <Route path="/admin" element={
                  <AdminErrorBoundary>
                    <Suspense fallback={<AdminLoader />}>
                      <ProtectedRoute>
                        <DashboardLayout />
                      </ProtectedRoute>
                    </Suspense>
                  </AdminErrorBoundary>
                }>
                  <Route index element={<Suspense fallback={<DashSubLoader />}><Overview /></Suspense>} />
                  <Route path="orders" element={<Suspense fallback={<DashSubLoader />}><Orders /></Suspense>} />
                  <Route path="pos" element={<Suspense fallback={<DashSubLoader />}><Pos /></Suspense>} />
                  <Route path="abandoned-carts" element={<Suspense fallback={<DashSubLoader />}><AbandonedCarts /></Suspense>} />
                  <Route path="shipping" element={<Suspense fallback={<DashSubLoader />}><Shipping /></Suspense>} />
                  <Route path="payments" element={<Suspense fallback={<DashSubLoader />}><Payments /></Suspense>} />
                  <Route path="stores" element={<Suspense fallback={<DashSubLoader />}><Stores /></Suspense>} />
                  <Route path="products" element={<Suspense fallback={<DashSubLoader />}><Products /></Suspense>} />
                  <Route path="stats" element={<Suspense fallback={<DashSubLoader />}><ProductStats /></Suspense>} />
                  <Route path="products-sold" element={<Suspense fallback={<DashSubLoader />}><ProductsSold /></Suspense>} />
                  <Route path="customers" element={<Suspense fallback={<DashSubLoader />}><Customers /></Suspense>} />
                  <Route path="staff" element={<Suspense fallback={<DashSubLoader />}><Staff /></Suspense>} />
                  <Route path="zones" element={<Suspense fallback={<DashSubLoader />}><DeliveryZones /></Suspense>} />
                  <Route path="coupons" element={<Suspense fallback={<DashSubLoader />}><Coupons /></Suspense>} />
                  <Route path="promos" element={<Suspense fallback={<DashSubLoader />}><PromoOffers /></Suspense>} />
                  <Route path="finance/sales" element={<Suspense fallback={<DashSubLoader />}><SalesReport /></Suspense>} />
                  <Route path="finance/expenses" element={<Suspense fallback={<DashSubLoader />}><Expenses /></Suspense>} />
                  <Route path="finance/inventory" element={<Suspense fallback={<DashSubLoader />}><Inventory /></Suspense>} />
                  <Route path="settings" element={<Suspense fallback={<DashSubLoader />}><Settings /></Suspense>} />
                </Route>

                {/* Storefront (includes /menu & /orders in unified shell) */}
                <Route path="/*" element={<StorefrontLayout />} />
              </Routes>
              </PwaInstallProvider>
            </ToastProvider>
          </CartProvider>
          </CustomerAuthProvider>
        </AuthProvider>
      </SettingsProvider>
    </BrowserRouter>
    </QueryClientProvider>
  );
}
