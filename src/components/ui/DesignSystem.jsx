import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Info,
  X,
} from 'lucide-react';

/* ═══════════════════════════════════════════════════════════════════════════
   SMOKEYHUT RED DESIGN SYSTEM — REUSABLE UI PRIMITIVES
   Strict single source of truth adapted to Smokeyhut Red (#C31C1A)
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Reusable Button supporting Solid / Outline / Text variants & 32/42/52px scale.
 */
export function DSButton({
  variant = 'solid',
  size = 'md',
  fullWidth = false,
  leftIcon = null,
  rightIcon = null,
  state = '',
  disabled = false,
  loading = false,
  type = 'button',
  className = '',
  children,
  ...rest
}) {
  const classes = [
    'ds-btn',
    `ds-btn-${variant}`,
    `ds-btn-${size}`,
    fullWidth ? 'ds-btn-full' : '',
    state ? `is-${state}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} className={classes} disabled={disabled || loading} {...rest}>
      {leftIcon && <span aria-hidden="true" style={{ display: 'inline-flex' }}>{leftIcon}</span>}
      <span>{children}</span>
      {rightIcon && <span aria-hidden="true" style={{ display: 'inline-flex' }}>{rightIcon}</span>}
    </button>
  );
}

/**
 * Circular Icon Button supporting Solid / Outline / Standard variants (52px default).
 */
export function DSIconButton({
  variant = 'solid',
  size = 'lg',
  icon,
  label,
  state = '',
  disabled = false,
  type = 'button',
  className = '',
  ...rest
}) {
  const classes = [
    'ds-icon-btn',
    `ds-icon-btn-${variant}`,
    `ds-icon-btn-${size}`,
    state ? `is-${state}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={classes}
      aria-label={label}
      disabled={disabled}
      {...rest}
    >
      {icon}
    </button>
  );
}

/**
 * Reusable 48px Text Field with Red focus ring, semantic status states,
 * prefix text, left/right icons, and optional inline action button.
 */
