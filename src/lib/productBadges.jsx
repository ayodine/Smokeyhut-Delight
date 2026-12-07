import React from 'react';

const VALID_SHAPES = new Set(['pill', 'rounded', 'sharp', 'slant', 'ribbon', 'burst']);

const DEFAULT_CUSTOM_STYLE = {
  bgColor: '#c0201f',
  textColor: '#ffffff',
  shape: 'pill',
  svgSizePct: 36,
  x: 6,
  y: 6,
};

const DEFAULT_DISCOUNT_STYLE = {
  bgColor: '#feb012',
  textColor: '#1c1917',
  shape: 'ribbon',
  svgSizePct: 34,
  x: 94,
  y: 0,
};

function buildStarburstPoints(points = 12, outerR = 30.5, innerR = 24.5, cx = 32, cy = 32) {
  const coords = [];
  const totalVertices = points * 2;
  for (let i = 0; i < totalVertices; i += 1) {
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    coords.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return coords.join(' ');
}

const STARBURST_POLYGON = buildStarburstPoints();

function clampCoord(val, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(100, Math.max(0, num)) * 10) / 10;
}

function clampSizePct(val, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(68, Math.max(18, num)));
}

function normalizeHexColor(val, fallback) {
  const raw = String(val || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeSvgMarkup(raw) {
  const str = String(raw || '').trim();
  if (!str || str.length > 32768) return '';
  if (!/<svg[\s>]/i.test(str) || !/<\/svg>/i.test(str)) return '';

  let cleaned = str
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*["']\s*(?:javascript:|data:text\/html)[^"']*["']/gi, '')
    .trim();

  if (!/\sxmlns\s*=/i.test(cleaned)) {
    cleaned = cleaned.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return cleaned;
}

const NAMED_SVG_HEX = {
  white: '#ffffff',
  black: '#000000',
};

function parseColorTokenToHex(token) {
  const t = String(token || '').trim().toLowerCase();
  if (NAMED_SVG_HEX[t]) return NAMED_SVG_HEX[t];
  return normalizeHexColor(t, '');
}

export function applySvgColorMap(svgMarkup, colorMap = null) {
  const cleaned = sanitizeSvgMarkup(svgMarkup);
  if (!cleaned || !colorMap || typeof colorMap !== 'object') return cleaned;

  const normalizedMap = {};
  for (const [k, v] of Object.entries(colorMap)) {
    const targetHex = normalizeHexColor(v, '');
    if (!targetHex) continue;
    if (k === '__default__') {
      normalizedMap.__default__ = targetHex;
    } else {
      const srcHex = normalizeHexColor(k, '');
      if (srcHex && srcHex !== targetHex) {
        normalizedMap[srcHex] = targetHex;
      }
    }
  }

  if (Object.keys(normalizedMap).length === 0) return cleaned;

  let result = cleaned.replace(
    /((?:fill|stroke|stop-color)\s*(?:=\s*["']|:\s*))(#[0-9a-fA-F]{3,6}|white|black)\b/gi,
    (full, prefix, token) => {
      const srcHex = parseColorTokenToHex(token);
      const mapped = srcHex ? normalizedMap[srcHex] : '';
      return mapped ? `${prefix}${mapped}` : full;
    }
  );

  if (normalizedMap.__default__) {
    const defHex = normalizedMap.__default__;
    result = result.replace(
      /<(path|rect|circle|ellipse|polygon|polyline)\b([^>]*?)(\/?)>/gi,
      (_m, tag, attrs, selfClose) => {
        const a = String(attrs || '');
        if (/\bfill\s*=/i.test(a) || /\bfill\s*:/i.test(a)) {
          return `<${tag}${a}${selfClose}>`;
        }
        return `<${tag}${a} fill="${defHex}"${selfClose}>`;
      }
    );
  }

  return result;
}

export function svgMarkupToDataUri(svgMarkup, colorMap = null) {
  const colored = applySvgColorMap(svgMarkup, colorMap);
  if (!colored) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(colored)}`;
}

export function getDiscountPercent(product) {
  const compareAt = Number(
    product?.compare_price || product?.compare_at_price || product?.original_price || 0
  );
  const price = Number(product?.price || 0);
  if (compareAt > price && price > 0) {
    return Math.round(((compareAt - price) / compareAt) * 100);
  }
  const explicit = Number(product?.discount_percent || 0);
  return explicit > 0 ? Math.round(explicit) : 0;
}

function resolveRawBadgeConfig(product, activeItem = null) {
  const itemCfg = activeItem?.badge_config;
  const prodCfg = product?.badge_config;
  if (itemCfg && typeof itemCfg === 'object' && Object.keys(itemCfg).length > 0) {
    return itemCfg;
  }
  return prodCfg && typeof prodCfg === 'object' ? prodCfg : {};
}

/**
 * Strictly resolves only badges explicitly enabled & configured via Ops Dashboard Badge Studio.
 * Never renders hardcoded/legacy `products.badge` strings or auto-generated badges.
 */
export function resolveProductBadgeLayout(product, activeItem = null) {
  const rawConfig = resolveRawBadgeConfig(product, activeItem);
  if (!rawConfig || typeof rawConfig !== 'object') return [];

  const primary = activeItem || product;
  const discountPercent = getDiscountPercent(primary) || getDiscountPercent(product);
  const items = [];

  // 1. Custom Badge Layer (Standard shape/text OR imported SVG)
  const rawCustom = rawConfig.custom;
  if (rawCustom && typeof rawCustom === 'object' && rawCustom.enabled === true) {
    const mode = rawCustom.mode === 'svg' ? 'svg' : 'shape';
    if (mode === 'svg') {
      const svgDataUri = svgMarkupToDataUri(rawCustom.svgMarkup, rawCustom.svgColorMap);
      if (svgDataUri) {
        items.push({
          slot: 'custom',
          mode: 'svg',
          label: 'Badge',
          discountPercent: 0,
          svgDataUri,
          svgSizePct: clampSizePct(rawCustom.svgSizePct, DEFAULT_CUSTOM_STYLE.svgSizePct),
          x: clampCoord(rawCustom.x, DEFAULT_CUSTOM_STYLE.x),
          y: clampCoord(rawCustom.y, DEFAULT_CUSTOM_STYLE.y),
        });
      }
    } else {
      const label = String(rawCustom.text || '').trim();
      if (label) {
        items.push({
          slot: 'custom',
          mode: 'shape',
          label,
          discountPercent: 0,
          bgColor: normalizeHexColor(rawCustom.bgColor, DEFAULT_CUSTOM_STYLE.bgColor),
          textColor: normalizeHexColor(rawCustom.textColor, DEFAULT_CUSTOM_STYLE.textColor),
          shape: VALID_SHAPES.has(rawCustom.shape) ? rawCustom.shape : DEFAULT_CUSTOM_STYLE.shape,
          x: clampCoord(rawCustom.x, DEFAULT_CUSTOM_STYLE.x),
          y: clampCoord(rawCustom.y, DEFAULT_CUSTOM_STYLE.y),
        });
      }
    }
  }

  // 2. Discount % OFF Badge Layer (explicit opt-in toggle only)
  const rawDiscount = rawConfig.discount;
  if (rawDiscount && typeof rawDiscount === 'object' && rawDiscount.enabled === true) {
    const mode = rawDiscount.mode === 'svg' ? 'svg' : 'shape';
    if (mode === 'svg') {
      const svgDataUri = svgMarkupToDataUri(rawDiscount.svgMarkup, rawDiscount.svgColorMap);
      if (svgDataUri) {
        items.push({
          slot: 'discount',
          mode: 'svg',
          label: discountPercent > 0 ? `${discountPercent}% OFF` : 'Discount',
          discountPercent,
          svgDataUri,
          svgSizePct: clampSizePct(rawDiscount.svgSizePct, DEFAULT_DISCOUNT_STYLE.svgSizePct),
          x: clampCoord(rawDiscount.x, DEFAULT_DISCOUNT_STYLE.x),
          y: clampCoord(rawDiscount.y, DEFAULT_DISCOUNT_STYLE.y),
        });
      }
    } else if (discountPercent > 0) {
      items.push({
        slot: 'discount',
        mode: 'shape',
        label: `${discountPercent}% OFF`,
        discountPercent,
        bgColor: normalizeHexColor(rawDiscount.bgColor, DEFAULT_DISCOUNT_STYLE.bgColor),
        textColor: normalizeHexColor(rawDiscount.textColor, DEFAULT_DISCOUNT_STYLE.textColor),
        shape: VALID_SHAPES.has(rawDiscount.shape) ? rawDiscount.shape : DEFAULT_DISCOUNT_STYLE.shape,
        x: clampCoord(rawDiscount.x, DEFAULT_DISCOUNT_STYLE.x),
        y: clampCoord(rawDiscount.y, DEFAULT_DISCOUNT_STYLE.y),
      });
    }
  }

  return items;
}

function BadgeVisualNode({ badge, size = 'card' }) {
  const isHero = size === 'hero';

  if (badge.mode === 'svg') {
    return (
      <img
        src={badge.svgDataUri}
        alt={badge.label}
        draggable={false}
        className="w-full h-auto block drop-shadow-[0_2px_6px_rgba(0,0,0,0.2)]"
      />
    );
  }

  const { slot, label, discountPercent, bgColor, textColor, shape } = badge;

  if (shape === 'ribbon') {
    const dims = isHero ? 'w-[44px] h-[44px] pt-[6px]' : 'w-[40px] h-[40px] pt-[5px]';
    return (
      <div
        className={`relative flex flex-col items-center justify-start ${dims}`}
        aria-label={slot === 'discount' ? `${discountPercent}% off` : label}
      >
        <svg
          viewBox="0 0 58 58"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full block drop-shadow-[0_2px_6px_rgba(0,0,0,0.2)]"
        >
          <path
            d="M27.0626 57.5159L7.12854 44.7994C6.23993 44.2325 5.70205 43.2514 5.70205 42.1974V5.70204C5.70205 2.55289 3.14915 0 0 0H57.9014C54.6065 0 51.9355 2.67099 51.9355 5.96584V42.1892C51.9355 43.2477 51.3931 44.2323 50.4985 44.798L30.3718 57.5226C29.3607 58.1619 28.0712 58.1592 27.0626 57.5159Z"
            fill={bgColor}
          />
        </svg>
        <span
          className="relative z-[2] flex flex-col items-center text-center font-[family-name:var(--font-heading)] leading-[0.94] tracking-[-0.02em] px-1"
          style={{ color: textColor }}
        >
          {slot === 'discount' ? (
            <>
              <strong className={isHero ? 'text-[13px] font-bold' : 'text-[12px] font-extrabold'}>
                {discountPercent}%
              </strong>
              <span className={isHero ? 'text-[10px] font-bold' : 'text-[9px] font-bold'}>OFF</span>
            </>
          ) : (
            <span className={isHero ? 'text-[9px] font-bold line-clamp-2 mt-0.5' : 'text-[8px] font-bold line-clamp-2 mt-0.5'}>
              {label}
            </span>
          )}
        </span>
      </div>
    );
  }

  if (shape === 'burst') {
    const dims = isHero ? 'w-[50px] h-[50px]' : 'w-[42px] h-[42px]';
    return (
      <div
        className={`relative flex items-center justify-center ${dims}`}
        aria-label={slot === 'discount' ? `${discountPercent}% off` : label}
      >
        <svg
          viewBox="0 0 64 64"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full block drop-shadow-[0_2px_6px_rgba(0,0,0,0.22)]"
        >
          <polygon points={STARBURST_POLYGON} fill={bgColor} />
        </svg>
        <span
          className="relative z-[2] flex flex-col items-center justify-center text-center font-[family-name:var(--font-heading)] leading-[0.94] tracking-[-0.02em] px-1.5"
          style={{ color: textColor }}
        >
          {slot === 'discount' ? (
            <>
              <strong className={isHero ? 'text-[12px] font-bold' : 'text-[10.5px] font-extrabold'}>
                {discountPercent}%
              </strong>
              <span className={isHero ? 'text-[9px] font-bold' : 'text-[8px] font-bold'}>OFF</span>
            </>
          ) : (
            <span className={isHero ? 'text-[8.5px] font-bold line-clamp-2' : 'text-[7.5px] font-bold line-clamp-2'}>
              {label}
            </span>
          )}
        </span>
      </div>
    );
  }

  const radiusClass =
    shape === 'pill'
      ? 'rounded-full'
      : shape === 'rounded'
        ? isHero
          ? 'rounded-[7px]'
          : 'rounded-[5px]'
        : shape === 'sharp'
          ? 'rounded-[2px]'
          : 'rounded-[4px]';

  const textLayoutClass = isHero
    ? 'px-2.5 py-1 text-[11px] max-w-[190px]'
    : 'px-[7px] py-[3px] text-[9.5px] max-w-[106px]';

  return (
    <span
      className="relative inline-flex items-center justify-center"
      aria-label={slot === 'discount' ? `${discountPercent}% off` : label}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-0 shadow-[0_2px_6px_rgba(0,0,0,0.22)] ${radiusClass}`}
        style={{
          backgroundColor: bgColor,
          transform: shape === 'slant' ? 'skewX(-11deg)' : undefined,
        }}
      />
      <span
        className={`relative z-[1] inline-flex items-center font-bold leading-none tracking-[-0.01em] truncate whitespace-nowrap ${textLayoutClass}`}
        style={{ color: textColor }}
      >
        <span className="truncate">{label}</span>
      </span>
    </span>
  );
}

export function ProductImageBadges({ product, activeItem = null, size = 'card' }) {
  const badges = resolveProductBadgeLayout(product, activeItem);
  if (badges.length === 0) return null;

  const isHero = size === 'hero';

  return (
    <>
      {badges.map((badge) => {
        // Keep top-right hero badges clear of the 32x32 close button in ProductDetailSheet
        const nearHeroCloseBtn = isHero && badge.x > 74 && badge.y < 28;
        const leftValue = nearHeroCloseBtn ? `calc(${badge.x}% - 44px)` : `${badge.x}%`;
        const svgWidthStyle =
          badge.mode === 'svg'
            ? isHero
              ? `${Math.round((badge.svgSizePct / 100) * 185)}px`
              : `${badge.svgSizePct}%`
            : undefined;

        return (
          <div
            key={badge.slot}
            style={{
              left: leftValue,
              top: `${badge.y}%`,
              transform: `translate(${-badge.x}%, ${-badge.y}%)`,
              width: svgWidthStyle,
            }}
            className={`absolute ${isHero ? 'z-[5]' : 'z-[4]'} pointer-events-none`}
          >
            <BadgeVisualNode badge={badge} size={size} />
          </div>
        );
      })}
    </>
  );
}
