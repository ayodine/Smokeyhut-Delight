import React, { useEffect, useRef } from 'react';
import { X, Clock, Truck, ShieldCheck, PhoneCall, MapPin, CheckCircle2 } from 'lucide-react';

export default function HowOrderingWorksSheet({ isOpen, onClose }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (isOpen) {
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [isOpen]);

  // Safari fallback for light-dismiss where closedby="any" is unsupported
  const handleBackdropClick = (e) => {
    const el = dialogRef.current;
    if (!el || ('closedBy' in HTMLDialogElement.prototype)) return;
    const rect = el.getBoundingClientRect();
    const clickedOutside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (clickedOutside) {
      el.close();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="how-ordering-works-title"
      className="smokey-sheet"
      onClose={onClose}
      onClick={handleBackdropClick}
    >
      <div className="smokey-sheet-inner">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--red, #c0201f)', textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block' }}>
              Ordering & Delivery Guide
            </span>
            <h2 id="how-ordering-works-title" style={{ margin: '2px 0 0', fontSize: '1.25rem', fontWeight: 900, color: '#111' }}>
              How Ordering Works
            </h2>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close ordering guide"
            style={{
              background: '#f5f5f7',
              border: 'none',
              borderRadius: '50%',
              width: 36,
              height: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#555',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
          <div className="guide-row">
            <Clock size={18} color="#c0201f" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#111' }}>Hours & Same-Day Dispatch</div>
              <div style={{ fontSize: '0.8rem', color: '#4b5563', lineHeight: 1.45 }}>
                Open Mon–Sat 8am–6pm (Sun 10am–5pm). Same-day dispatch begins at 11:00am (order before 10am for earliest dispatch).
              </div>
            </div>
          </div>

          <div className="guide-row">
            <PhoneCall size={18} color="#c0201f" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#111' }}>Reachable Phone & 10-Min Rider Wait</div>
              <div style={{ fontSize: '0.8rem', color: '#4b5563', lineHeight: 1.45 }}>
                Dispatch riders wait up to 10 minutes upon arrival. Please keep your contact number active.
              </div>
            </div>
          </div>

          <div className="guide-row">
            <Truck size={18} color="#c0201f" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#111' }}>Fresh Firewood Standard</div>
              <div style={{ fontSize: '0.8rem', color: '#4b5563', lineHeight: 1.45 }}>
                All dishes are prepared fresh daily to our signature firewood recipes. Double-check your delivery area before checkout.
              </div>
            </div>
          </div>

          <div className="guide-row">
            <ShieldCheck size={18} color="#c0201f" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#111' }}>Inspect Upon Delivery</div>
              <div style={{ fontSize: '0.8rem', color: '#4b5563', lineHeight: 1.45 }}>
                Check your sealed order on handoff. Report any issue within 4 hours with your order number.
              </div>
            </div>
          </div>

          <div className="guide-row">
            <MapPin size={18} color="#c0201f" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#111' }}>Extended Areas & Store Pickup</div>
              <div style={{ fontSize: '0.8rem', color: '#4b5563', lineHeight: 1.45 }}>
                Outlying locations (Ayobo, Ikorodu, Ibeju-Lekki, Ojo) may take up to 24 hrs. Pickup at 13 McNeil St, Sabo Yaba.
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          style={{
            width: '100%',
            padding: '14px 18px',
            borderRadius: 12,
            background: '#c0201f',
            color: '#fff',
            border: 'none',
            fontWeight: 800,
            fontSize: '0.95rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <CheckCircle2 size={18} /> Got it
        </button>
      </div>
    </dialog>
  );
}

