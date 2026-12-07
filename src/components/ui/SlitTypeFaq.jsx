/* eslint-disable react-refresh/only-export-components */
import React from 'react';
import './SlitTypeFaq.css';

/*
 * Slit Type FAQ: a frequently-asked-questions section set in one ink on one
 * paper. Display letters rise through a hard horizontal slit on scroll into view,
 * questions sit on ruled rows, and opening a row floods it left-to-right with ink.
 */

const PRESETS = {
  signal: {
    light: { paper: '#FAFAF8', ink: '#1C1917', accent: '#C31C1A', onInk: '#FFFFFF', onAccent: '#FFFFFF' },
    dark: { paper: '#140c0c', ink: '#f5f5f4', accent: '#ff4a3d', onInk: '#140c0c', onAccent: '#140c0c' },
  },
  cobalt: {
    light: { paper: '#f6f7ff', ink: '#111827', accent: '#1d3cf5', onInk: '#ffffff', onAccent: '#ffffff' },
    dark: { paper: '#0b1030', ink: '#f8fafc', accent: '#7b8cff', onInk: '#0b1030', onAccent: '#0b1030' },
  },
  moss: {
    light: { paper: '#f4f6ef', ink: '#142318', accent: '#1f4d2b', onInk: '#f4f6ef', onAccent: '#f4f6ef' },
    dark: { paper: '#0e1a12', ink: '#f4f6ef', accent: '#8fd19e', onInk: '#0e1a12', onAccent: '#0e1a12' },
  },
  carbon: {
    light: { paper: '#f3f3f1', ink: '#111111', accent: '#111111', onInk: '#f3f3f1', onAccent: '#f3f3f1' },
    dark: { paper: '#131313', ink: '#f1f1ee', accent: '#f1f1ee', onInk: '#131313', onAccent: '#131313' },
  },
};

export function slugify(s) {
  return (
    String(s || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'question'
  );
}

/** Ids for every item: its own id, or a slug of the question, made unique. */
export function itemIds(questions, ids) {
  const seen = {};
  return questions.map((q, i) => {
    const base = ids[i] || slugify(q);
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] > 1 ? `${base}-${seen[base]}` : base;
  });
}

