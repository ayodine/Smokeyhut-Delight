import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../context/ToastContext';
import { MapPin, Plus, Trash2, Edit2, Check, X } from 'lucide-react';
import { SkelList } from '../../components/Skeleton';
import { fetchFlatAreas } from '../../lib/deliveryMatcher';
import ConfirmModal from '../../components/ConfirmModal';

import { useAuth } from '../../context/AuthContext';

export default function DeliveryZones() {
  const { userRole, userPermissions } = useAuth();
  const isAdmin = userRole === 'Admin';
  const canManage = isAdmin || userRole === 'Manager' || (userPermissions || []).includes('Zones:manage');
  const canDelete = isAdmin || userRole === 'Manager' || (userPermissions || []).includes('Zones:delete');
  const { showToast } = useToast();
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: '', price: '', aliases: '' });
  const [confirmAction, setConfirmAction] = useState(null);

  const refresh = async () => {
    setLoading(true);
    const flat = await fetchFlatAreas(supabase);
    setAreas(flat);
    setLoading(false);
  };

  useEffect(() => { refresh(); }, []);

  const findOrCreateZone = async (price) => {
    const priceNum = Number(price) || 0;
    const { data: existing } = await supabase
      .from('delivery_zones')
      .select('id')
      .eq('price', priceNum)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    if (existing) return existing.id;
    const priceLabel = priceNum === 0 ? 'Free Delivery' : `₦${Number(priceNum).toLocaleString()} Zone`;
    const slug = `zone-${priceNum}-${Date.now()}`;
    const { data, error } = await supabase
      .from('delivery_zones')
      .insert([{ name: priceLabel, slug, price: priceNum, is_active: true }])
      .select('id')
      .single();
    if (error) throw error;
    return data.id;
  };

  const saveLocation = async () => {
    const cleanName = form.name.trim();
    if (!cleanName) { showToast('Required', 'Location name is required', 'error'); return; }
    const duplicate = areas.find(
      a => String(a.name || '').trim().toLowerCase() === cleanName.toLowerCase() && String(a.id) !== String(editingId)
    );
    if (duplicate) {
      showToast('Duplicate Location', `"${duplicate.name}" already exists (₦${Number(duplicate.price || 0).toLocaleString()}).`, 'error');
      return;
    }
    const aliases = form.aliases.split(',').map(a => a.trim()).filter(Boolean);
    try {
      if (editingId === 'new') {
        const zoneId = await findOrCreateZone(form.price);
        const { error } = await supabase.from('delivery_areas').insert([{
          name: cleanName, aliases, zone_id: zoneId,
        }]);
        if (error) throw error;
      } else {
        const existing = areas.find(a => a.id === editingId);
        const payload = { name: cleanName, aliases };
        if (Number(form.price) !== existing?.price) {
          payload.zone_id = await findOrCreateZone(form.price);
        }
        const { error } = await supabase.from('delivery_areas').update(payload).eq('id', editingId);
        if (error) throw error;
      }
      showToast('Saved', 'Location saved', 'success');
      setEditingId(null);
      await refresh();
    } catch (err) {
      showToast('Error', err.message, 'error');
    }
  };

  const deleteLocation = (id) => {
    setConfirmAction({
      title: 'Delete Location',
      message: 'Are you sure you want to delete this delivery location?',
      onConfirm: async () => {
        setConfirmAction(prev => ({ ...prev, isLoading: true }));
        const { error } = await supabase.from('delivery_areas').delete().eq('id', id);
        if (error) { 
          showToast('Error', error.message, 'error'); 
          setConfirmAction(null);
          return; 
        }
        showToast('Deleted', 'Location removed', 'success');
        await refresh();
        setConfirmAction(null);
      }
    });
  };

  const fmt = (n) => '₦' + Number(n).toLocaleString();

  return (
    <div>
      <div className="dash-card-header" style={{ marginBottom: 24 }}>
        <div className="dash-card-title" style={{ fontFamily: "'Mona Sans', 'Mona-Sans', 'Helvetica Neue', sans-serif", fontSize: '1.4rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <MapPin size={24} color="var(--red)" /> Delivery Locations
        </div>
        {canManage && (
          <button
            className="btn-primary"
            style={{ padding: '8px 16px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}
            onClick={() => { setEditingId('new'); setForm({ name: '', price: '', aliases: '' }); }}
          >
            <Plus size={16} /> Add Location
          </button>
        )}
      </div>

      <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: 20 }}>
        Manage delivery locations and their fees. Customers type their area at checkout and are matched automatically.
      </p>

      {editingId !== null && (
        <div className="product-form-modal" onClick={() => setEditingId(null)}>
          <div className="product-form-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 450 }}>
            <h3 style={{ marginTop: 0, marginBottom: 24 }}>
              {editingId === 'new' ? 'New Location' : 'Edit Location'}
              <button onClick={() => setEditingId(null)} className="dash-drawer-close">
                <X size={16} />
              </button>
            </h3>
            <div className="form-row">
              <div className="form-group">
                <label>Location Name</label>
                <input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Abule Egba" autoFocus />
              </div>
              <div className="form-group">
                <label>Delivery Fee (₦)</label>
                <input type="number" value={form.price} onChange={e => setForm(p => ({ ...p, price: e.target.value }))} placeholder="3000" />
              </div>
            </div>
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label>Customer Notice / Aliases <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: '0.8rem' }}>(optional)</span></label>
              <textarea
                value={form.aliases}
                onChange={e => setForm(p => ({ ...p, aliases: e.target.value }))}
                placeholder="e.g. DELIVERY IS WITHIN 24HOURS / YOU ARE PICKING UP AT THE PARK"
                rows={3}
                style={{ resize: 'vertical', fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' }}
              />
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.4 }}>
                Each line or comma-separated entry is both a <strong>search alias</strong> and a <strong>customer notice</strong> shown at checkout when this area is selected.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
              <button className="btn-secondary" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '12px' }} onClick={() => setEditingId(null)}>
                Cancel
              </button>
              <button className="btn-primary" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '12px' }} onClick={saveLocation}>
                <Check size={16} /> Save
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <SkelList rows={8} height={48} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {areas.map(area => (
            <div key={area.id} className="dash-card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 20px' }}>
                  <MapPin size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{area.name}</div>
                    {area.aliases?.length > 0 && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic', marginTop: 2 }}>
                        {area.aliases.join(', ')}
                      </div>
                    )}
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--red)', flexShrink: 0 }}>
                    {fmt(area.price)}
                  </div>
                  {canManage && (
                    <button
                      onClick={() => { setEditingId(area.id); setForm({ name: area.name, price: String(area.price), aliases: (area.aliases || []).join(', ') }); }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 6 }}
                    >
                      <Edit2 size={15} />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => deleteLocation(area.id)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: 6 }}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
            </div>
          ))}

          {areas.length === 0 && (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
              No delivery locations yet. Click "Add Location" to create the first one.
            </div>
          )}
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
