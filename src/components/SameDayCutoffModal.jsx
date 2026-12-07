import React from 'react';
import { X, Clock, AlertCircle, CheckCircle2, Calendar, Truck, Sparkles } from 'lucide-react';
import { getCutoffState } from '../lib/deliveryCutoff';
import { getPreorderState } from '../lib/preorderUtils';

const fmt = (n) => '₦' + Number(n || 0).toLocaleString();

export default function SameDayCutoffModal({ isOpen, product, onConfirm, onClose, mode }) {
  if (!isOpen || !product) return null;

  const cutoff = getCutoffState(product);
  const preorder = getPreorderState(product);
  const isPreorderMode = mode === 'preorder' || preorder.isPreorderEnabled;
  const isPast = cutoff.isPastCutoff;

  return (
    <div
      className="fixed inset-0 z-[360] bg-black/50 flex items-end justify-center"
      onClick={onClose}
    >
      {/* Bottom Sheet Card */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cutoff-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[440px] max-h-[90dvh] overflow-y-auto bg-white rounded-t-[24px] px-[20px] pt-[18px] pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] font-[family-name:var(--font-body)]"
      >
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          style={{
            position: 'absolute',
            top: 16,
            right: 16,
            background: '#f5f5f7',
            border: 'none',
            borderRadius: '50%',
            width: 32,
            height: 32,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            color: '#666',
            transition: 'background 0.15s',
          }}
        >
          <X size={18} />
        </button>

        {/* Icon & Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: isPreorderMode ? '#fffbeb' : isPast ? '#fef2f2' : '#fffbeb',
              border: `1.5px solid ${isPreorderMode ? '#fde68a' : isPast ? '#fecaca' : '#fde68a'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {isPreorderMode ? (
              <Calendar size={24} color="#b45309" />
            ) : (
              <Clock size={24} color={isPast ? '#dc2626' : '#d97706'} />
            )}
          </div>
          <div>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 800,
                color: isPreorderMode ? '#b45309' : isPast ? '#dc2626' : '#d97706',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                display: 'block',
              }}
            >
              {isPreorderMode ? 'Pre-Order Details' : 'Same-Day Delivery Notice'}
            </span>
            <h3
              id="cutoff-modal-title"
              style={{
                margin: 0,
                fontSize: '1.15rem',
                fontWeight: 900,
                color: '#111',
                lineHeight: 1.3,
              }}
            >
              {product.name}
            </h3>
            <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#c0201f', marginTop: 2 }}>
              {fmt(product.price)}
            </div>
          </div>
        </div>

        {isPreorderMode ? (
          <>
            {(product.description || product.desc || product.short_desc || product.shortDesc) && (
              <p style={{ fontSize: '0.86rem', color: '#4b5563', lineHeight: 1.55, margin: '0 0 14px' }}>
                {product.description || product.desc || product.short_desc || product.shortDesc}
              </p>
            )}

            {/* Pre-Order Release & Scheduling Card */}
            <div
              style={{
                background: '#fffbeb',
                border: '1.5px solid #fde68a',
                borderRadius: 14,
                padding: '14px 16px',
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <Calendar size={18} color="#b45309" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: '0.84rem', lineHeight: 1.45, color: '#78350f' }}>
                  <div style={{ fontWeight: 800, marginBottom: 2 }}>
                    Available from: {preorder.formattedReleaseDate || preorder.releaseDate || 'Available soon'}
                  </div>
                  <div>
                    {preorder.schedulingMode === 'schedule_at_checkout'
                      ? `Pick a delivery date at checkout (from ${preorder.formattedReleaseDate || 'release'}).`
                      : `Delivery starts ${preorder.formattedReleaseDate || 'soon'}.`}
                  </div>
                </div>
              </div>

              {preorder.customerMessage && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed #fcd34d', fontSize: '0.82rem', color: '#92400e', fontWeight: 600 }}>
                  {preorder.customerMessage}
                </div>
              )}

              {preorder.remainingCapacity !== null && (
                <div style={{ marginTop: 8, fontSize: '0.76rem', fontWeight: 800, color: '#b45309' }}>
                  {preorder.remainingCapacity} pack{preorder.remainingCapacity === 1 ? '' : 's'} left to reserve
                </div>
              )}
            </div>

            {/* Dispatch-Capacity Rule Notice if enabled on this product */}
            {Boolean(product.dispatch_surcharge_enabled) && (
              <div
                style={{
                  background: '#fafafb',
                  border: '1.5px solid #e5e7eb',
                  borderRadius: 12,
                  padding: '11px 14px',
                  marginBottom: 18,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                }}
              >
                <Truck size={17} color="#374151" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: '0.78rem', lineHeight: 1.45, color: '#4b5563' }}>
                  <strong>Large Order Delivery:</strong> Orders with more than {product.dispatch_threshold_qty || 5} {product.dispatch_threshold_unit || 'packs'} need a dedicated delivery rider, so the delivery fee is <strong>{product.dispatch_fee_multiplier || 2} times</strong> the standard rate.
                </div>
              </div>
            )}
          </>
        ) : (
          /* Cutoff timing details */
          <div
            style={{
              background: isPast ? '#fff5f5' : '#fafafb',
              border: `1.5px solid ${isPast ? '#fed7d7' : '#e5e7eb'}`,
              borderRadius: 14,
              padding: '14px 16px',
              marginBottom: 20,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              {isPast ? (
                <AlertCircle size={18} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <CheckCircle2 size={18} color="#166534" style={{ flexShrink: 0, marginTop: 2 }} />
              )}
              <div style={{ fontSize: '0.88rem', lineHeight: 1.5, color: '#374151' }}>
                {isPast ? (
                  <>
                    We have stopped taking same-day orders for this product after{' '}
                    <strong>{cutoff.cutoffLabel}</strong>. You can still reschedule / pre-order it for{' '}
                    <strong style={{ color: '#dc2626' }}>next-day delivery</strong>.
                  </>
                ) : (
                  <>
                    Orders for this product must be placed before <strong>{cutoff.cutoffLabel}</strong> for same-day dispatch.
                    Orders placed after {cutoff.cutoffLabel} will be delivered the next day.
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1,
              padding: '13px 16px',
              borderRadius: 12,
              background: '#f3f4f6',
              color: '#4b5563',
              border: 'none',
              fontWeight: 700,
              fontSize: '0.9rem',
              cursor: 'pointer',
              transition: 'background 0.15s',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPreorderMode && !preorder.isPreorderActive}
            style={{
              flex: '1.4',
              padding: '13px 16px',
              borderRadius: 12,
              background: isPreorderMode && !preorder.isPreorderActive ? '#9ca3af' : '#c0201f',
              color: '#fff',
              border: 'none',
              fontWeight: 800,
              fontSize: '0.92rem',
              cursor: isPreorderMode && !preorder.isPreorderActive ? 'not-allowed' : 'pointer',
              transition: 'background 0.15s',
              boxShadow: '0 4px 14px rgba(192,32,31,0.3)',
            }}
          >
            {isPreorderMode ? preorder.ctaLabel : isPast ? 'Pre-order for Next Day' : 'I Understand'}
          </button>
        </div>
      </div>
    </div>
  );
}