/** Lower-case words of a query; every word must appear somewhere in the text. */
export function queryWords(query) {
  return String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function matches(text, query) {
  const words = queryWords(query);
  if (!words.length) return true;
  const t = String(text || '').toLowerCase();
  return words.every((w) => t.includes(w));
}

/** Splits text into plain and matched runs so matches can be marked. */
export function highlightRuns(text, query) {
  const words = queryWords(query);
  if (!words.length || !text) return [{ text, hit: false }];
  const t = text.toLowerCase();
  const marks = new Array(text.length).fill(false);
  for (const w of words) {
    let at = t.indexOf(w);
    while (at > -1) {
      for (let k = at; k < at + w.length; k++) marks[k] = true;
      at = t.indexOf(w, at + 1);
    }
  }
  const runs = [];
  for (let k = 0; k < text.length; k++) {
    const last = runs[runs.length - 1];
    if (last && last.hit === marks[k]) last.text += text[k];
    else runs.push({ text: text[k], hit: marks[k] });
  }
  return runs;
}

/** A short excerpt of `text` around the first matched word, or "" when nothing matches. */
export function snippet(text, query, radius = 44) {
  const words = queryWords(query);
  if (!words.length || !text) return '';
  const t = text.toLowerCase();
  let at = -1;
  for (const w of words) {
    const i = t.indexOf(w);
    if (i > -1 && (at < 0 || i < at)) at = i;
  }
  if (at < 0) return '';
  let from = Math.max(0, at - radius);
  let to = Math.min(text.length, at + radius * 2);
  if (from > 0) from = text.indexOf(' ', from) + 1 || from;
  if (to < text.length) to = text.lastIndexOf(' ', to) > at ? text.lastIndexOf(' ', to) : to;
  return (from > 0 ? '…' : '') + text.slice(from, to).trim() + (to < text.length ? '…' : '');
}

/** Which ids start open, from an index, an id, or a list of both. */
export function resolveOpen(spec, ids, single, prefix = '') {
  if (spec === undefined) return [];
  const list = Array.isArray(spec) ? spec : [spec];
  const out = [];
  for (const s of list) {
    const named =
      typeof s === 'string'
        ? ids.includes(s)
          ? s
          : ids.includes(prefix + s)
            ? prefix + s
            : undefined
        : undefined;
    const id = typeof s === 'number' ? ids[s] : named;
    if (id && !out.includes(id)) out.push(id);
  }
  return single ? out.slice(0, 1) : out;
}

/** Roving focus between question buttons. Returns -1 for keys it does not handle. */
export function nextFocus(key, i, n) {
  if (!n) return -1;
  if (key === 'ArrowDown') return (i + 1) % n;
  if (key === 'ArrowUp') return (i - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return -1;
}

function channel(v) {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance of a #rgb or #rrggbb colour; NaN for anything else. */
export function luminance(hex) {
  let h = String(hex || '').trim().replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (!/^[0-9a-f]{6}$/i.test(h)) return NaN;
  const r = channel(parseInt(h.slice(0, 2), 16));
  const g = channel(parseInt(h.slice(2, 4), 16));
  const b = channel(parseInt(h.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Text colour for the flood: the paper if it reads (4.5:1), else white or near-black. */
export function pickOnInk(ink, paper) {
  const onPaper = contrast(ink, paper);
  if (Number.isNaN(onPaper)) return paper;
  if (onPaper >= 4.5) return paper;
  return contrast(ink, '#ffffff') >= contrast(ink, '#111111') ? '#ffffff' : '#111111';
}

const useIsoLayoutEffect = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

/** Plain text of a React node, for search. */
function nodeText(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join(' ');
  if (React.isValidElement(node)) return nodeText(node.props?.children);
  return '';
}

function Marked({ text, query }) {
  const runs = highlightRuns(text, query);
  return (
    <>
      {runs.map((r, k) =>
        r.hit ? (
          <mark key={k} className="stf-mark">
            {r.text}
          </mark>
        ) : (
          <React.Fragment key={k}>{r.text}</React.Fragment>
        )
      )}
    </>
  );
}

function PlusIcon() {
  return (
    <span className="stf-cell" aria-hidden="true">
      <svg className="stf-plus" viewBox="0 0 32 32" fill="none">
        <path d="M16 1v30M1 16h30" stroke="currentColor" strokeWidth="2" />
      </svg>
    </span>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="M3 9h11M10 4.5 14.5 9 10 13.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function queryHint(items) {
  const stop = new Set([
    'what',
    'which',
    'where',
    'when',
    'does',
    'should',
    'could',
    'would',
    'every',
    'there',
    'their',
    'about',
    'before',
    'after',
    'your',
    'from',
    'with',
    'have',
    'this',
    'that',
    'many',
    'much',
    'long',
    'take',
    'make',
    'copy',
    'look',
    'slightly',
    'different',
  ]);
  for (const it of items.slice(1)) {
    for (const w of it.question.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/)) {
      if (w.length > 4 && !stop.has(w)) return w;
    }
  }
  return 'delivery';
}

function Headline({ text, id, slit }) {
  let n = 0;
  const lines = text.split('\n');
  return (
    <h2
      className="stf-title"
      id={id}
      aria-label={lines.join(' ')}
      data-slit={slit ? 'true' : 'false'}
    >
      {lines.map((line, li) => (
        <span className="stf-line" key={li} aria-hidden="true">
          {line.split(' ').map((word, wi, words) => (
            <React.Fragment key={wi}>
              <span className="stf-word">
                {Array.from(word).map((ch, ci) => (
                  <span className="stf-ch" key={ci} style={{ '--i': n++ }}>
                    {ch}
                  </span>
                ))}
              </span>
              {wi < words.length - 1 ? ' ' : null}
            </React.Fragment>
          ))}
        </span>
      ))}
    </h2>
  );
}

const isReducedMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function SlitTypeFaq({
  items = [],
  headline = 'Before you\norder',
  slit = 0.38,
  intro,
  preset = 'signal',
  palette,
  darkPalette,
  theme = 'light',
  type = 'single',
  defaultOpen = 0,
  open: openProp,
  idPrefix = '',
  search = true,
  searchLabel = 'Search the answers',
  categories,
  ticker,
  contact = null,
  copyLinks = true,
  syncHash = false,
  minHeight = 0,
  displayFont = 'var(--font-heading)',
  textFont = 'var(--font-body)',
  onOpenChange,
  ariaLabel,
  className,
  style,
}) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const rootRef = React.useRef(null);
  const btnRefs = React.useRef([]);
  const timers = React.useRef({});
  const single = type === 'single';

  const ids = React.useMemo(
    () =>
      itemIds(
        items.map((it) => it.question),
        items.map((it) => it.id)
      ).map((id) => idPrefix + id),
    [items, idPrefix]
  );

  const answers = React.useMemo(
    () => items.map((it) => it.answerText ?? nodeText(it.answer)),
    [items]
  );
  const texts = React.useMemo(
    () => items.map((it, i) => `${it.question} ${answers[i]}`),
    [items, answers]
  );

  const [openState, setOpenState] = React.useState(() =>
    resolveOpen(defaultOpen, ids, single, idPrefix)
  );
  const open = openProp ?? openState;

  const openRef = React.useRef(open);
  const controlledRef = React.useRef(openProp !== undefined);
  const onChangeRef = React.useRef(onOpenChange);

  useIsoLayoutEffect(() => {
    openRef.current = open;
    controlledRef.current = openProp !== undefined;
    onChangeRef.current = onOpenChange;
  });

  const [closing, setClosing] = React.useState([]);
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState(null);
  const [copied, setCopied] = React.useState(null);
  const [tickerPaused, setTickerPaused] = React.useState(false);
  const [introState, setIntroState] = React.useState(() =>
    typeof window === 'undefined' ||
    typeof IntersectionObserver === 'undefined' ||
    isReducedMotion()
      ? 'done'
      : 'pending'
  );

  const beginClose = React.useCallback((closeIds) => {
    if (!closeIds.length || isReducedMotion()) return;
    setClosing((cur) => [...cur.filter((c) => !closeIds.includes(c)), ...closeIds]);
    for (const id of closeIds) {
      window.clearTimeout(timers.current[id]);
      timers.current[id] = window.setTimeout(() => {
        setClosing((cur) => cur.filter((c) => c !== id));
      }, 300);
    }
  }, []);

  const commit = React.useCallback(
    (next) => {
      const prev = openRef.current;
      const added = next.filter((id) => !prev.includes(id));
      const removed = prev.filter((id) => !next.includes(id));

      if (added.length) {
        for (const id of added) window.clearTimeout(timers.current[id]);
        setClosing((cur) => cur.filter((c) => !added.includes(c)));
      }
      if (removed.length) {
        beginClose(removed);
      }

      if (!controlledRef.current) setOpenState(next);
      onChangeRef.current?.(next);
    },
    [beginClose]
  );

  // Headline rises through its slit once when the section first enters view.
  React.useEffect(() => {
    if (introState === 'done') return undefined;
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          requestAnimationFrame(() => setIntroState('done'));
          io.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    io.observe(el);
    const safety = window.setTimeout(() => setIntroState('done'), 2200);
    return () => {
      io.disconnect();
      window.clearTimeout(safety);
    };
  }, [introState]);

  // A #hash naming a question opens it and brings it into view.
  React.useEffect(() => {
    const fromHash = () => {
      const h = decodeURIComponent(location.hash.replace(/^#/, ''));
      if (!h || !ids.includes(h)) return;
      const cur = openRef.current;
      if (!cur.includes(h)) commit(single ? [h] : [...cur, h]);
      const i = ids.indexOf(h);
      window.setTimeout(
        () =>
          btnRefs.current[i]?.scrollIntoView({
            block: 'center',
            behavior: isReducedMotion() ? 'auto' : 'smooth',
          }),
        60
      );
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [ids, single, commit]);

  React.useEffect(() => {
    const t = timers.current;
    return () => Object.values(t).forEach((h) => window.clearTimeout(h));
  }, []);

  const toggle = (id) => {
    const isOpen = open.includes(id);
    commit(isOpen ? open.filter((o) => o !== id) : single ? [id] : [...open, id]);
    if (syncHash && typeof history !== 'undefined') {
      const ownHash = decodeURIComponent(location.hash.replace(/^#/, '')) === id;
      if (!isOpen || ownHash) {
        history.replaceState(
          history.state,
          '',
          location.pathname + location.search + (isOpen ? '' : `#${id}`)
        );
      }
    }
  };

  const copyLink = async (id) => {
    const url = `${location.origin}${location.pathname}${location.search}#${id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* ignore copy fallback failure */
      }
      ta.remove();
    }
    setCopied(id);
    window.clearTimeout(timers.current.__copy);
    timers.current.__copy = window.setTimeout(() => setCopied(null), 1800);
  };

  const counts = React.useMemo(() => {
    const out = {};
    items.forEach((it, i) => {
      if (it.category && matches(texts[i], query)) {
        out[it.category] = (out[it.category] || 0) + 1;
      }
    });
    return out;
  }, [items, texts, query]);

  const allCount = texts.filter((t) => matches(t, query)).length;

  const visible = items
    .map((it, i) => ({ it, i, id: ids[i] }))
    .filter(({ it, i }) => (!category || it.category === category) && matches(texts[i], query));

  const onKey = (e, pos) => {
    const to = nextFocus(e.key, pos, visible.length);
    if (to < 0) return;
    e.preventDefault();
    btnRefs.current[visible[to].i]?.focus();
  };

  const base = PRESETS[preset] ?? PRESETS.signal;
  const light = { ...base.light, ...palette };
  const dark = { ...base.dark, ...darkPalette };
  const lightAccent = light.accent ?? light.ink;
  const darkAccent = dark.accent ?? dark.ink;
  const onLight =
    palette?.onInk ??
    (palette?.ink || palette?.paper ? pickOnInk(light.ink, light.paper) : light.onInk);
  const onLightAccent =
    palette?.onAccent ??
    (palette?.accent || palette?.paper ? pickOnInk(lightAccent, light.paper) : (light.onAccent ?? onLight));
  const onDark =
    darkPalette?.onInk ??
    (darkPalette?.ink || darkPalette?.paper ? pickOnInk(dark.ink, dark.paper) : dark.onInk);
  const onDarkAccent =
    darkPalette?.onAccent ??
    (darkPalette?.accent || darkPalette?.paper ? pickOnInk(darkAccent, dark.paper) : (dark.onAccent ?? onDark));

  const cut = Math.min(0.5, Math.max(0, slit));
  const vars = {
    '--stf-cut': cut > 0 ? `calc(${(cut * 0.72).toFixed(3)}em + 0.05em)` : '0px',
    '--stf-paper-l': light.paper,
    '--stf-ink-l': light.ink,
    '--stf-accent-l': lightAccent,
    '--stf-on-l': onLight,
    '--stf-on-accent-l': onLightAccent,
    '--stf-paper-d': dark.paper,
    '--stf-ink-d': dark.ink,
    '--stf-accent-d': darkAccent,
    '--stf-on-d': onDark,
    '--stf-on-accent-d': onDarkAccent,
    '--stf-display-font': displayFont,
    '--stf-text-font': textFont,
    minHeight: typeof minHeight === 'number' ? `${minHeight}px` : minHeight,
    ...style,
  };

  const plainHeadline = headline.split('\n').join(' ');
  const filtering = query.trim() !== '' || category !== null;
  const isExternalContact = Boolean(contact?.href && /^https?:\/\//i.test(contact.href));

  return (
    <section
      ref={rootRef}
      className={`stf${className ? ` ${className}` : ''}`}
      data-theme={theme}
      data-intro={introState}
      aria-label={ariaLabel ?? (headline ? undefined : 'Frequently asked questions')}
      aria-labelledby={!ariaLabel && headline ? `${uid}-h` : undefined}
      style={vars}
    >
      <div className="stf-wrap">
        {headline ? <Headline text={headline} id={`${uid}-h`} slit={cut > 0} /> : null}

        {ticker && ticker.length ? (
          <div className="stf-ticker" data-paused={tickerPaused ? 'true' : 'false'}>
            <p className="stf-sr">{ticker.join('. ')}</p>
            <div className="stf-ticker-mask" aria-hidden="true">
              <div className="stf-ticker-track">
                {[0, 1].map((copy) => (
                  <div className="stf-ticker-run" key={copy}>
                    {[...ticker, ...ticker].map((t, k) => (
                      <span key={k}>{t}</span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="stf-ticker-toggle"
              aria-label={tickerPaused ? 'Play the moving line' : 'Pause the moving line'}
              aria-pressed={tickerPaused}
              onClick={() => setTickerPaused((v) => !v)}
            >
              {tickerPaused ? (
                <svg viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M3.5 2v10l8.5-5z" fill="currentColor" />
                </svg>
              ) : (
                <svg viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M3 2h3v10H3zM8 2h3v10H8z" fill="currentColor" />
                </svg>
              )}
            </button>
          </div>
        ) : null}

        {intro || search ? (
          <div className="stf-meta">
            {intro ? <p className="stf-intro">{intro}</p> : <span />}
            {search ? (
              <div className="stf-search" role="search">
                <label htmlFor={`${uid}-q`}>{searchLabel}</label>
                <div className="stf-field">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="8.5" cy="8.5" r="6" stroke="currentColor" strokeWidth="1.6" />
                    <path
                      d="m13 13 5 5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                  <input
                    id={`${uid}-q`}
                    type="search"
                    autoComplete="off"
                    spellCheck={false}
                    value={query}
                    placeholder={`Try “${queryHint(items)}”`}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && query) {
                        e.preventDefault();
                        setQuery('');
                      }
                      if (e.key === 'ArrowDown' && visible.length) {
                        e.preventDefault();
                        btnRefs.current[visible[0].i]?.focus();
                      }
                    }}
                  />
                  {query ? (
                    <button type="button" className="stf-clear" onClick={() => setQuery('')}>
                      Clear
                    </button>
                  ) : null}
                </div>
                <div className="stf-count" aria-live="polite">
                  {filtering ? `${visible.length} of ${items.length} questions` : ''}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {categories && categories.length ? (
          <ul className="stf-chips" aria-label="Filter by topic">
            <li>
              <button
                type="button"
                className="stf-chip"
                aria-pressed={category === null}
                onClick={() => setCategory(null)}
              >
                All <small>{allCount}</small>
              </button>
            </li>
            {categories.map((c) => (
              <li key={c}>
                <button
                  type="button"
                  className="stf-chip"
                  aria-pressed={category === c}
                  onClick={() => setCategory(category === c ? null : c)}
                >
                  {c} <small>{counts[c] || 0}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {visible.length ? (
          <ul className="stf-list" aria-label={plainHeadline ? undefined : 'Questions'}>
            {visible.map(({ it, i, id }, pos) => {
              const isOpen = open.includes(id);
              const state = isOpen ? 'open' : closing.includes(id) ? 'closing' : 'closed';
              const btnId = `${uid}-b-${i}`;
              const panelId = `${uid}-p-${i}`;
              const excerpt = query.trim() && !isOpen ? snippet(answers[i], query) : '';

              const row = (inv) => (
                <span
                  className={`stf-row${inv ? ' stf-row--inv' : ''}`}
                  aria-hidden={inv ? 'true' : undefined}
                >
                  <span className="stf-label">
                    <Marked text={it.question} query={query} />
                    {excerpt ? (
                      <span className="stf-snippet">
                        <Marked text={excerpt} query={query} />
                      </span>
                    ) : null}
                  </span>
                  <PlusIcon />
                </span>
              );

              return (
                <li key={id} id={id} className="stf-item" data-state={state}>
                  <span className="stf-fill" aria-hidden="true" />
                  <h3 className="stf-h">
                    <button
                      ref={(el) => {
                        btnRefs.current[i] = el;
                      }}
                      id={btnId}
                      type="button"
                      className="stf-btn"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggle(id)}
                      onKeyDown={(e) => onKey(e, pos)}
                    >
                      {row(false)}
                      {row(true)}
                    </button>
                  </h3>
                  <div className="stf-panel" id={panelId} role="region" aria-labelledby={btnId}>
                    <div className="stf-panel-in">
                      <div className="stf-answer">
                        <div className="stf-text">
                          {typeof it.answer === 'string' ? (
                            <p>
                              <Marked text={it.answer} query={query} />
                            </p>
                          ) : (
                            it.answer
                          )}
                        </div>
                        {copyLinks || it.category ? (
                          <div className="stf-tools">
                            {it.category ? <span className="stf-tag">{it.category}</span> : null}
                            {copyLinks ? (
                              <button
                                type="button"
                                className="stf-copy"
                                onClick={() => copyLink(id)}
                              >
                                {copied === id ? 'Link copied' : 'Copy link'}
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="stf-empty" role="status">
            <p>Nothing here matches &ldquo;{query.trim() || category}&rdquo;.</p>
            <button
              type="button"
              className="stf-copy stf-reset"
              onClick={() => {
                setQuery('');
                setCategory(null);
              }}
            >
              Show every question
            </button>
          </div>
        )}

        {contact ? (
          <div className="stf-contact">
            <p>{contact.prompt}</p>
            <a
              className="stf-cta"
              href={contact.href}
              target={isExternalContact ? '_blank' : undefined}
              rel={isExternalContact ? 'noopener noreferrer' : undefined}
            >
              <span>
                {contact.label} <Arrow />
              </span>
              <span aria-hidden="true">
                {contact.label} <Arrow />
              </span>
            </a>
          </div>
        ) : null}

        <span className="stf-sr" aria-live="polite">
          {copied ? 'Link copied' : ''}
        </span>
      </div>
    </section>
  );
}
