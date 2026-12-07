import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  Eye,
  EyeOff,
  Heart,
  Search,
  Star,
  Trash2,
  User,
} from 'lucide-react';
import {
  DSAvatar,
  DSAvatarGroup,
  DSBadge,
  DSBreadcrumb,
  DSButton,
  DSCheckbox,
  DSDatePicker,
  DSDropdown,
  DSIconButton,
  DSPagination,
  DSRadio,
  DSSlider,
  DSSteps,
  DSTabs,
  DSTag,
  DSTextArea,
  DSTextField,
  DSToggle,
  DSTooltip,
  ToastNotification,
} from '../../components/ui';
import { useToast } from '../../context/ToastContext';

const SPACING_STEPS = [4, 8, 12, 16, 24, 32, 40, 48, 56, 64, 72, 80];

const TEAM_MEMBERS = [
  { name: 'Nolan Carder', initials: 'NC' },
  { name: 'Lydia Baptista', initials: 'LB' },
  { name: 'Gretchen Siphron', initials: 'GS' },
  { name: 'Tunde Adeyemi', initials: 'TA' },
  { name: 'Amaka Okafor', initials: 'AO' },
  { name: 'Seyi Bello', initials: 'SB' },
];

export default function DesignSystemShowcase() {
  const { showToast } = useToast();

  // Interactive demo state
  const [toggleOn, setToggleOn] = useState(true);
  const [toggleOff, setToggleOff] = useState(false);
  const [checkedA, setCheckedA] = useState(true);
  const [checkedB, setCheckedB] = useState(false);
  const [radioChoice, setRadioChoice] = useState('selected');
  const [singleSlider, setSingleSlider] = useState(45);
  const [rangeSlider, setRangeSlider] = useState([25, 75]);
  const [singleSelect, setSingleSelect] = useState('Mainland Zone');
  const [multiSelect, setMultiSelect] = useState(['Sabo Yaba', 'Surulere']);
  const [pickedDate, setPickedDate] = useState('2026-11-18');
  const [rangeStart, setRangeStart] = useState('2026-11-11');
  const [rangeEnd, setRangeEnd] = useState('2026-11-14');
  const [primaryTab, setPrimaryTab] = useState('selected');
  const [secondaryTab, setSecondaryTab] = useState('selected');
  const [page, setPage] = useState(2);
  const [showPass, setShowPass] = useState(false);
  const [tags, setTags] = useState(['Guinea Fowl', 'Extra Spicy', 'Same-Day']);

  return (
    <div style={{ background: '#faf8f5', minHeight: '100dvh', padding: '20px 16px 48px' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <Link to="/" aria-label="Back to Home" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#C31C1A', fontWeight: 600, fontSize: 14 }}>
          <ArrowLeft size={16} />
          <span>Back to App</span>
        </Link>
        <DSBadge variant="info">Red Token Spec</DSBadge>
      </header>

      <div style={{ marginBottom: 28 }}>
        <h1 className="typo-h5" style={{ color: '#141B34', marginBottom: 8 }}>
          Smokeyhut Red Design System
        </h1>
        <p className="typo-body-4" style={{ color: '#64748B' }}>
          Single source of truth adapted strictly to Smokeyhut Red (#C31C1A) with P22 Mackinac Pro headings and Inter UI controls.
        </p>
      </div>

      {/* 1. COLOR PALETTE */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Red Adaptation Palette</h2>
        <div className="ds-grid" style={{ gap: 10 }}>
          {[
            { name: 'Primary #C31C1A', hex: '#C31C1A', fg: '#fff' },
            { name: 'Hover #E25553', hex: '#E25553', fg: '#fff' },
            { name: 'Pressed #141B34', hex: '#141B34', fg: '#fff' },
            { name: 'Tint #FFE0DC', hex: '#FFE0DC', fg: '#141B34' },
            { name: 'Tint #FFF0EE', hex: '#FFF0EE', fg: '#C31C1A' },
          ].map((c) => (
            <div
              key={c.name}
              style={{
                background: c.hex,
                color: c.fg,
                padding: '12px 8px',
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 600,
                textAlign: 'center',
              }}
            >
              {c.name}
            </div>
          ))}
        </div>
      </section>

      {/* 2. TYPOGRAPHY & SPACING */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Typography &amp; Spacing (4px–80px)</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
          <span className="typo-h4" style={{ color: '#141B34' }}>Heading 4 — P22 Mackinac</span>
          <span className="typo-h6" style={{ color: '#141B34' }}>Heading 6 — 24 / 36 SemiBold</span>
          <span className="typo-body-3" style={{ color: '#64748B' }}>Body 3 — Inter Regular 16 / 26</span>
          <span className="typo-btn-1" style={{ color: '#C31C1A' }}>Button 1 — Inter Medium 16 / 26</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8 }}>
          {SPACING_STEPS.map((px) => (
            <div key={px} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{ width: Math.min(px, 44), height: Math.min(px, 44), background: '#FFE0DC', borderRadius: 4 }} />
              <span style={{ fontSize: 10, color: '#64748B' }}>{px}px</span>
            </div>
          ))}
        </div>
      </section>

      {/* 3. RADIUS & ELEVATION */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Border Radius &amp; Elevation</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <div style={{ padding: '14px 16px', background: '#FAF8F5', border: '1px solid #E2E8F0', borderRadius: 'var(--radius-btn)', fontSize: 12, fontWeight: 600 }}>12px Squircle Buttons</div>
          <div style={{ padding: '14px 16px', background: '#FAF8F5', border: '1px solid #E2E8F0', borderRadius: 'var(--radius-bg-1)', fontSize: 12, fontWeight: 600 }}>8px Background 1</div>
          <div style={{ padding: '14px 16px', background: '#FAF8F5', border: '1px solid #E2E8F0', borderRadius: 'var(--radius-bg-2)', fontSize: 12, fontWeight: 600 }}>16px Background 2</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          {[
            { label: '0dp', cls: 'ds-elev-0' },
            { label: '4dp', cls: 'ds-elev-4' },
            { label: '8dp', cls: 'ds-elev-8' },
            { label: '12dp', cls: 'ds-elev-12' },
          ].map((e) => (
            <div key={e.label} className={e.cls} style={{ background: '#fff', borderRadius: 8, padding: '18px 8px', textAlign: 'center', fontSize: 12, fontWeight: 600 }}>
              {e.label}
            </div>
          ))}
        </div>
      </section>

      {/* 4. BUTTONS */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Buttons &amp; Scale</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          <DSButton size="sm" variant="solid">Small 32</DSButton>
          <DSButton size="md" variant="solid">Medium 42</DSButton>
          <DSButton size="lg" variant="solid">Large 52</DSButton>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          <DSButton variant="solid" rightIcon={<ArrowRight size={16} />}>Continue</DSButton>
          <DSButton variant="outline" leftIcon={<Heart size={15} />}>Favourite</DSButton>
          <DSButton variant="text" rightIcon={<ArrowRight size={15} />}>See more</DSButton>
          <DSButton variant="solid" disabled>Disabled</DSButton>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <DSIconButton variant="solid" size="lg" icon={<Bell size={20} />} label="Solid Icon" />
          <DSIconButton variant="outline" size="lg" icon={<Bell size={20} />} label="Outline Icon" />
          <DSIconButton variant="standard" size="lg" icon={<User size={20} />} label="Standard Icon" />
          <DSIconButton variant="solid" size="md" disabled icon={<Trash2 size={16} />} label="Disabled Icon" />
        </div>
      </section>

      {/* 5. TEXT FIELDS & DROPDOWNS */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Text Fields, Status &amp; Dropdowns</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <DSTextField label="Email Address" placeholder="Enter Email" leftIcon={<User size={16} />} />
          <DSTextField
            label="Password"
            type={showPass ? 'text' : 'password'}
            defaultValue="Smokeyhut2026"
            rightIcon={showPass ? <EyeOff size={16} /> : <Eye size={16} />}
            onRightIconClick={() => setShowPass((v) => !v)}
          />
          <DSTextField
            label="Order Search"
            placeholder="Search menu item"
            actionIcon={<Search size={16} />}
            onAction={() => showToast('Search triggered', 'Filtering Smokeyhut catalog', 'info')}
          />
          <DSTextField label="Success State" defaultValue="Verified zone" status="success" helperText="Delivery zone confirmed" />
          <DSTextField label="Error State" defaultValue="Invalid" status="error" helperText="Enter a valid 11-digit phone number" />
          <DSTextField label="Warning State" defaultValue="Sabo Yaba" status="warning" helperText="Peak lunch hours may add 15 mins" />
          <DSTextArea label="Delivery Note" placeholder="Gate code or drop-off details" />
          <DSDropdown
            label="Single Dropdown"
            options={['Mainland Zone', 'Island Tier 1', 'Island Tier 2']}
            value={singleSelect}
            onChange={setSingleSelect}
          />
          <DSDropdown
            label="Multi-Select Areas"
            multiple
            options={['Sabo Yaba', 'Surulere', 'Ikeja', 'Victoria Island']}
            value={multiSelect}
            onChange={setMultiSelect}
          />
        </div>
      </section>

      {/* 6. SELECTIONS & DATE PICKER */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Selections &amp; Date Picker</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, marginBottom: 16 }}>
          <DSToggle label="On Switch" checked={toggleOn} onChange={setToggleOn} />
          <DSToggle label="Off Switch" checked={toggleOff} onChange={setToggleOff} />
          <DSToggle label="Disabled On" checked disabled />
          <DSToggle label="Disabled Off" checked={false} disabled />
          <DSCheckbox label="Checked" checked={checkedA} onChange={setCheckedA} />
          <DSCheckbox label="Unchecked" checked={checkedB} onChange={setCheckedB} />
          <DSRadio name="ds-r" value="selected" label="Selected" checked={radioChoice === 'selected'} onChange={setRadioChoice} />
          <DSRadio name="ds-r" value="alt" label="Option 2" checked={radioChoice === 'alt'} onChange={setRadioChoice} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
          <DSSlider label="Single Slider" value={singleSlider} onChange={setSingleSlider} />
          <DSSlider label="Price Range" range value={rangeSlider} onChange={setRangeSlider} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <DSDatePicker label="Single Date" value={pickedDate} onChange={setPickedDate} />
          <DSDatePicker
            label="Date Range"
            mode="range"
            value={rangeStart}
            rangeEnd={rangeEnd}
            onRangeChange={(s, e) => {
              setRangeStart(s);
              setRangeEnd(e);
            }}
          />
        </div>
      </section>

      {/* 7. NAVIGATIONS */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Navigations</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <DSTabs
            variant="primary"
            activeId={primaryTab}
            onChange={setPrimaryTab}
            items={[
              { id: 'default', label: 'Menu', icon: <Star size={14} /> },
              { id: 'selected', label: 'Combos', icon: <Star size={14} /> },
              { id: 'disabled', label: 'VIP', icon: <Star size={14} />, disabled: true },
            ]}
          />
          <DSTabs
            variant="secondary"
            activeId={secondaryTab}
            onChange={setSecondaryTab}
            items={[
              { id: 'default', label: 'Overview' },
              { id: 'selected', label: 'Orders' },
              { id: 'disabled', label: 'Archive', disabled: true },
            ]}
          />
          <DSPagination currentPage={page} totalPages={5} onPageChange={setPage} />
          <DSBreadcrumb
            items={[
              { label: 'Home', onClick: () => {} },
              { label: 'Menu', onClick: () => {} },
              { label: 'Guinea Fowl' },
            ]}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <DSBadge variant="success">Confirmed</DSBadge>
            <DSBadge variant="error">Sold Out</DSBadge>
            <DSBadge variant="warning">Pending</DSBadge>
            <DSBadge variant="info">Red Label</DSBadge>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {tags.map((t) => (
              <DSTag
                key={t}
                icon={<Check size={12} />}
                onClose={() => setTags((prev) => prev.filter((item) => item !== t))}
              >
                {t}
              </DSTag>
            ))}
          </div>
          <DSSteps
            activeStep={2}
            steps={[
              { label: 'Address' },
              { label: 'Menu' },
              { label: 'Pay' },
              { label: 'Enjoy' },
            ]}
          />
        </div>
      </section>

      {/* 8. AVATARS */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Avatars</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
          <DSAvatar size="sm" initials="SA" />
          <DSAvatar size="md" initials="SA" presence="online" />
          <DSAvatar size="lg" initials="SA" presence="offline" />
          <DSAvatar size="xl" initials="SH" />
        </div>
        <DSAvatarGroup users={TEAM_MEMBERS} max={3} />
      </section>

      {/* 9. NOTIFICATIONS */}
      <section className="ds-card" style={{ marginBottom: 20 }}>
        <h2 className="typo-h6" style={{ color: '#141B34', marginBottom: 12 }}>Notifications &amp; Tooltips</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
          <ToastNotification type="success" title="Payment processed" message="Order queued for grill dispatch" onClose={() => {}} />
          <ToastNotification type="warning" title="Connection Failed" message="High demand in Island Tier 1" onClose={() => {}} />
          <ToastNotification type="info" title="Free Pickup" message="Sabo Yaba store pickup is free" onClose={() => {}} />
          <ToastNotification type="error" title="Something went wrong" message="Please try again later" onClose={() => {}} />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
          <DSButton size="sm" variant="solid" onClick={() => showToast('Order updated', 'Fresh snackbar triggered', 'info')}>
            Trigger Live Toast
          </DSButton>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
          <DSTooltip position="left" title="New Feature" description="Order tracking updates automatically from dispatch." />
          <DSTooltip position="bottom" title="Free Pickup" description="Collect directly at Sabo Yaba kitchen." />
        </div>
      </section>
    </div>
  );
}
