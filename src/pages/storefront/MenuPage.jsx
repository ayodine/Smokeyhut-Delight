import React from 'react';
import Shop from './Shop';

// Unified /menu entrypoint sharing CartContext, ProductDetailSheet and single Checkout flow
export default function MenuPage() {
  return <Shop isMenuRoute />;
}
