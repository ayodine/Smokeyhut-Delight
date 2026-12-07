import React, { useState, useEffect } from 'react';
import {
  Plus, Loader2, Edit2, Check, X, AlertTriangle, Trash2,
  Package, TrendingDown, ArrowUp, ArrowDown, RefreshCw,
  Archive, BarChart2, ClipboardList, Filter,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { SkelDashHeader, SkelFilterPills, SkelTable } from '../../../components/Skeleton';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../context/AuthContext';
import CustomSelect from '../../../components/CustomSelect';
import ConfirmModal from '../../../components/ConfirmModal';
import PremiumDateInput from '../../../components/PremiumDateInput';
import BulkActionBar from '../../../components/BulkActionBar';
import {
  INVENTORY_UNITS,
  PRODUCTION_CATEGORIES,
  convertInventoryUnit,
  canConvertInventoryUnit,
} from '../../../lib/inventoryUnits';

const fmt   = v => `₦${Number(v || 0).toLocaleString('en-NG')}`;
const num   = v => Number(v) || 0;
const today = () => new Date().toISOString().split('T')[0];
const firstOfMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

const UNITS = INVENTORY_UNITS;
const EMPTY_ITEM = { name: '', unit: 'units', unit_cost: '', low_stock_threshold: '5' };
const EMPTY_MOV  = { item_id: '', type: 'IN', quantity: '', reference: '', note: '' };

const TYPE_BADGE = {
  IN:         { bg: 'rgba(34,197,94,0.15)',  color: '#16a34a', label: 'IN' },
  OUT:        { bg: 'rgba(239,68,68,0.15)',  color: '#dc2626', label: 'OUT' },
  ADJUSTMENT: { bg: 'rgba(99,102,241,0.15)', color: '#4f46e5', label: 'ADJ' },
};

const pill = (active) => ({
  padding: '8px 20px', borderRadius: 20, fontWeight: 700, fontSize: '0.85rem',
  cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", transition: 'all 0.15s',
  border: `1px solid ${active ? 'var(--red)' : 'var(--border-subtle)'}`,
  background: active ? 'var(--red)' : 'transparent',
  color: active ? '#fff' : 'var(--text)',
});

const INPUT_S = {
  width: '100%', padding: '11px 14px', borderRadius: 8,
  border: '1px solid var(--border-subtle)', background: 'var(--black)',
  color: 'var(--text)', fontSize: '0.9rem', fontFamily: "'DM Sans',sans-serif",
  outline: 'none', boxSizing: 'border-box',
};

const SELECT_S = {
  ...INPUT_S,
  padding: '11px 36px 11px 14px',
  WebkitAppearance: 'none', appearance: 'none', cursor: 'pointer',
  backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%235C5247' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")",
  backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center',
};

function stockColor(stock, threshold) {
  if (stock <= 0)          return '#ef4444';
  if (stock <= threshold)  return '#f59e0b';
  return '#22c55e';
}

function fmtDt(iso) {
  return new Date(iso).toLocaleString('en-NG', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

export default function Inventory() {
  const { user, userRole, userPermissions } = useAuth();
  const isAdmin = userRole === 'Admin';
  const canManage = isAdmin || userRole === 'Manager' || (userPermissions || []).includes('Inventory:manage');
  const canDelete = isAdmin || userRole === 'Manager' || (userPermissions || []).includes('Inventory:delete');
  const { showToast } = useToast();
  const [confirmAction, setConfirmAction] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);

  const [group, setGroup]   = useState('consumable');
  const [tab, setTab]       = useState('stock');
  const [items, setItems]   = useState([]);
  const [stockMap, setStockMap] = useState({});   // { [item_id]: computed stock }
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);

  // ── Item modal ───────────────────────────────────────────────────────────────
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [itemForm, setItemForm]   = useState(EMPTY_ITEM);
  const [savingItem, setSavingItem] = useState(false);
  const [deletingItem, setDeletingItem] = useState(null);

  // ── Record movement modal ────────────────────────────────────────────────────
  const [showMovModal, setShowMovModal] = useState(false);
  const [movForm, setMovForm]   = useState(EMPTY_MOV);
  const [savingMov, setSavingMov] = useState(false);

  // ── Item detail modal ────────────────────────────────────────────────────────
  const [detailItem, setDetailItem]   = useState(null);
  const [detailMovs, setDetailMovs]   = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // ── Movement filters (Movements tab) ────────────────────────────────────────
  const [movTypeFilter, setMovTypeFilter] = useState('all');
  const [movItemFilter, setMovItemFilter] = useState('all');
  const [movFrom, setMovFrom] = useState('');
  const [movTo,   setMovTo]   = useState('');
  const [movLoading, setMovLoading] = useState(false);
  const [movHasMore, setMovHasMore] = useState(false);
  const [movCursor, setMovCursor] = useState(null);
  const [movLoadingMore, setMovLoadingMore] = useState(false);

  // ── Recipes & Production Batches (Grill + Foods BOM) ─────────────────────────
  const [prodCatFilter, setProdCatFilter] = useState('foods');
  const [recipesLoading, setRecipesLoading] = useState(false);
  const [menuProducts, setMenuProducts] = useState([]);
  const [allIngredients, setAllIngredients] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [batches, setBatches] = useState([]);
  const [recipeForm, setRecipeForm] = useState({
    product_id: '',
    ingredient_item_id: '',
    qty_per_unit: '',
    recipe_unit: 'g',
    yield_units: '1',
    notes: '',
  });
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [batchForm, setBatchForm] = useState({
    batch_code: '',
    category: 'foods',
    batch_date: today(),
    notes: '',
  });
  const [savingBatch, setSavingBatch] = useState(false);

  // ── Report ───────────────────────────────────────────────────────────────────
  const [reportFrom, setReportFrom] = useState(firstOfMonth());
  const [reportTo,   setReportTo]   = useState(today());
  const [reportData, setReportData] = useState([]);
  const [reportLoading, setReportLoading] = useState(false);

  // ─── Core fetches ────────────────────────────────────────────────────────────
  const fetchItemsAndStock = async () => {
    const { data, error } = await supabase.rpc('get_inventory_items_with_stock', { p_category: group });
    if (error) {
      console.error('[Inventory] Error loading stock:', error);
      return;
    }
    const iList = data || [];
    const map = {};
    iList.forEach(i => {
      map[i.id] = Number(i.current_stock || 0);
    });

    setItems(iList);
    setStockMap(map);
  };

  const fetchMovements = async (cursor = null) => {
    const isLoadMore = Boolean(cursor);
    if (isLoadMore) setMovLoadingMore(true);
    else setMovLoading(true);

    const gIds = new Set(items.filter(i => i.category === group).map(i => i.id));
    const useKeysetRpc = movTypeFilter === 'all' && !movFrom && !movTo;

    if (useKeysetRpc) {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('get_inventory_movements_page', {
        p_item_id: movItemFilter !== 'all' ? movItemFilter : null,
        p_cursor_created_at: cursor?.created_at || null,
        p_cursor_id: cursor?.id || null,
        p_limit: 50,
      });

      if (!rpcErr && rpcData && Array.isArray(rpcData.rows)) {
        const mapped = rpcData.rows.map(r => ({
          ...r,
          inventory_items: { name: r.item_name, unit: r.item_unit },
        }));
        const filtered = mapped.filter(m => gIds.size === 0 || gIds.has(m.item_id));
        if (isLoadMore) setMovements(prev => [...prev, ...filtered]);
        else setMovements(filtered);

        setMovHasMore(Boolean(rpcData.has_more));
        if (rpcData.rows.length > 0) {
          const last = rpcData.rows[rpcData.rows.length - 1];
          setMovCursor({ created_at: last.created_at, id: last.id });
        } else if (!isLoadMore) {
          setMovCursor(null);
        }

        setMovLoading(false);
        setMovLoadingMore(false);
        return;
      }
    }

    let q = supabase
      .from('inventory_movements')
      .select('id, item_id, type, quantity, reference, note, created_at, inventory_items(name, unit)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (movTypeFilter !== 'all') q = q.eq('type', movTypeFilter);
    if (movItemFilter !== 'all' && (gIds.size === 0 || gIds.has(movItemFilter))) q = q.eq('item_id', movItemFilter);
    if (movFrom) q = q.gte('created_at', movFrom + 'T00:00:00');
    if (movTo)   q = q.lte('created_at', movTo   + 'T23:59:59');
    const { data } = await q;
    setMovements((data || []).filter(m => gIds.size === 0 || gIds.has(m.item_id)));
    setMovHasMore(false);
    setMovCursor(null);
    setMovLoading(false);
    setMovLoadingMore(false);
  };

  const fetchRecipesAndBatches = async () => {
    setRecipesLoading(true);
    try {
      const [prodsRes, ingRes, recRes, batchRes] = await Promise.all([
        supabase.from('products').select('id, name, category, category_id, price, is_active, is_mock').is('deleted_at', null).order('name'),
        supabase.from('inventory_items').select('id, name, unit, unit_cost, category').eq('is_active', true).order('name'),
        supabase.from('product_recipes').select('id, product_id, ingredient_item_id, qty_per_unit, recipe_unit, yield_units, notes').order('created_at', { ascending: false }),
        supabase.from('production_batches').select('id, batch_code, category, batch_date, status, notes, created_at').order('created_at', { ascending: false }).limit(30),
      ]);
      if (!prodsRes.error && prodsRes.data) setMenuProducts(prodsRes.data);
      if (!ingRes.error && ingRes.data) setAllIngredients(ingRes.data);
      if (!recRes.error && recRes.data) setRecipes(recRes.data);
      if (!batchRes.error && batchRes.data) setBatches(batchRes.data);
    } catch (err) {
      console.error('[Inventory] Failed loading recipes/batches:', err);
    }
    setRecipesLoading(false);
  };

  const saveRecipeRow = async () => {
    if (!recipeForm.product_id || !recipeForm.ingredient_item_id) {
      return showToast('Missing fields', 'Select both a menu product and an ingredient.', 'error');
    }
    const qty = Number(recipeForm.qty_per_unit);
    const yieldUnits = Number(recipeForm.yield_units) || 1;
    if (!(qty > 0)) return showToast('Invalid quantity', 'Enter a positive recipe quantity.', 'error');

    const ing = allIngredients.find(i => i.id === recipeForm.ingredient_item_id);
    if (ing && !canConvertInventoryUnit(recipeForm.recipe_unit, ing.unit)) {
      return showToast(
        'Incompatible unit',
        `Cannot convert ${recipeForm.recipe_unit} to stock unit ${ing.unit} for ${ing.name}.`,
        'error'
      );
    }

    setSavingRecipe(true);
    const { error } = await supabase
      .from('product_recipes')
      .upsert(
        {
          product_id: Number(recipeForm.product_id),
          ingredient_item_id: recipeForm.ingredient_item_id,
          qty_per_unit: qty,
          recipe_unit: recipeForm.recipe_unit,
          yield_units: yieldUnits,
          notes: recipeForm.notes.trim() || null,
        },
        { onConflict: 'product_id,ingredient_item_id' }
      );
    setSavingRecipe(false);
    if (error) return showToast('Error saving recipe: ' + error.message, '', 'error');
    showToast('Recipe ingredient saved', '', 'success');
    setRecipeForm(f => ({ ...f, qty_per_unit: '', notes: '' }));
    await fetchRecipesAndBatches();
  };

  const deleteRecipeRow = async (id) => {
    const { error } = await supabase.from('product_recipes').delete().eq('id', id);
    if (error) return showToast('Error deleting recipe row: ' + error.message, '', 'error');
    showToast('Recipe ingredient removed', '', 'success');
    await fetchRecipesAndBatches();
  };

  const createBatch = async () => {
    const code = (batchForm.batch_code.trim() || `${batchForm.category.toUpperCase()}-${today().replace(/-/g, '')}-${String(batches.length + 1).padStart(2, '0')}`);
    setSavingBatch(true);
    const { error } = await supabase.from('production_batches').insert({
      batch_code: code,
      category: batchForm.category || 'foods',
      batch_date: batchForm.batch_date || today(),
      status: 'open',
      notes: batchForm.notes.trim() || null,
      created_by: user?.id || null,
    });
    setSavingBatch(false);
    if (error) return showToast('Error creating batch: ' + error.message, '', 'error');
    showToast('Production batch created', code, 'success');
    setBatchForm(f => ({ ...f, batch_code: '', notes: '' }));
    await fetchRecipesAndBatches();
  };

  const updateBatchStatus = async (batchId, nextStatus) => {
    const updatePayload = {
      status: nextStatus,
      closed_at: nextStatus === 'closed' ? new Date().toISOString() : null,
    };
    const { error } = await supabase.from('production_batches').update(updatePayload).eq('id', batchId);
    if (error) return showToast('Error updating batch: ' + error.message, '', 'error');
    showToast(`Batch marked ${nextStatus.replace('_', ' ')}`, '', 'success');
    await fetchRecipesAndBatches();
  };

  const fetchItemDetail = async (item) => {
    setDetailItem(item);
    setDetailLoading(true);
    const { data } = await supabase
      .from('inventory_movements')
      .select('id, type, quantity, reference, note, created_at')
      .eq('item_id', item.id)
      .order('created_at', { ascending: false })
      .limit(50);
    setDetailMovs(data || []);
    setDetailLoading(false);
  };

  useEffect(() => {
    (async () => {
      setLoading(true);
      await fetchItemsAndStock();
      setLoading(false);
    })();
  }, [group]);

  useEffect(() => {
    if (tab === 'movements') fetchMovements(null);
    if (tab === 'recipes') fetchRecipesAndBatches();
  }, [tab, group]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setMovItemFilter('all');
    setSelectedIds([]);
    setReportData([]);
  }, [group]);

  // ─── Record movement ─────────────────────────────────────────────────────────
  const openMovModal = (preset = {}) => {
    setMovForm({ ...EMPTY_MOV, ...preset });
    setShowMovModal(true);
  };

  const recordMovement = async () => {
    const { item_id, type, quantity, reference, note } = movForm;
    if (!item_id) return showToast('Select an item', '', 'error');

    const qty = Number(quantity);
    if (quantity === '' || qty === 0) return showToast('Enter a valid quantity', '', 'error');
    if (type !== 'ADJUSTMENT' && qty <= 0) return showToast('Quantity must be positive for IN/OUT', '', 'error');

    if (type === 'OUT') {
      const current = stockMap[item_id] ?? 0;
      if (current - qty < 0) {
        const item = items.find(i => i.id === item_id);
        return showToast('Insufficient stock', `Only ${current} ${item?.unit || 'units'} available`, 'error');
      }
    }

    setSavingMov(true);
    const { error } = await supabase.from('inventory_movements').insert({
      item_id, type, quantity: qty,
      reference: reference.trim() || null,
      note: note.trim() || null,
      created_by: user?.id || null,
    });
    setSavingMov(false);

    if (error) return showToast('Error: ' + error.message, '', 'error');

    showToast('Movement recorded', '', 'success');
    setShowMovModal(false);
    setMovForm(EMPTY_MOV);
    await fetchItemsAndStock();
    if (detailItem?.id === item_id) await fetchItemDetail(detailItem);
    if (tab === 'movements') await fetchMovements(null);
  };

  // ─── Save item ───────────────────────────────────────────────────────────────
  const saveItem = async () => {
    if (!itemForm.name.trim()) return showToast('Item name is required', '', 'error');
    setSavingItem(true);
    const payload = {
      name: itemForm.name.trim(),
      unit: itemForm.unit,
      unit_cost: num(itemForm.unit_cost),
      low_stock_threshold: num(itemForm.low_stock_threshold) || 5,
      is_active: true,
      category: group,
    };
    const { error } = editingItemId
      ? await supabase.from('inventory_items').update(payload).eq('id', editingItemId)
      : await supabase.from('inventory_items').insert(payload);
    setSavingItem(false);
    if (error) return showToast('Error: ' + error.message, '', 'error');
    showToast(editingItemId ? 'Item updated' : 'Item added', '', 'success');
    setShowItemModal(false);
    setEditingItemId(null);
    setItemForm(EMPTY_ITEM);
    await fetchItemsAndStock();
  };

  const deleteItem = (id) => {
    setConfirmAction({
      title: 'Remove Item',
      message: 'Remove this item? Movement history will be preserved.',
      onConfirm: async () => {
        setConfirmAction(prev => ({ ...prev, isLoading: true }));
        await supabase.from('inventory_items').update({ is_active: false }).eq('id', id);
        await fetchItemsAndStock();
        showToast('Item removed', '', 'success');
        setConfirmAction(null);
      }
    });
  };

  const handleBulkDelete = () => {
    setConfirmAction({
      title: 'Remove Selected Items',
      message: `Remove ${selectedIds.length} items? Movement history will be preserved.`,
      onConfirm: async () => {
        setConfirmAction(prev => ({ ...prev, isLoading: true }));
        const { error } = await supabase.from('inventory_items').update({ is_active: false }).in('id', selectedIds);
        if (error) {
          showToast('Error: ' + error.message, '', 'error');
        } else {
          showToast('Items removed', '', 'success');
          setSelectedIds([]);
          await fetchItemsAndStock();
        }
        setConfirmAction(null);
      }
    });
  };

  // ─── Report ──────────────────────────────────────────────────────────────────
  const generateReport = async () => {
    setReportLoading(true);
    const fromTs = reportFrom + 'T00:00:00';
    const toTs   = reportTo   + 'T23:59:59';

    const { data, error } = await supabase.rpc('get_inventory_flow_report', {
      p_category: group,
      p_start: fromTs,
      p_end: toTs,
    });

    if (error) {
      console.error('[Inventory] Error generating report:', error);
      setReportLoading(false);
      return;
    }

    const report = (data || []).map(r => ({
      item: {
        id: r.item_id,
        name: r.name,
        unit: r.unit,
        low_stock_threshold: r.low_stock_threshold,
        unit_cost: r.unit_cost,
      },
      opening: Number(r.opening || 0),
      inflow: Number(r.inflow || 0),
      outflow: Number(r.outflow || 0),
      adjustment: Number(r.adjustment || 0),
      closing: Number(r.closing || 0),
    }));

    setReportData(report);
    setReportLoading(false);
  };

  // ─── KPIs (scoped to active group) ──────────────────────────────────────────
  const groupItems = items.filter(i => (i.category || 'consumable') === group);
  const lowStock   = groupItems.filter(i => { const s = stockMap[i.id] ?? 0; return s > 0 && s <= num(i.low_stock_threshold); });
  const outOfStock = groupItems.filter(i => (stockMap[i.id] ?? 0) <= 0);
  const totalValue = groupItems.reduce((s, i) => s + (stockMap[i.id] ?? 0) * num(i.unit_cost), 0);

  if (loading) return (
    <div>
      <SkelDashHeader hasButton />
      <SkelFilterPills count={4} />
      <SkelTable rows={8} cols={4} />
    </div>
  );

  return (
    <div>
      {/* ── Header ── */}
      <div className="dash-card-header" style={{ marginBottom: 20 }}>
        <div className="dash-card-title" style={{ fontFamily: "'Mona Sans','Mona-Sans','Helvetica Neue',sans-serif", fontSize: '1.4rem' }}>
          Inventory
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {canManage && tab === 'catalog' && (
            <button className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px', fontSize: '0.85rem' }}
              onClick={() => { setItemForm(EMPTY_ITEM); setEditingItemId(null); setShowItemModal(true); }}>
              <Plus size={16} /> Add Item
            </button>
          )}
          {canManage && (tab === 'stock' || tab === 'movements') && (
            <button className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px', fontSize: '0.85rem' }}
              onClick={() => openMovModal()}>
              <Plus size={16} /> Record Movement
            </button>
          )}
        </div>
      </div>

      {/* ── Group switcher ── */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 20, background: 'var(--black2)', borderRadius: 12, padding: 4, width: 'fit-content', border: '1px solid var(--border-subtle)' }}>
        {[
          { id: 'consumable', label: 'Consumable' },
          { id: 'production', label: 'Production' },
        ].map(g => (
          <button key={g.id} onClick={() => setGroup(g.id)} style={{
            padding: '8px 22px', borderRadius: 9, fontWeight: 700, fontSize: '0.88rem',
            cursor: 'pointer', border: 'none', fontFamily: "'DM Sans',sans-serif", transition: 'all 0.15s',
            background: group === g.id ? 'var(--red)' : 'transparent',
            color: group === g.id ? '#fff' : 'var(--text-muted)',
          }}>{g.label}</button>
        ))}
      </div>

      {/* ── Tabs ── */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
        {[
          { id: 'stock',     label: 'Stock',     icon: <Package size={14} /> },
          { id: 'movements', label: 'Movements', icon: <ClipboardList size={14} /> },
          { id: 'report',    label: 'Report',    icon: <BarChart2 size={14} /> },
          { id: 'catalog',   label: 'Catalog',   icon: <Archive size={14} /> },
          { id: 'recipes',   label: 'Recipes & Batches', icon: <ClipboardList size={14} /> },
        ].map(t => (
          <button key={t.id} style={{ ...pill(tab === t.id), display: 'flex', alignItems: 'center', gap: 6 }} onClick={() => setTab(t.id)}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: STOCK
         ══════════════════════════════════════════════════════════════════════ */}
      {tab === 'stock' && (
        <>
          {/* KPI strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
            {[
              { label: 'Items Tracked', value: groupItems.length,       icon: <Package size={18} />,     color: 'var(--text)' },
              { label: 'Low Stock',     value: lowStock.length,    icon: <TrendingDown size={18} />, color: lowStock.length   > 0 ? '#f59e0b' : 'var(--text)' },
              { label: 'Out of Stock',  value: outOfStock.length,  icon: <AlertTriangle size={18} />, color: outOfStock.length > 0 ? '#ef4444' : 'var(--text)' },
              { label: 'Stock Value',   value: fmt(totalValue),    icon: <BarChart2 size={18} />,    color: 'var(--text)' },
            ].map(k => (
              <div key={k.label} className="dash-card" style={{ padding: '14px 18px', display: 'flex', gap: 12, alignItems: 'center' }}>
                <div style={{ color: k.color, opacity: 0.7 }}>{k.icon}</div>
                <div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: k.color }}>{k.value}</div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 1 }}>{k.label}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Alert strip */}
          {(outOfStock.length > 0 || lowStock.length > 0) && (
            <div style={{ borderRadius: 10, padding: '12px 16px', marginBottom: 16, background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', fontSize: '0.83rem', lineHeight: 1.7 }}>
              {outOfStock.length > 0 && (
                <div style={{ color: '#ef4444', fontWeight: 700, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <AlertTriangle size={14} style={{ marginTop: 3, flexShrink: 0 }} />
                  <span><strong>Out of stock:</strong> {outOfStock.map(i => i.name).join(', ')}</span>
                </div>
              )}
              {lowStock.length > 0 && (
                <div style={{ color: '#f59e0b', fontWeight: 600, display: 'flex', gap: 6, alignItems: 'flex-start', marginTop: outOfStock.length > 0 ? 4 : 0 }}>
                  <TrendingDown size={14} style={{ marginTop: 3, flexShrink: 0 }} />
                  <span><strong>Low stock:</strong> {lowStock.map(i => i.name).join(', ')}</span>
                </div>
              )}
            </div>
          )}

          {groupItems.length === 0 ? (
            <div className="dash-card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
              <Archive size={36} style={{ marginBottom: 12, opacity: 0.4 }} />
              <div style={{ fontWeight: 700, marginBottom: 6 }}>No {group} items yet</div>
              <div style={{ fontSize: '0.85rem', marginBottom: 16 }}>
                {group === 'consumable'
                  ? 'Add consumables like Charcoal, Seasoning, or Groundnut Oil in the Catalog tab.'
                  : 'Add production items like Chicken, Beef, or Suya Mix in the Catalog tab.'}
              </div>
              <button className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 18px', fontSize: '0.85rem' }} onClick={() => setTab('catalog')}>
                <Plus size={15} /> Add Items
              </button>
            </div>
          ) : (
            <div className="dash-card">
              <div style={{ overflowX: 'auto' }}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th style={{ textAlign: 'center' }}>Unit</th>
                      <th style={{ textAlign: 'right' }}>Current Stock</th>
                      <th style={{ textAlign: 'right' }}>Min. Threshold</th>
                      <th style={{ textAlign: 'right' }}>Unit Cost</th>
                      <th style={{ textAlign: 'right' }}>Stock Value</th>
                      <th style={{ width: 120 }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupItems.map(item => {
                      const stock = stockMap[item.id] ?? 0;
                      const color = stockColor(stock, item.low_stock_threshold);
                      return (
                        <tr key={item.id} style={{ cursor: 'pointer' }} onClick={() => fetchItemDetail(item)}>
                          <td style={{ fontWeight: 600 }}>{item.name}</td>
                          <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>{item.unit}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color }}>
                            {stock <= 0
                              ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><AlertTriangle size={13} /> 0</span>
                              : stock.toLocaleString()
                            }
                          </td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)', fontSize: '0.83rem' }}>≤ {item.low_stock_threshold}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)', fontSize: '0.83rem' }}>{fmt(item.unit_cost)}</td>
                          <td style={{ textAlign: 'right', fontSize: '0.85rem' }}>{fmt(Math.max(0, stock) * num(item.unit_cost))}</td>
                          <td onClick={e => e.stopPropagation()}>
                            {canManage && (
                              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                                <button title="Add Stock" onClick={() => openMovModal({ item_id: item.id, type: 'IN' })}
                                  style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid rgba(34,197,94,0.4)', background: 'rgba(34,197,94,0.08)', color: '#16a34a', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 3 }}>
                                  <ArrowUp size={12} /> IN
                                </button>
                                <button title="Record Usage" onClick={() => openMovModal({ item_id: item.id, type: 'OUT' })}
                                  style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.08)', color: '#dc2626', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 3 }}>
                                  <ArrowDown size={12} /> OUT
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 10 }}>Click any row to view movement history.</p>
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: MOVEMENTS
         ══════════════════════════════════════════════════════════════════════ */}
      {tab === 'movements' && (
        <>
          {/* Filters */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {['all', 'IN', 'OUT', 'ADJUSTMENT'].map(t => (
                <button key={t} className={`dash-filter-btn${movTypeFilter === t ? ' active' : ''}`} onClick={() => setMovTypeFilter(t)}>
                  {t === 'all' ? 'All' : t === 'ADJUSTMENT' ? 'Adjust' : t}
                </button>
              ))}
            </div>
            <div style={{ width: 180 }}>
              <CustomSelect
                value={movItemFilter}
                onChange={e => setMovItemFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Items' },
                  ...groupItems.map(i => ({ value: i.id, label: i.name }))
                ]}
              />
            </div>
            <PremiumDateInput value={movFrom} onChange={e => setMovFrom(e.target.value)} style={{ width: '160px' }} />
            <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>→</span>
            <PremiumDateInput value={movTo} onChange={e => setMovTo(e.target.value)} style={{ width: '160px' }} />
            <button onClick={() => fetchMovements(null)}
              style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--black2)', color: 'var(--text)', fontWeight: 700, fontSize: '0.83rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
              {movLoading ? <Loader2 size={13} className="spin" /> : <Filter size={13} />} Apply
            </button>
          </div>

          <div className="dash-card">
            {movLoading ? (
              <div style={{ padding: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-muted)' }}>
                <Loader2 size={18} className="spin" /> Loading movements…
              </div>
            ) : movements.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
                <ClipboardList size={32} style={{ marginBottom: 12, opacity: 0.4 }} />
                <div style={{ fontWeight: 700 }}>No movements found</div>
                <div style={{ fontSize: '0.85rem', marginTop: 6 }}>Record your first movement using the button above.</div>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Date & Time</th>
                      <th>Item</th>
                      <th style={{ textAlign: 'center' }}>Type</th>
                      <th style={{ textAlign: 'right' }}>Quantity</th>
                      <th>Reference</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map(m => {
                      const badge = TYPE_BADGE[m.type] || TYPE_BADGE.IN;
                      return (
                        <tr key={m.id}>
                          <td style={{ fontSize: '0.82rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{fmtDt(m.created_at)}</td>
                          <td style={{ fontWeight: 600 }}>{m.inventory_items?.name || '—'}</td>
                          <td style={{ textAlign: 'center' }}>
                            <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: '0.75rem', fontWeight: 800, background: badge.bg, color: badge.color }}>
                              {badge.label}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            <span style={{ color: m.type === 'OUT' ? '#ef4444' : m.type === 'IN' ? '#16a34a' : '#4f46e5' }}>
                              {m.type === 'OUT' ? '−' : '+'}{Math.abs(num(m.quantity)).toLocaleString()}
                            </span>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: 4 }}>{m.inventory_items?.unit}</span>
                          </td>
                          <td style={{ fontSize: '0.83rem', color: 'var(--text-muted)' }}>{m.reference || '—'}</td>
                          <td style={{ fontSize: '0.83rem', color: 'var(--text-muted)' }}>{m.note || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {movHasMore && (
              <div style={{ padding: '14px 16px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'center' }}>
                <button
                  onClick={() => fetchMovements(movCursor)}
                  disabled={movLoadingMore}
                  style={{ padding: '9px 18px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--black2)', color: 'var(--text)', fontWeight: 700, fontSize: '0.83rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  {movLoadingMore ? <Loader2 size={14} className="spin" /> : null}
                  {movLoadingMore ? 'Loading more…' : 'Load More Movements'}
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: REPORT
         ══════════════════════════════════════════════════════════════════════ */}
      {tab === 'report' && (
        <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 20, flexWrap: 'wrap' }}>
            <label style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-muted)' }}>From</label>
            <PremiumDateInput value={reportFrom} onChange={e => setReportFrom(e.target.value)} style={{ width: '160px' }} />
            <label style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-muted)' }}>To</label>
            <PremiumDateInput value={reportTo} onChange={e => setReportTo(e.target.value)} style={{ width: '160px' }} />
            <button className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', fontSize: '0.85rem' }} onClick={generateReport}>
              {reportLoading ? <Loader2 size={15} className="spin" /> : <BarChart2 size={15} />} Generate
            </button>
          </div>

          {reportData.length === 0 ? (
            <div className="dash-card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
              <BarChart2 size={32} style={{ marginBottom: 12, opacity: 0.4 }} />
              <div style={{ fontWeight: 700 }}>No report generated yet</div>
              <div style={{ fontSize: '0.85rem', marginTop: 6 }}>Select a date range and click Generate.</div>
            </div>
          ) : (
            <div className="dash-card">
              <div style={{ overflowX: 'auto' }}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th style={{ textAlign: 'center' }}>Unit</th>
                      <th style={{ textAlign: 'right' }}>Opening</th>
                      <th style={{ textAlign: 'right', color: '#16a34a' }}>+ Inflow</th>
                      <th style={{ textAlign: 'right', color: '#ef4444' }}>− Outflow</th>
                      <th style={{ textAlign: 'right', color: '#4f46e5' }}>± Adjust</th>
                      <th style={{ textAlign: 'right' }}>Closing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportData.map(({ item, opening, inflow, outflow, adjustment, closing }) => (
                      <tr key={item.id}>
                        <td style={{ fontWeight: 600 }}>{item.name}</td>
                        <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>{item.unit}</td>
                        <td style={{ textAlign: 'right' }}>{opening.toLocaleString()}</td>
                        <td style={{ textAlign: 'right', color: '#16a34a', fontWeight: 700 }}>+{inflow.toLocaleString()}</td>
                        <td style={{ textAlign: 'right', color: '#ef4444', fontWeight: 700 }}>−{outflow.toLocaleString()}</td>
                        <td style={{ textAlign: 'right', color: '#4f46e5', fontWeight: 700 }}>
                          {adjustment >= 0 ? '+' : ''}{adjustment.toLocaleString()}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: stockColor(closing, item.low_stock_threshold) }}>
                          {closing.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid var(--border-subtle)' }}>
                      <td colSpan={2} style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--text-muted)', paddingTop: 10 }}>Totals</td>
                      {['opening', 'inflow', 'outflow', 'adjustment', 'closing'].map(k => (
                        <td key={k} style={{ textAlign: 'right', fontWeight: 800, paddingTop: 10 }}>
                          {reportData.reduce((s, r) => s + r[k], 0).toLocaleString()}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: CATALOG
         ══════════════════════════════════════════════════════════════════════ */}
      {tab === 'catalog' && (
        <div className="dash-card">
          {groupItems.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
              <Archive size={36} style={{ marginBottom: 12, opacity: 0.4 }} />
              <div style={{ fontWeight: 700, marginBottom: 6 }}>No {group} items in catalog</div>
              <div style={{ fontSize: '0.85rem', marginBottom: 16 }}>
                {group === 'consumable' ? 'Add consumables like Charcoal, Seasoning, Groundnut Oil…' : 'Add production items like Chicken, Beef, Suya Mix…'}
              </div>
              <button className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 18px', fontSize: '0.85rem' }}
                onClick={() => { setItemForm(EMPTY_ITEM); setEditingItemId(null); setShowItemModal(true); }}>
                <Plus size={15} /> Add First Item
              </button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="dash-table">
                <thead>
                  <tr>
                    {canDelete && (
                      <th style={{ width: 44, textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={groupItems.length > 0 && groupItems.every(p => selectedIds.includes(p.id))}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedIds(groupItems.map(p => p.id));
                            else setSelectedIds([]);
                          }}
                          style={{ cursor: 'pointer', accentColor: 'var(--red)' }}
                        />
                      </th>
                    )}
                    <th>Name</th>
                    <th>Unit</th>
                    <th style={{ textAlign: 'right' }}>Unit Cost</th>
                    <th style={{ textAlign: 'right' }}>Low Stock Alert</th>
                    {(canManage || canDelete) && <th style={{ width: 80 }}></th>}
                  </tr>
                </thead>
                <tbody>
                  {groupItems.map(item => {
                    const isSelected = selectedIds.includes(item.id);
                    const rowStyle = isSelected ? { background: 'rgba(192, 32, 31, 0.06)', borderLeft: '3px solid var(--red)' } : {};
                    return (
                    <tr key={item.id} style={rowStyle}>
                      {canDelete && (
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedIds([...selectedIds, item.id]);
                              else setSelectedIds(selectedIds.filter(id => id !== item.id));
                            }}
                            style={{ cursor: 'pointer', accentColor: 'var(--red)' }}
                          />
                        </td>
                      )}
                      <td style={{ fontWeight: 600 }}>{item.name}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{item.unit}</td>
                      <td style={{ textAlign: 'right' }}>{fmt(item.unit_cost)}</td>
                      <td style={{ textAlign: 'right', color: 'var(--text-muted)', fontSize: '0.85rem' }}>≤ {item.low_stock_threshold} {item.unit}</td>
                      {(canManage || canDelete) && (
                        <td>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            {canManage && (
                              <button onClick={() => { setItemForm({ name: item.name, unit: item.unit, unit_cost: item.unit_cost, low_stock_threshold: item.low_stock_threshold }); setEditingItemId(item.id); setShowItemModal(true); }}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}>
                                <Edit2 size={14} />
                              </button>
                            )}
                            {canDelete && (
                              <button onClick={() => deleteItem(item.id)} disabled={deletingItem === item.id}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', padding: 4 }}>
                                {deletingItem === item.id ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {canDelete && tab === 'catalog' && (
        <BulkActionBar 
          selectedCount={selectedIds.length} 
          onDeselectAll={() => setSelectedIds([])}
          actions={[{ type: 'delete', onClick: handleBulkDelete }]}
        />
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: RECIPES & PRODUCTION BATCHES (Grill + Foods BOM)
         ══════════════════════════════════════════════════════════════════════ */}
      {tab === 'recipes' && (() => {
        const filteredProducts = menuProducts.filter(p => {
          if (prodCatFilter === 'all') return true;
          const cat = String(p.category_id || p.category || '').toLowerCase();
          return cat === prodCatFilter;
        });
        const filteredProductMap = new Map(menuProducts.map(p => [p.id, p]));
        const ingMap = new Map(allIngredients.map(i => [i.id, i]));
        const visibleRecipes = recipes.filter(r => {
          if (prodCatFilter === 'all') return true;
          const p = filteredProductMap.get(r.product_id);
          return p && String(p.category_id || p.category || '').toLowerCase() === prodCatFilter;
        });
        const visibleBatches = batches.filter(b => prodCatFilter === 'all' || String(b.category || 'foods').toLowerCase() === prodCatFilter);
        const selectedIngredient = ingMap.get(recipeForm.ingredient_item_id);
        let liveConverted = null;
        let unitCompatError = '';
        if (selectedIngredient && recipeForm.qty_per_unit) {
          try {
            const perUnit = convertInventoryUnit(
              Number(recipeForm.qty_per_unit) / (Number(recipeForm.yield_units) || 1),
              recipeForm.recipe_unit,
              selectedIngredient.unit
            );
            liveConverted = `${perUnit.toLocaleString('en-NG', { maximumFractionDigits: 4 })} ${selectedIngredient.unit} per sold unit`;
          } catch (err) {
            unitCompatError = err.message;
          }
        }

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Menu & Production Category Filter (includes Foods / Rice Dishes) */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {PRODUCTION_CATEGORIES.map(c => (
                <button
                  key={c.id}
                  onClick={() => {
                    setProdCatFilter(c.id);
                    if (c.id !== 'all') setBatchForm(f => ({ ...f, category: c.id }));
                  }}
                  style={pill(prodCatFilter === c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {recipesLoading ? (
              <div className="dash-card" style={{ padding: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-muted)' }}>
                <Loader2 size={18} className="spin" /> Loading recipes &amp; production batches…
              </div>
            ) : (
              <>
                {/* BOM Recipe Builder */}
                {canManage && (
                  <div className="dash-card" style={{ padding: 18 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.95rem', marginBottom: 12 }}>
                      Add / Update Product Recipe BOM
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, marginBottom: 10 }}>
                      <CustomSelect
                        value={recipeForm.product_id}
                        onChange={e => setRecipeForm(f => ({ ...f, product_id: e.target.value }))}
                        options={[
                          { value: '', label: 'Select Menu Product…' },
                          ...(filteredProducts.length > 0 ? filteredProducts : menuProducts).map(p => ({
                            value: String(p.id),
                            label: `${p.name}${p.is_mock ? ' (Preview)' : ''}`,
                          })),
                        ]}
                      />
                      <CustomSelect
                        value={recipeForm.ingredient_item_id}
                        onChange={e => {
                          const ing = ingMap.get(e.target.value);
                          setRecipeForm(f => ({
                            ...f,
                            ingredient_item_id: e.target.value,
                            recipe_unit: ing?.unit || f.recipe_unit,
                          }));
                        }}
                        options={[
                          { value: '', label: 'Select Ingredient…' },
                          ...allIngredients.map(i => ({ value: i.id, label: `${i.name} (${i.unit})` })),
                        ]}
                      />
                      <input
                        type="number"
                        step="any"
                        placeholder="Qty per batch/unit"
                        value={recipeForm.qty_per_unit}
                        onChange={e => setRecipeForm(f => ({ ...f, qty_per_unit: e.target.value }))}
                        style={INPUT_S}
                      />
                      <CustomSelect
                        value={recipeForm.recipe_unit}
                        onChange={e => setRecipeForm(f => ({ ...f, recipe_unit: e.target.value }))}
                        options={UNITS.map(u => ({ value: u, label: u }))}
                      />
                      <input
                        type="number"
                        step="any"
                        min="1"
                        placeholder="Yield units (e.g. 1)"
                        value={recipeForm.yield_units}
                        onChange={e => setRecipeForm(f => ({ ...f, yield_units: e.target.value }))}
                        style={INPUT_S}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ fontSize: '0.8rem', color: unitCompatError ? '#ef4444' : '#16a34a', fontWeight: 700 }}>
                        {unitCompatError || (liveConverted ? `Deduction preview: ${liveConverted}` : 'Unit conversions supported: g ↔ kg, ml ↔ litres ↔ cl, pcs ↔ units.')}
                      </div>
                      <button
                        className="btn-primary"
                        onClick={saveRecipeRow}
                        disabled={savingRecipe || Boolean(unitCompatError)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', fontSize: '0.84rem' }}
                      >
                        {savingRecipe ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                        Save Recipe Line
                      </button>
                    </div>
                  </div>
                )}

                {/* Product Recipes Table */}
                <div className="dash-card">
                  <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 800, fontSize: '0.92rem' }}>
                    Product Recipes ({visibleRecipes.length})
                  </div>
                  {visibleRecipes.length === 0 ? (
                    <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                      No recipe lines configured for this category yet.
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="dash-table">
                        <thead>
                          <tr>
                            <th>Menu Product</th>
                            <th>Ingredient</th>
                            <th style={{ textAlign: 'right' }}>Recipe Qty</th>
                            <th style={{ textAlign: 'right' }}>Yield</th>
                            <th style={{ textAlign: 'right' }}>Converted Stock Use</th>
                            {canDelete && <th style={{ width: 60 }}></th>}
                          </tr>
                        </thead>
                        <tbody>
                          {visibleRecipes.map(r => {
                            const prod = filteredProductMap.get(r.product_id);
                            const ing = ingMap.get(r.ingredient_item_id);
                            let convertedLabel = '—';
                            if (ing) {
                              try {
                                const conv = convertInventoryUnit(Number(r.qty_per_unit) / (Number(r.yield_units) || 1), r.recipe_unit, ing.unit);
                                convertedLabel = `${conv.toLocaleString('en-NG', { maximumFractionDigits: 4 })} ${ing.unit}`;
                              } catch {
                                convertedLabel = 'Incompatible unit';
                              }
                            }
                            return (
                              <tr key={r.id}>
                                <td style={{ fontWeight: 700 }}>{prod?.name || `#${r.product_id}`}</td>
                                <td>{ing?.name || r.ingredient_item_id}</td>
                                <td style={{ textAlign: 'right' }}>{Number(r.qty_per_unit)} {r.recipe_unit}</td>
                                <td style={{ textAlign: 'right' }}>{Number(r.yield_units || 1)}</td>
                                <td style={{ textAlign: 'right', fontWeight: 700, color: '#16a34a' }}>{convertedLabel}</td>
                                {canDelete && (
                                  <td style={{ textAlign: 'right' }}>
                                    <button onClick={() => deleteRecipeRow(r.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444' }}>
                                      <Trash2 size={14} />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Production Batches Manager */}
                <div className="dash-card">
                  <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.92rem' }}>Production Batches ({visibleBatches.length})</span>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                          type="text"
                          placeholder="Batch code (auto if blank)"
                          value={batchForm.batch_code}
                          onChange={e => setBatchForm(f => ({ ...f, batch_code: e.target.value.toUpperCase() }))}
                          style={{ ...INPUT_S, width: 190, padding: '8px 12px', fontSize: '0.82rem' }}
                        />
                        <PremiumDateInput
                          value={batchForm.batch_date}
                          onChange={e => setBatchForm(f => ({ ...f, batch_date: e.target.value }))}
                          style={{ width: 150 }}
                        />
                        <button
                          className="btn-primary"
                          onClick={createBatch}
                          disabled={savingBatch}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: '0.82rem' }}
                        >
                          {savingBatch ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                          New Batch
                        </button>
                      </div>
                    )}
                  </div>
                  {visibleBatches.length === 0 ? (
                    <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                      No production batches recorded for this category yet.
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="dash-table">
                        <thead>
                          <tr>
                            <th>Batch Code</th>
                            <th>Category</th>
                            <th>Date</th>
                            <th>Status</th>
                            {canManage && <th style={{ textAlign: 'right' }}>Actions</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {visibleBatches.map(b => (
                            <tr key={b.id}>
                              <td style={{ fontWeight: 800 }}>{b.batch_code}</td>
                              <td style={{ textTransform: 'capitalize' }}>{b.category}</td>
                              <td>{b.batch_date}</td>
                              <td>
                                <span style={{
                                  display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: '0.74rem', fontWeight: 800,
                                  background: b.status === 'closed' ? 'rgba(34,197,94,0.14)' : b.status === 'in_progress' ? 'rgba(245,158,11,0.15)' : 'rgba(99,102,241,0.14)',
                                  color: b.status === 'closed' ? '#16a34a' : b.status === 'in_progress' ? '#d97706' : '#4f46e5',
                                }}>
                                  {b.status}
                                </span>
                              </td>
                              {canManage && (
                                <td style={{ textAlign: 'right' }}>
                                  <div style={{ display: 'inline-flex', gap: 6 }}>
                                    {b.status === 'open' && (
                                      <button onClick={() => updateBatchStatus(b.id, 'in_progress')} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'transparent', color: 'var(--text)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>
                                        Start
                                      </button>
                                    )}
                                    {b.status !== 'closed' && (
                                      <button onClick={() => updateBatchStatus(b.id, 'closed')} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(34,197,94,0.4)', background: 'rgba(34,197,94,0.1)', color: '#16a34a', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>
                                        Close Batch
                                      </button>
                                    )}
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL: Item Detail
         ══════════════════════════════════════════════════════════════════════ */}
      {detailItem && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--black)', borderRadius: 16, padding: 28, width: '100%', maxWidth: 600, border: '1px solid var(--border-subtle)', boxShadow: '0 20px 60px rgba(0,0,0,0.4)', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: '1.1rem' }}>{detailItem.name}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  Current stock:{' '}
                  <strong style={{ color: stockColor(stockMap[detailItem.id] ?? 0, detailItem.low_stock_threshold), fontSize: '1rem' }}>
                    {(stockMap[detailItem.id] ?? 0).toLocaleString()} {detailItem.unit}
                  </strong>
                </div>
              </div>
              <button onClick={() => setDetailItem(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
            </div>

            {/* Quick actions */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
              <button onClick={() => openMovModal({ item_id: detailItem.id, type: 'IN' })}
                style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid rgba(34,197,94,0.4)', background: 'rgba(34,197,94,0.08)', color: '#16a34a', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <ArrowUp size={15} /> Add Stock
              </button>
              <button onClick={() => openMovModal({ item_id: detailItem.id, type: 'OUT' })}
                style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.08)', color: '#dc2626', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <ArrowDown size={15} /> Record Usage
              </button>
              <button onClick={() => openMovModal({ item_id: detailItem.id, type: 'ADJUSTMENT' })}
                style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid rgba(99,102,241,0.4)', background: 'rgba(99,102,241,0.08)', color: '#4f46e5', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <RefreshCw size={15} /> Adjust
              </button>
            </div>

            <div style={{ fontWeight: 700, fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Movement History
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {detailLoading ? (
                <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <Loader2 size={16} className="spin" /> Loading…
                </div>
              ) : detailMovs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  No movements recorded yet.
                </div>
              ) : (
                <table className="dash-table" style={{ fontSize: '0.83rem' }}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th style={{ textAlign: 'center' }}>Type</th>
                      <th style={{ textAlign: 'right' }}>Qty</th>
                      <th>Reference</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailMovs.map(m => {
                      const badge = TYPE_BADGE[m.type];
                      return (
                        <tr key={m.id}>
                          <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{fmtDt(m.created_at)}</td>
                          <td style={{ textAlign: 'center' }}>
                            <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 20, fontSize: '0.72rem', fontWeight: 800, background: badge.bg, color: badge.color }}>
                              {badge.label}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: m.type === 'OUT' ? '#ef4444' : m.type === 'IN' ? '#16a34a' : '#4f46e5' }}>
                            {m.type === 'OUT' ? '−' : '+'}{Math.abs(num(m.quantity)).toLocaleString()}
                          </td>
                          <td style={{ color: 'var(--text-muted)' }}>{m.reference || '—'}</td>
                          <td style={{ color: 'var(--text-muted)' }}>{m.note || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL: Record Movement
         ══════════════════════════════════════════════════════════════════════ */}
      {showMovModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--black)', borderRadius: 16, padding: 28, width: '100%', maxWidth: 420, border: '1px solid var(--border-subtle)', boxShadow: '0 20px 60px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>Record Movement</span>
              <button onClick={() => setShowMovModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
            </div>

            {/* Item */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>Item *</label>
              <CustomSelect
                value={movForm.item_id}
                onChange={e => setMovForm(f => ({ ...f, item_id: e.target.value }))}
                options={[
                  { value: '', label: '— Select item —' },
                  ...groupItems.map(i => ({ value: i.id, label: `${i.name} (${(stockMap[i.id] ?? 0).toLocaleString()} ${i.unit})` }))
                ]}
              />
            </div>

            {/* Type */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>Movement Type *</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {['IN', 'OUT', 'ADJUSTMENT'].map(t => {
                  const badge  = TYPE_BADGE[t];
                  const active = movForm.type === t;
                  return (
                    <button key={t} onClick={() => setMovForm(f => ({ ...f, type: t }))}
                      style={{ flex: 1, padding: '9px 6px', borderRadius: 8, fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', transition: 'all 0.15s', fontFamily: "'DM Sans',sans-serif",
                        border: `1.5px solid ${active ? badge.color : 'var(--border-subtle)'}`,
                        background: active ? badge.bg : 'transparent',
                        color: active ? badge.color : 'var(--text-muted)' }}>
                      {t === 'ADJUSTMENT' ? 'ADJUST' : t}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quantity */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                Quantity *{movForm.type === 'ADJUSTMENT' && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> (negative to reduce)</span>}
              </label>
              <input type="number" step="0.01"
                value={movForm.quantity}
                onChange={e => setMovForm(f => ({ ...f, quantity: e.target.value }))}
                placeholder={movForm.type === 'ADJUSTMENT' ? 'e.g. −5 or +10' : 'e.g. 25'}
                style={INPUT_S} />
            </div>

            {/* Reference */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>Reference</label>
              <input type="text" value={movForm.reference}
                onChange={e => setMovForm(f => ({ ...f, reference: e.target.value }))}
                placeholder="e.g. Supplier receipt, batch number…"
                style={INPUT_S} />
            </div>

            {/* Note */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>Note</label>
              <textarea value={movForm.note}
                onChange={e => setMovForm(f => ({ ...f, note: e.target.value }))}
                placeholder="Optional note…" rows={2}
                style={{ ...INPUT_S, resize: 'vertical' }} />
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setShowMovModal(false)}
                style={{ flex: 1, padding: '11px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'transparent', color: 'var(--text)', fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>
                Cancel
              </button>
              <button onClick={recordMovement} disabled={savingMov}
                style={{ flex: 2, padding: '11px', borderRadius: 8, border: 'none', background: 'var(--red)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                {savingMov ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                Record Movement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL: Add / Edit Item
         ══════════════════════════════════════════════════════════════════════ */}
      {showItemModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--black)', borderRadius: 16, padding: 28, width: '100%', maxWidth: 420, border: '1px solid var(--border-subtle)', boxShadow: '0 20px 60px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>{editingItemId ? 'Edit Item' : 'Add Inventory Item'}</span>
              <button onClick={() => setShowItemModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
            </div>

            {[
              { label: 'Item Name *',              field: 'name',                type: 'text',   placeholder: 'e.g. Charcoal, Seasoning, Groundnut Oil…' },
              { label: 'Unit Cost (₦)',             field: 'unit_cost',          type: 'number', placeholder: '0.00' },
              { label: 'Low Stock Alert Threshold', field: 'low_stock_threshold', type: 'number', placeholder: '5' },
            ].map(({ label, field, type, placeholder }) => (
              <div key={field} style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>{label}</label>
                <input type={type} value={itemForm[field]} placeholder={placeholder}
                  onChange={e => setItemForm(f => ({ ...f, [field]: e.target.value }))}
                  style={INPUT_S} />
              </div>
            ))}

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>Unit of Measure</label>
              <CustomSelect
                value={itemForm.unit}
                onChange={e => setItemForm(f => ({ ...f, unit: e.target.value }))}
                options={UNITS.map(u => ({ value: u, label: u }))}
              />
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setShowItemModal(false)}
                style={{ flex: 1, padding: '11px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'transparent', color: 'var(--text)', fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>
                Cancel
              </button>
              <button onClick={saveItem} disabled={savingItem}
                style={{ flex: 2, padding: '11px', borderRadius: 8, border: 'none', background: 'var(--red)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                {savingItem ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                {editingItemId ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmModal 
        isOpen={!!confirmAction} 
        onClose={() => setConfirmAction(null)} 
        {...confirmAction} 
      />
    </div>
  );
}