export function DSTextField({
  id,
  name,
  label,
  required = false,
  optional = false,
  type = 'text',
  value,
  defaultValue,
  onChange,
  onBlur,
  placeholder = '',
  status = 'default',
  helperText = '',
  leftIcon = null,
  rightIcon = null,
  onRightIconClick,
  rightIconLabel = 'Toggle input action',
  actionLabel = '',
  actionIcon = null,
  onAction,
  prefixText = '',
  disabled = false,
  state = '',
  inputRef,
  className = '',
  ...inputProps
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const helperId = helperText ? `${fieldId}-helper` : undefined;

  const statusTrailingIcon =
    status === 'success' ? (
      <Check size={16} color="#22C55E" aria-hidden="true" />
    ) : status === 'error' ? (
      <AlertCircle size={16} color="#EF4444" aria-hidden="true" />
    ) : status === 'warning' ? (
      <AlertTriangle size={16} color="#EAB308" aria-hidden="true" />
    ) : null;

  const controlClasses = [
    'ds-input-control',
    state ? `is-${state}` : '',
    status !== 'default' ? `is-status is-status-${status}` : '',
    disabled ? 'is-disabled' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="ds-field">
      {label && (
        <label
          htmlFor={fieldId}
          className={`ds-field-label${state === 'focused' ? ' is-focused' : ''}${disabled ? ' is-disabled' : ''}`}
        >
          <span>{label}</span>
          {required && <span className="ds-field-req" aria-hidden="true">*</span>}
          {optional && <span className="onb-optional">(optional)</span>}
        </label>
      )}

      <div className={controlClasses}>
        {leftIcon && <span className="ds-input-slot-left" aria-hidden="true">{leftIcon}</span>}
        {prefixText && (
          <span
            className="ds-input-slot-left"
            style={{ color: '#141B34', fontWeight: 600, fontSize: 14, paddingRight: 8 }}
          >
            {prefixText}
          </span>
        )}
        <input
          ref={inputRef}
          id={fieldId}
          name={name}
          type={type}
          value={value}
          defaultValue={defaultValue}
          onChange={onChange}
          onBlur={onBlur}
          placeholder={placeholder}
          disabled={disabled}
          aria-required={required || undefined}
          aria-invalid={status === 'error' || undefined}
          aria-describedby={helperId}
          className="ds-input-el"
          {...inputProps}
        />

        {rightIcon && (
          onRightIconClick ? (
            <button
              type="button"
              className="ds-input-icon-btn"
              onClick={onRightIconClick}
              aria-label={rightIconLabel}
              disabled={disabled}
            >
              {rightIcon}
            </button>
          ) : (
            <span className="ds-input-slot-right" aria-hidden="true">{rightIcon}</span>
          )
        )}

        {!rightIcon && statusTrailingIcon && (
          <span className="ds-input-slot-right" aria-hidden="true">{statusTrailingIcon}</span>
        )}

        {(actionLabel || actionIcon) && (
          <button
            type="button"
            className="ds-input-action-btn"
            onClick={onAction}
            disabled={disabled}
            aria-label={actionLabel || 'Submit action'}
          >
            {actionIcon || actionLabel}
          </button>
        )}
      </div>

      {helperText && (
        <span
          id={helperId}
          role={status === 'error' ? 'alert' : undefined}
          className={`ds-field-helper${status !== 'default' ? ` is-${status}` : ''}`}
        >
          {helperText}
        </span>
      )}
    </div>
  );
}

/**
 * Reusable Multi-line Text Area matching Design System field states.
 */
export function DSTextArea({
  id,
  name,
  label,
  required = false,
  value,
  defaultValue,
  onChange,
  placeholder = '',
  rows = 4,
  status = 'default',
  helperText = '',
  disabled = false,
  state = '',
  ...rest
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const controlClasses = [
    'ds-input-control ds-textarea-control',
    state ? `is-${state}` : '',
    status !== 'default' ? `is-status is-status-${status}` : '',
    disabled ? 'is-disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="ds-field">
      {label && (
        <label
          htmlFor={fieldId}
          className={`ds-field-label${state === 'focused' ? ' is-focused' : ''}${disabled ? ' is-disabled' : ''}`}
        >
          <span>{label}</span>
          {required && <span className="ds-field-req" aria-hidden="true">*</span>}
        </label>
      )}
      <div className={controlClasses}>
        <textarea
          id={fieldId}
          name={name}
          rows={rows}
          value={value}
          defaultValue={defaultValue}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled}
          className="ds-input-el ds-textarea-el"
          {...rest}
        />
      </div>
      {helperText && (
        <span className={`ds-field-helper${status !== 'default' ? ` is-${status}` : ''}`}>
          {helperText}
        </span>
      )}
    </div>
  );
}

/**
 * Single & Multi-Select Dropdown Menu using 8dp Elevation & Red Highlight States.
 */
export function DSDropdown({
  id,
  label,
  placeholder = 'Select',
  options = [],
  value,
  onChange,
  multiple = false,
  disabled = false,
  required = false,
  triggerClassName = '',
  menuPlacement = 'bottom',
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const containerRef = useRef(null);
  const [open, setOpen] = useState(false);

  const normalizedOptions = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'string' ? { value: opt, label: opt } : opt
      ),
    [options]
  );

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const selectedValues = multiple
    ? Array.isArray(value) ? value : []
    : value ? [value] : [];

  const displayText = useMemo(() => {
    if (selectedValues.length === 0) return placeholder;
    if (multiple) {
      return normalizedOptions
        .filter((o) => selectedValues.includes(o.value))
        .map((o) => o.label)
        .join(', ');
    }
    const found = normalizedOptions.find((o) => o.value === selectedValues[0]);
    return found ? found.label : selectedValues[0];
  }, [multiple, normalizedOptions, placeholder, selectedValues]);

  const handleSelect = (optValue) => {
    if (multiple) {
      const exists = selectedValues.includes(optValue);
      const next = exists
        ? selectedValues.filter((v) => v !== optValue)
        : [...selectedValues, optValue];
      onChange?.(next);
    } else {
      onChange?.(optValue);
      setOpen(false);
    }
  };

  return (
    <div className="ds-field" ref={containerRef}>
      {label && (
        <label htmlFor={fieldId} className={`ds-field-label${disabled ? ' is-disabled' : ''}`}>
          <span>{label}</span>
          {required && <span className="ds-field-req" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="ds-dropdown">
        <button
          id={fieldId}
          type="button"
          className={`ds-dropdown-trigger${open ? ' is-open' : ''}${triggerClassName ? ` ${triggerClassName}` : ''}`}
          disabled={disabled}
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((prev) => !prev)}
        >
          <span style={{ color: selectedValues.length ? 'var(--ds-text)' : 'var(--ds-placeholder)' }}>
            {displayText}
          </span>
          <ChevronDown size={18} color="#78716c" aria-hidden="true" />
        </button>

        {open && (
          <div
            className="ds-dropdown-menu"
            style={menuPlacement === 'top' ? { top: 'auto', bottom: 'calc(100% + 6px)' } : undefined}
            role="listbox"
            aria-multiselectable={multiple || undefined}
          >
            {normalizedOptions.map((opt) => {
              const selected = selectedValues.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`ds-dropdown-item${selected ? ' is-selected' : ''}`}
                  onClick={() => handleSelect(opt.value)}
                >
                  {multiple && (
                    <span className={`ds-checkbox-box${selected ? ' is-checked' : ''}`}>
                      {selected && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
                    </span>
                  )}
                  <span style={{ flex: 1 }}>{opt.label}</span>
                  {!multiple && selected && <Check size={15} color="#C31C1A" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Red Toggle Switch (On / Off / Disabled On / Disabled Off).
 */
export function DSToggle({
  id,
  label,
  checked = false,
  onChange,
  disabled = false,
}) {
  const generatedId = useId();
  const controlId = id || generatedId;

  return (
    <div className={`ds-selection-row${disabled ? ' is-disabled' : ''}`}>
      <button
        id={controlId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className={`ds-toggle-btn${checked ? ' is-checked' : ''}`}
        onClick={() => !disabled && onChange?.(!checked)}
      >
        <span className="ds-toggle-thumb" />
      </button>
      {label && (
        <label htmlFor={controlId} style={{ cursor: disabled ? 'not-allowed' : 'pointer' }}>
          {label}
        </label>
      )}
    </div>
  );
}

/**
 * Accessible Red Checkbox (4px radius) with keyboard & screen reader support.
 */
export function DSCheckbox({
  id,
  name,
  label,
  checked = false,
  onChange,
  disabled = false,
  hover = false,
}) {
  const generatedId = useId();
  const controlId = id || generatedId;

  return (
    <label htmlFor={controlId} className={`ds-selection-row${disabled ? ' is-disabled' : ''}`}>
      <input
        id={controlId}
        name={name}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked, e)}
        className="sr-only"
      />
      <span
        className={`ds-checkbox-box${checked ? ' is-checked' : ''}${hover ? ' is-hover' : ''}`}
        aria-hidden="true"
      >
        {checked && <Check size={13} strokeWidth={2.6} />}
      </span>
      {label && <span>{label}</span>}
    </label>
  );
}

/**
 * Accessible Red Radio Button.
 */
export function DSRadio({
  id,
  name,
  value,
  label,
  checked = false,
  onChange,
  disabled = false,
  hover = false,
}) {
  const generatedId = useId();
  const controlId = id || generatedId;

  return (
    <label htmlFor={controlId} className={`ds-selection-row${disabled ? ' is-disabled' : ''}`}>
      <input
        id={controlId}
        name={name}
        type="radio"
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange?.(value)}
        className="sr-only"
      />
      <span
        className={`ds-radio-circle${checked ? ' is-checked' : ''}${hover ? ' is-hover' : ''}`}
        aria-hidden="true"
      >
        {checked && <span className="ds-radio-dot" />}
      </span>
      {label && <span>{label}</span>}
    </label>
  );
}

/**
 * Red Single or Double Range Slider.
 */
export function DSSlider({
  min = 0,
  max = 100,
  step = 1,
  value = 50,
  range = false,
  onChange,
  disabled = false,
  label = 'Slider',
}) {
  const span = Math.max(1, max - min);
  const startVal = range ? Math.min(value[0], value[1]) : min;
  const endVal = range ? Math.max(value[0], value[1]) : value;
  const leftPct = ((startVal - min) / span) * 100;
  const widthPct = ((endVal - startVal) / span) * 100;

  return (
    <div className="ds-slider-wrap">
      <div className="ds-slider-track">
        <div
          className="ds-slider-fill"
          style={{ left: `${range ? leftPct : 0}%`, width: `${range ? widthPct : ((endVal - min) / span) * 100}%` }}
        />
      </div>

      {range && (
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={startVal}
          disabled={disabled}
          aria-label={`${label} minimum`}
          className="ds-slider-input"
          onChange={(e) => {
            const nextMin = Math.min(Number(e.target.value), endVal - step);
            onChange?.([nextMin, endVal]);
          }}
        />
      )}

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={endVal}
        disabled={disabled}
        aria-label={range ? `${label} maximum` : label}
        className="ds-slider-input"
        onChange={(e) => {
          const val = Number(e.target.value);
          if (range) {
            const nextMax = Math.max(val, startVal + step);
            onChange?.([startVal, nextMax]);
          } else {
            onChange?.(val);
          }
        }}
      />
    </div>
  );
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/**
 * Interactive Date Picker with Red Today ring, Solid Red Selected day,
 * and Red Tint Range Period highlight.
 */
export function DSDatePicker({
  id,
  label,
  placeholder = 'Select date',
  value = '',
  onChange,
  mode = 'single',
  rangeEnd = '',
  onRangeChange,
  monthDayOnly = false,
  minDate = '',
  todayDate = '',
  formatDisplayValue = null,
  triggerClassName = '',
  disabled = false,
  defaultOpen = false,
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const wrapRef = useRef(null);

  const now = useMemo(() => new Date(), []);
  const [open, setOpen] = useState(defaultOpen);
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());

  useEffect(() => {
    if (!open || defaultOpen) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open, defaultOpen]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstJsDay = new Date(viewYear, viewMonth, 1).getDay();
  const leadingEmpty = (firstJsDay + 6) % 7;

  const formatIso = (y, m, d) =>
    `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const handleDayClick = (day) => {
    const iso = formatIso(viewYear, viewMonth, day);
    if (monthDayOnly) {
      onChange?.(`${MONTH_NAMES[viewMonth]} ${day}`);
      if (!defaultOpen) setOpen(false);
      return;
    }

    if (minDate && iso < minDate) {
      return;
    }

    if (mode === 'range' && onRangeChange) {
      if (!value || (value && rangeEnd)) {
        onRangeChange(iso, '');
      } else if (iso < value) {
        onRangeChange(iso, value);
      } else {
        onRangeChange(value, iso);
      }
    } else {
      onChange?.(iso);
      if (!defaultOpen) setOpen(false);
    }
  };

  const todayIso = todayDate || formatIso(now.getFullYear(), now.getMonth(), now.getDate());
  const displayValue = useMemo(() => {
    if (!value) return '';
    if (mode === 'range' && rangeEnd) return `${value} — ${rangeEnd}`;
    if (typeof formatDisplayValue === 'function') {
      const formatted = formatDisplayValue(value);
      if (formatted) return formatted;
    }
    return value;
  }, [formatDisplayValue, mode, rangeEnd, value]);

  return (
    <div className="ds-field" ref={wrapRef}>
      {label && (
        <label htmlFor={fieldId} className={`ds-field-label${disabled ? ' is-disabled' : ''}`}>
          {label}
        </label>
      )}
      <div className="ds-datepicker">
        <button
          id={fieldId}
          type="button"
          className={`ds-dropdown-trigger${open ? ' is-open' : ''}${triggerClassName ? ` ${triggerClassName}` : ''}`}
          disabled={disabled}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span style={{ color: displayValue ? 'var(--ds-text)' : 'var(--ds-placeholder)' }}>
            {displayValue || placeholder}
          </span>
          <CalendarIcon size={18} color="#C31C1A" aria-hidden="true" />
        </button>

        {open && (
          <div className="ds-datepicker-card" role="dialog" aria-label="Date picker">
            <div className="ds-datepicker-head">
              <button
                type="button"
                className="ds-page-btn"
                aria-label="Previous month"
                onClick={() => {
                  if (viewMonth === 0) {
                    setViewMonth(11);
                    setViewYear((y) => y - 1);
                  } else {
                    setViewMonth((m) => m - 1);
                  }
                }}
              >
                <ChevronLeft size={16} />
              </button>
              <span>{MONTH_NAMES[viewMonth]} {monthDayOnly ? '' : viewYear}</span>
              <button
                type="button"
                className="ds-page-btn"
                aria-label="Next month"
                onClick={() => {
                  if (viewMonth === 11) {
                    setViewMonth(0);
                    setViewYear((y) => y + 1);
                  } else {
                    setViewMonth((m) => m + 1);
                  }
                }}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="ds-datepicker-weekdays">
              {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
            </div>

            <div className="ds-datepicker-grid">
              {Array.from({ length: leadingEmpty }, (_, i) => (
                <span key={`empty-${i}`} />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = i + 1;
                const iso = formatIso(viewYear, viewMonth, day);
                const monthDayLabel = `${MONTH_NAMES[viewMonth]} ${day}`;
                const isToday = iso === todayIso;
                const isSelected = monthDayOnly
                  ? value === monthDayLabel
                  : value === iso || (mode === 'range' && rangeEnd === iso);
                const isInRange =
                  mode === 'range' &&
                  value &&
                  rangeEnd &&
                  iso > value &&
                  iso < rangeEnd;
                const isDisabledDay = Boolean(minDate && !monthDayOnly && iso < minDate);

                return (
                  <button
                    key={day}
                    type="button"
                    disabled={isDisabledDay}
                    className={[
                      'ds-datepicker-day',
                      isToday ? 'is-today' : '',
                      isSelected ? 'is-selected' : '',
                      isInRange ? 'is-in-range' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={isDisabledDay ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                    onClick={() => !isDisabledDay && handleDayClick(day)}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Primary & Secondary Tab Bar.
 */
export function DSTabs({
  items = [],
  activeId,
  onChange,
  variant = 'primary',
}) {
  return (
    <div className={`ds-tabs ds-tabs-${variant}`} role="tablist">
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            className={`ds-tab${active ? ' is-active' : ''}`}
            onClick={() => onChange?.(item.id)}
          >
            {item.icon && <span aria-hidden="true" style={{ display: 'inline-flex' }}>{item.icon}</span>}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Circular Red Pagination Controls.
 */
export function DSPagination({
  currentPage = 1,
  totalPages = 5,
  onPageChange,
}) {
  const pages = useMemo(
    () => Array.from({ length: totalPages }, (_, i) => i + 1),
    [totalPages]
  );

  return (
    <nav className="ds-pagination" aria-label="Pagination">
      <button
        type="button"
        className="ds-page-btn"
        aria-label="Previous page"
        disabled={currentPage <= 1}
        onClick={() => onPageChange?.(currentPage - 1)}
      >
        <ChevronLeft size={16} />
      </button>

      {pages.map((p) => (
        <button
          key={p}
          type="button"
          className={`ds-page-btn${p === currentPage ? ' is-active' : ''}`}
          aria-current={p === currentPage ? 'page' : undefined}
          onClick={() => onPageChange?.(p)}
        >
          {p}
        </button>
      ))}

      <button
        type="button"
        className="ds-page-btn"
        aria-label="Next page"
        disabled={currentPage >= totalPages}
        onClick={() => onPageChange?.(currentPage + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}

/**
 * BreadCrumb Trail with Red interactive links.
 */
export function DSBreadcrumb({ items = [] }) {
  return (
    <nav className="ds-breadcrumb" aria-label="Breadcrumb">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <span aria-hidden="true" style={{ color: '#94A3B8' }}>/</span>}
            {isLast ? (
              <span className="ds-breadcrumb-current" aria-current="page">
                {item.label}
              </span>
            ) : (
              <button
                type="button"
                className="ds-breadcrumb-link"
                onClick={item.onClick}
              >
                {item.label}
              </button>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

/**
 * Soft Semantic Status Pill Badge.
 */
export function DSBadge({ variant = 'info', children }) {
  return <span className={`ds-badge ds-badge-${variant}`}>{children}</span>;
}

/**
 * Solid Red 4px Tag with optional icon or dismiss button.
 */
export function DSTag({ icon = null, onClose, children }) {
  return (
    <span className="ds-tag">
      {icon && <span aria-hidden="true" style={{ display: 'inline-flex' }}>{icon}</span>}
      <span>{children}</span>
      {onClose && (
        <button type="button" className="ds-tag-close" onClick={onClose} aria-label="Remove tag">
          <X size={13} />
        </button>
      )}
    </span>
  );
}

/**
 * Multi-Step Horizontal Progress Indicator.
 */
export function DSSteps({ steps = [], activeStep = 1 }) {
  return (
    <div className="ds-steps">
      {steps.map((step, index) => {
        const stepNumber = index + 1;
        const computedStatus =
          step.status ||
          (stepNumber < activeStep
            ? 'completed'
            : stepNumber === activeStep
              ? 'active'
              : 'inactive');

        return (
          <div key={step.label} className={`ds-step is-${computedStatus}`}>
            <span className="ds-step-circle">
              {computedStatus === 'completed' ? (
                <Check size={16} strokeWidth={2.6} aria-hidden="true" />
              ) : (
                stepNumber
              )}
            </span>
            <span className="ds-step-label">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Avatar (24 / 40 / 54 / 64px) supporting Initials, Image, Online/Offline dots.
 */
export function DSAvatar({
  size = 'md',
  src = '',
  alt = '',
  initials = 'SH',
  presence,
}) {
  return (
    <span className={`ds-avatar ds-avatar-${size}`}>
      {src ? <img src={src} alt={alt} /> : <span>{initials}</span>}
      {presence && (
        <span
          className={`ds-avatar-status is-${presence}`}
          aria-label={presence === 'online' ? 'Online' : 'Offline'}
        />
      )}
    </span>
  );
}

/**
 * Overlapping Avatar Group with +N overflow trigger and 8dp Overflow Popover.
 */
export function DSAvatarGroup({
  users = [],
  max = 3,
  defaultExpanded = false,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const visible = users.slice(0, max);
  const overflow = users.slice(max);

  return (
    <div className="ds-avatar-group">
      {visible.map((u, i) => (
        <DSAvatar
          key={`${u.name}-${i}`}
          size="md"
          src={u.src}
          alt={u.name}
          initials={u.initials || u.name?.slice(0, 2).toUpperCase()}
        />
      ))}
      {overflow.length > 0 && (
        <button
          type="button"
          className="ds-avatar-more"
          aria-expanded={expanded}
          aria-label={`Show ${overflow.length} more members`}
          onClick={() => setExpanded((prev) => !prev)}
        >
          +{overflow.length}
        </button>
      )}
      {expanded && overflow.length > 0 && (
        <div className="ds-avatar-overflow-card" role="list">
          {overflow.map((u, idx) => (
            <div key={`${u.name}-${idx}`} className="ds-avatar-overflow-row" role="listitem">
              <DSAvatar
                size="sm"
                src={u.src}
                alt={u.name}
                initials={u.initials || u.name?.slice(0, 2).toUpperCase()}
              />
              <span>{u.name}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * High-contrast Dark Ink Tooltip (left / right / top / bottom pointer).
 */
export function DSTooltip({
  position = 'left',
  title,
  description = '',
}) {
  return (
    <div className={`ds-tooltip ds-tooltip-${position}`} role="tooltip">
      <Info size={16} color="#FFFFFF" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
      <div>
        <div className="ds-tooltip-title">{title}</div>
        {description && <div className="ds-tooltip-desc">{description}</div>}
      </div>
    </div>
  );
}
