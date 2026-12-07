import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys } from '../../lib/queryClient';
import Shop, { groupTopLevelCategories, resolveCategorySelection } from './Shop';

vi.mock('../../context/CartContext', () => ({
  useCart: () => ({
    items: [],
    total: 0,
    itemCount: 0,
    addItem: vi.fn(),
  }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({
    showToast: vi.fn(),
  }),
}));

vi.mock('../../lib/analytics', () => ({
  trackViewContent: vi.fn(),
}));

const MOCK_CATEGORIES = [
  { id: 'guineafowl', label: 'Guinea Fowl', parent_id: null, sort_order: 1 },
  { id: 'foods', label: 'Rice', parent_id: null, sort_order: 2 },
  { id: 'buka-rice', label: 'Buka Rice', parent_id: 'foods', sort_order: 7 },
  { id: 'sides', label: 'Sides & Extras', parent_id: null, sort_order: 6 },
];

const MOCK_PRODUCTS = [
  {
    id: 72,
    name: 'BUKA RICE COMBO',
    category_id: 'buka-rice',
    price: 8500,
    stock: 12,
    is_active: true,
    same_day_cutoff: '15:00:00',
    variants: [],
  },
  {
    id: 101,
    name: 'Smokey Jollof Rice Bowl',
    category_id: 'foods',
    price: 6500,
    stock: 10,
    is_active: true,
    variants: [],
  },
  {
    id: 11,
    name: 'Smokey Beef Jerkey (kilishi) 125g',
    category_id: 'sides',
    price: 4500,
    stock: 15,
    is_active: true,
    variants: [],
  },
];

function renderShopAt(url, { initialCatMenuOpen = false } = {}) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  qc.setQueryData(queryKeys.storefrontFeed, {
    categories: MOCK_CATEGORIES,
    products: MOCK_PRODUCTS,
    rawProducts: MOCK_PRODUCTS,
    feed: { categories: MOCK_CATEGORIES },
  });

  return renderToString(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <Shop isMenuRoute initialCatMenuOpen={initialCatMenuOpen} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Shop subcategory filter UX and Rice category normalization', () => {
  it('groups top-level categories with nested child arrays and no parent > child strings', () => {
    const grouped = groupTopLevelCategories(MOCK_CATEGORIES);
    expect(grouped.map((c) => c.id)).toEqual(['all', 'guineafowl', 'foods', 'sides']);

    const riceGroup = grouped.find((c) => c.id === 'foods');
    expect(riceGroup?.label).toBe('Rice');
    expect(riceGroup?.children).toEqual([
      { id: 'buka-rice', label: 'Buka Rice', parent_id: 'foods', sort_order: 7 },
    ]);
  });

  it('resolves child categories and /menu?category=rice alias cleanly to parent Rice + subfilter', () => {
    expect(resolveCategorySelection('foods', '', MOCK_CATEGORIES)).toEqual({
      categoryId: 'foods',
      subFilter: 'all',
    });
    expect(resolveCategorySelection('buka-rice', '', MOCK_CATEGORIES)).toEqual({
      categoryId: 'foods',
      subFilter: 'subcat:buka-rice',
    });
    expect(resolveCategorySelection('foods', 'buka-rice', MOCK_CATEGORIES)).toEqual({
      categoryId: 'foods',
      subFilter: 'subcat:buka-rice',
    });
    expect(resolveCategorySelection('rice', '', MOCK_CATEGORIES)).toEqual({
      categoryId: 'foods',
      subFilter: 'all',
    });
  });

  it('renders /menu?category=foods with clean Rice header, horizontal Buka Rice pill, and zero breadcrumbs', () => {
    const html = renderShopAt('/menu?category=foods');

    expect(html).toContain('>Rice</h1>');
    expect(html).toContain('>All</button>');
    expect(html).toContain('>Buka Rice</button>');
    expect(html).toContain('BUKA RICE COMBO');
    expect(html).toContain('Smokey Jollof Rice Bowl');
    expect(html).not.toContain('Smokey Beef Jerkey (kilishi) 125g');
    expect(html).not.toContain('Foods &gt; Buka Rice');
    expect(html).not.toContain('Rice &gt; Buka Rice');
    expect(html).not.toContain('Foods > Buka Rice');
    expect(html).not.toContain('Rice > Buka Rice');
  });

  it('renders grouped Filter categories bottom sheet with nested All Rice and Buka Rice sub-pills', () => {
    const html = renderShopAt('/menu?category=foods', { initialCatMenuOpen: true })
      .replace(/<!--\s*-->/g, '');

    expect(html).toContain('aria-label="Rice subcategories"');
    expect(html).toContain('>All Rice</button>');
    expect(html).toContain('>Buka Rice</button>');
    expect(html).not.toContain('Foods &gt; Buka Rice');
    expect(html).not.toContain('Rice &gt; Buka Rice');
  });

  it('resolves /menu?category=buka-rice to Rice header, active Buka Rice sub-pill, and filtered products', () => {
    const html = renderShopAt('/menu?category=buka-rice');

    expect(html).toContain('>Rice</h1>');
    expect(html).toContain('BUKA RICE COMBO');
    expect(html).not.toContain('Smokey Jollof Rice Bowl');
    expect(html).not.toContain('Rice &gt; Buka Rice');
  });

  it('resolves /menu?category=rice alias to clean Rice view', () => {
    const html = renderShopAt('/menu?category=rice');

    expect(html).toContain('>Rice</h1>');
    expect(html).toContain('BUKA RICE COMBO');
    expect(html).toContain('Smokey Jollof Rice Bowl');
  });
});
