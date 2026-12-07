import React, { useEffect, useState } from 'react';

export const SPLASH_DURATION_MS = 1400;
const SPLASH_FADE_MS = 220;

/**
 * Glossy Red Flappy Bird Pipe (zero green — pure SmokeyHut crimson/ruby cel-shading).
 * `lipAt="bottom"` renders a top pipe hanging down; `lipAt="top"` renders a bottom pipe rising up.
 */
function RedFlappyPipe({
  x = 0,
  y = 0,
  height = 180,
  lipAt = 'top',
  rotate = 0,
  scale = 1,
}) {
  const shaftW = 52;
  const shaftX = 4;
  const collarW = 60;
  const collarH = 24;
  const isTopMouth = lipAt === 'top';
  const shaftY = isTopMouth ? collarH : 0;
  const shaftH = Math.max(16, height - collarH);
  const collarY = isTopMouth ? 0 : shaftH;

  const transformParts = [`translate(${x}, ${y})`];
  if (rotate !== 0) {
    transformParts.push(`rotate(${rotate} 30 ${height / 2})`);
  }
  if (scale !== 1) {
    transformParts.push(`scale(${scale})`);
  }

  return (
    <g
      className="onb-flappy-pipe"
      transform={transformParts.join(' ')}
    >
      {/* Pipe Shaft */}
      <g>
        <rect x={shaftX} y={shaftY} width={shaftW} height={shaftH} fill="#DC2626" />
        {/* Cel-shaded cylindrical specular & shadow bands */}
        <rect x={shaftX + 5} y={shaftY} width={9} height={shaftH} fill="#FCA5A5" />
        <rect x={shaftX + 14} y={shaftY} width={6} height={shaftH} fill="#F87171" />
        <rect x={shaftX + 33} y={shaftY} width={9} height={shaftH} fill="#991B1B" />
        <rect x={shaftX + 42} y={shaftY} width={10} height={shaftH} fill="#7F1D1D" />
        {/* Collar cast shadow on shaft */}
        <rect
          x={shaftX + 1}
          y={isTopMouth ? collarH : shaftH - 6}
          width={shaftW - 2}
          height={6}
          fill="#450A0A"
          opacity="0.42"
        />
        <rect
          x={shaftX}
          y={shaftY}
          width={shaftW}
          height={shaftH}
          fill="none"
          stroke="#2A0505"
          strokeWidth="2.5"
        />
      </g>

      {/* Flanged Pipe Collar / Rim */}
      <g>
        <rect x={0} y={collarY} width={collarW} height={collarH} rx="3" fill="#DC2626" />
        <rect x={6} y={collarY + 1.5} width={10} height={collarH - 3} fill="#FCA5A5" />
        <rect x={16} y={collarY + 1.5} width={7} height={collarH - 3} fill="#F87171" />
        <rect x={39} y={collarY + 1.5} width={10} height={collarH - 3} fill="#991B1B" />
        <rect x={49} y={collarY + 1.5} width={9.5} height={collarH - 3} fill="#7F1D1D" />
        {/* Crisp top rim highlight */}
        <line
          x1="3"
          y1={collarY + 3}
          x2={collarW - 3}
          y2={collarY + 3}
          stroke="#FECACA"
          strokeWidth="1.5"
          opacity="0.65"
        />
        <rect
          x={0}
          y={collarY}
          width={collarW}
          height={collarH}
          rx="3"
          fill="none"
          stroke="#2A0505"
          strokeWidth="2.5"
        />
      </g>
    </g>
  );
}

/**
 * 16-bit Pixelated Vector Guinea Fowl (`shapeRendering="crispEdges"`).
 * Modeled directly on the Guinea Fowl reference:
 * - Crimson helmet casque crest (#EF4444 / #DC2626)
 * - White cheek/eye patch (#FFFFFF) + black pixel pupil & curved dark beak
 * - Bright red neck & chest wattle bib (#EF4444 / #DC2626 / #991B1B)
 * - Plump charcoal-black body (#18181B) with pearl speckles & 3-frame flapping wing
 */
function PixelGuineaFowl() {
  return (
    <svg
      className="onb-pixel-guinea-svg"
      viewBox="0 0 32 26"
      width="96"
      height="78"
      shapeRendering="crispEdges"
      xmlns="http://www.w3.org/2000/svg"
      data-testid="pixel-guinea-fowl"
      aria-hidden="true"
    >
      {/* ── RED HELMET CASQUE CREST (Crown) ── */}
      {/* Dark pixel border */}
      <path
        d="M18 1h5v1h2v2h-1v1h-7V3h1V1z"
        fill="#140808"
      />
      {/* Bright red crest lobes */}
      <rect x="19" y="2" width="4" height="1" fill="#FCA5A5" />
      <rect x="18" y="3" width="6" height="1" fill="#EF4444" />
      <rect x="17" y="4" width="6" height="1" fill="#DC2626" />

      {/* ── HEAD, WHITE CHEEK/EYE PATCH & CURVED BEAK ── */}
      {/* Head + beak dark pixel outline */}
      <rect x="18" y="5" width="8" height="5" fill="#140808" />
      <rect x="26" y="6" width="3" height="2" fill="#140808" />
      <rect x="28" y="8" width="2" height="1" fill="#140808" />
      {/* Beak highlight */}
      <rect x="26" y="6" width="2" height="1" fill="#3F3F46" />
      {/* Crisp white guinea-fowl cheek/eye patch */}
      <rect x="20" y="5" width="4" height="4" fill="#FFFFFF" />
      <rect x="19" y="6" width="5" height="2" fill="#FFFFFF" />
      <rect x="20" y="8" width="3" height="1" fill="#E7E5E4" />
      {/* Dark pupil */}
      <rect x="22" y="6" width="2" height="2" fill="#140808" />
      <rect x="22" y="6" width="1" height="1" fill="#FFFFFF" opacity="0.35" />

      {/* ── PLUMP BLACK BODY, NECK & TAIL PIXEL SILHOUETTE ── */}
      {/* Outer chunky 1px arcade border (#140808) */}
      <path
        d="M17 8h6v3h2v6h-1v2h-2v2H9v-1H6v-1H3v-1H1v-2h2v-1h2v-2h3v-2h4v-1h4V9h1V8z"
        fill="#140808"
      />

      {/* Charcoal-black feathered body interior */}
      <rect x="17" y="9" width="3" height="3" fill="#1C1917" />
      <rect x="12" y="11" width="7" height="2" fill="#27272A" />
      <rect x="8" y="12" width="11" height="2" fill="#1C1917" />
      <rect x="6" y="14" width="13" height="3" fill="#18181B" />
      <rect x="3" y="16" width="16" height="2" fill="#18181B" />
      <rect x="7" y="18" width="13" height="2" fill="#09090B" />
      {/* Back sheen highlight */}
      <rect x="12" y="11" width="5" height="1" fill="#3F3F46" />
      <rect x="9" y="12" width="3" height="1" fill="#3F3F46" />

      {/* ── SIGNATURE RED NECK & CHEST WATTLE BIB ── */}
      <rect x="20" y="9" width="2" height="3" fill="#EF4444" />
      <rect x="19" y="11" width="4" height="3" fill="#EF4444" />
      <rect x="19" y="14" width="5" height="3" fill="#DC2626" />
      <rect x="20" y="17" width="3" height="2" fill="#B91C1C" />
      {/* Specular red bib highlight */}
      <rect x="21" y="11" width="2" height="4" fill="#F87171" />
      {/* Crisp shadow edge between black feathers and red bib */}
      <rect x="18" y="12" width="1" height="4" fill="#991B1B" />
      <rect x="19" y="16" width="1" height="2" fill="#991B1B" />

      {/* Guinea-fowl pearl-white body speckles */}
      <rect x="7" y="15" width="1" height="1" fill="#FAFAF9" />
      <rect x="5" y="17" width="1" height="1" fill="#E7E5E4" />
      <rect x="9" y="18" width="1" height="1" fill="#E7E5E4" />
      <rect x="15" y="18" width="1" height="1" fill="#FAFAF9" />

      {/* Tucked flying legs */}
      <rect x="11" y="21" width="4" height="1" fill="#140808" />
      <rect x="15" y="21" width="4" height="1" fill="#140808" />
      <rect x="13" y="22" width="3" height="1" fill="#27272A" />
      <rect x="17" y="22" width="3" height="1" fill="#27272A" />

      {/* ── 3-FRAME ANIMATED PIXEL WING (Up / Mid / Down) ── */}
      {/* Frame 1: Wing Up */}
      <g className="onb-gf-wing onb-gf-wing-up">
        <rect x="9" y="8" width="7" height="5" fill="#140808" />
        <rect x="10" y="9" width="5" height="3" fill="#27272A" />
        {/* Crisp white curved guinea-fowl wing stripe */}
        <rect x="10" y="11" width="4" height="1" fill="#FFFFFF" />
        <rect x="14" y="10" width="1" height="1" fill="#FFFFFF" />
        <rect x="11" y="9" width="1" height="1" fill="#FAFAF9" />
      </g>

      {/* Frame 2: Wing Mid-Glide */}
      <g className="onb-gf-wing onb-gf-wing-mid">
        <rect x="8" y="12" width="9" height="5" fill="#140808" />
        <rect x="9" y="13" width="7" height="3" fill="#27272A" />
        {/* Crisp white curved wing stripes */}
        <rect x="9" y="15" width="5" height="1" fill="#FFFFFF" />
        <rect x="14" y="14" width="2" height="1" fill="#FFFFFF" />
        <rect x="11" y="13" width="3" height="1" fill="#E7E5E4" />
      </g>

      {/* Frame 3: Wing Down-Stroke */}
      <g className="onb-gf-wing onb-gf-wing-down">
        <rect x="9" y="15" width="8" height="6" fill="#140808" />
        <rect x="10" y="16" width="6" height="4" fill="#27272A" />
        {/* Crisp white curved wing stripe */}
        <rect x="10" y="19" width="4" height="1" fill="#FFFFFF" />
        <rect x="14" y="18" width="2" height="1" fill="#FFFFFF" />
        <rect x="12" y="17" width="1" height="1" fill="#FAFAF9" />
      </g>
    </svg>
  );
}

/**
 * Brand Splash Screen: Pixelated Guinea Fowl in a SmokeyHut Red Flappy Bird Environment
 * with Lagos Monuments Backdrop (Eyo Statue, TBS Arch & Horses, National Theatre,
 * Lekki-Ikoyi Link Bridge, and NECOM House).
 */
export default function SplashOverlay({ visible, onComplete }) {
  if (!visible) return null;
  return <SplashOverlayStage onComplete={onComplete} />;
}

function SplashOverlayStage({ onComplete }) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const isHoldMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('splash') === 'hold';

    if (isHoldMode) return undefined;

    const fadeTimer = setTimeout(() => {
      setExiting(true);
    }, Math.max(0, SPLASH_DURATION_MS - SPLASH_FADE_MS));

    const timer = setTimeout(() => {
      onComplete?.();
    }, SPLASH_DURATION_MS);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(timer);
    };
  }, [onComplete]);

  return (
    <div
      className={`onb-splash-overlay${exiting ? ' onb-splash-overlay--exiting' : ''}`}
      onClick={() => onComplete?.()}
      role="region"
      aria-label="Smokeyhut Delight welcome splash"
    >
      {/* Full-Bleed Red Flappy Bird + Lagos Monuments Vector Stage */}
      <svg
        className="onb-splash-scene"
        viewBox="0 0 440 820"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <defs>
          {/* Brand Crimson Sky → Warm Rose Horizon Mist */}
          <linearGradient id="smhFlappySkyGrad" x1="220" y1="0" x2="220" y2="620" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#9F1312" />
            <stop offset="32%" stopColor="#C31C1A" />
            <stop offset="68%" stopColor="#E03532" />
            <stop offset="100%" stopColor="#FCA5A5" />
          </linearGradient>

          {/* Misty Horizon Fade over Monuments */}
          <linearGradient id="smhMonumentMistGrad" x1="220" y1="350" x2="220" y2="575" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FEE2E2" stopOpacity="0" />
            <stop offset="68%" stopColor="#FECACA" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#FCA5A5" stopOpacity="0.62" />
          </linearGradient>

          {/* Foreground Ruby Hill Gradient */}
          <linearGradient id="smhRubyHillBack" x1="220" y1="628" x2="220" y2="790" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B91C1C" />
            <stop offset="100%" stopColor="#7F1D1D" />
          </linearGradient>
          <linearGradient id="smhRubyHillFront" x1="220" y1="654" x2="220" y2="820" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#991B1B" />
            <stop offset="100%" stopColor="#5C0908" />
          </linearGradient>
        </defs>

        {/* 1. Crimson Sky Backdrop */}
        <rect x="0" y="0" width="440" height="820" fill="url(#smhFlappySkyGrad)" />

        {/* Subtle Upper Ambient Clouds */}
        <g opacity="0.22" fill="#FFFFFF">
          <path d="M-18 88C2 84 18 94 24 110C40 108 55 120 57 136H-24V88H-18Z" />
          <path d="M368 64C382 54 402 58 410 72C424 70 438 80 444 94H354C355 80 360 70 368 64Z" />
        </g>

        {/* 2. Fluffy Flappy-Bird Horizon Cloud Bank */}
        <g className="onb-splash-cloudbank">
          {/* Soft blush back cloud ridge */}
          <path
            d="M-20 426C-4 396 34 388 58 408C76 376 124 372 148 398C174 368 226 368 252 398C278 374 326 376 348 404C374 382 418 388 436 416L460 426V600H-20V426Z"
            fill="rgba(255, 241, 242, 0.42)"
          />
          {/* Crisp white main fluffy cloud bank */}
          <path
            d="M-20 452C0 422 38 416 64 436C86 404 136 402 162 430C188 398 242 398 268 430C294 406 340 408 362 436C386 416 426 420 452 448V610H-20V452Z"
            fill="#FFF5F5"
            opacity="0.92"
          />
        </g>

        {/* 3. LAGOS MONUMENTS SKYLINE (Replacing Statue of Liberty, Pagoda, Eiffel Tower) */}
        <g className="onb-splash-monuments" data-testid="lagos-monuments-backdrop">
          {/* (A) NECOM House Spire — Marina (Far Left) */}
          <g fill="#E17070" opacity="0.82">
            <rect x="36" y="346" width="3" height="36" />
            <rect x="32" y="382" width="11" height="12" />
            <rect x="26" y="394" width="23" height="22" />
            <rect x="21" y="416" width="33" height="156" />
            {/* Vertical Marina tower ribs */}
            <g fill="#F8B4B4" opacity="0.55">
              <rect x="26" y="424" width="3" height="120" />
              <rect x="35" y="424" width="4" height="120" />
              <rect x="45" y="424" width="3" height="120" />
            </g>
          </g>

          {/* (B) EYO MASQUERADE STATUE — Lagos Island Iconic Monument (Left-Center) */}
          <g transform="translate(76, 368)" fill="#D95B5B" opacity="0.88" data-testid="monument-eyo">
            {/* Pedestal */}
            <rect x="10" y="156" width="44" height="46" rx="2" />
            <rect x="15" y="148" width="34" height="10" rx="1" />
            {/* Flowing draped Eyo Agbada robe */}
            <path d="M16 148L22 66H42L48 148H16Z" />
            <path d="M13 148L20 92L28 148H13Z" fill="#C94A4A" />
            <path d="M51 148L44 88L36 148H51Z" fill="#C94A4A" />
            {/* Veil / Head */}
            <rect x="26" y="48" width="12" height="18" rx="4" />
            {/* Wide-brimmed Aga Hat with decorative crown band */}
            <ellipse cx="32" cy="46" rx="22" ry="5.5" />
            <path d="M21 45C22 35 42 35 43 45H21Z" />
            <ellipse cx="32" cy="45" rx="16" ry="2.2" fill="#FECACA" opacity="0.7" />
            {/* Raised Right Arm holding the Opambata Palm Staff */}
            <path d="M40 76L54 58L58 64L43 86Z" />
            <line x1="56" y1="20" x2="48" y2="146" stroke="#C94A4A" strokeWidth="3.2" strokeLinecap="round" />
            {/* Frond tip on Opambata staff */}
            <path d="M56 20L52 12M56 20L57 10M56 20L62 13" stroke="#C94A4A" strokeWidth="2" strokeLinecap="round" />
          </g>

          {/* (C) TAFAWA BALEWA SQUARE (TBS) CEREMONIAL ARCH & REARING HORSES (Center) */}
          <g transform="translate(154, 412)" fill="#DC6262" opacity="0.86" data-testid="monument-tbs">
            {/* Twin Arch Pillars & Crossbeam */}
            <rect x="38" y="48" width="12" height="114" />
            <rect x="82" y="48" width="12" height="114" />
            <rect x="32" y="36" width="68" height="14" rx="2" />
            <path d="M50 82C50 64 82 64 82 82V94H50V82Z" fill="#FFF1F2" opacity="0.55" />
            {/* Ceremonial Eagle / Crest atop TBS Arch */}
            <path d="M66 20L54 30L58 36H74L78 30L66 20Z" />
            <path d="M46 25L62 32L58 36L44 30Z" />
            <path d="M86 25L70 32L74 36L88 30Z" />
            {/* Left Rearing TBS Horse on Plinth */}
            <rect x="6" y="114" width="26" height="48" />
            <path d="M12 114L15 94L11 84L17 74L24 68L28 73L25 81L31 89L28 93L23 88L24 102L29 114H12Z" fill="#C94A4A" />
            {/* Right Rearing TBS Horse on Plinth (mirrored) */}
            <rect x="100" y="114" width="26" height="48" />
            <path d="M120 114L117 94L121 84L115 74L108 68L104 73L107 81L101 89L104 93L109 88L108 102L103 114H120Z" fill="#C94A4A" />
          </g>

          {/* (D) LEKKI-IKOYI LINK BRIDGE CABLE PYLON (Right-Center) */}
          <g transform="translate(290, 356)" opacity="0.88" data-testid="monument-lekki-bridge">
            {/* Radiating Stay Cables */}
            <g stroke="#E17070" strokeWidth="1.4" opacity="0.78">
              <line x1="36" y1="26" x2="-12" y2="188" />
              <line x1="36" y1="44" x2="2" y2="188" />
              <line x1="36" y1="62" x2="16" y2="188" />
              <line x1="40" y1="26" x2="88" y2="188" />
              <line x1="40" y1="44" x2="74" y2="188" />
              <line x1="40" y1="62" x2="60" y2="188" />
            </g>
            {/* Diamond / A-Frame Pylon */}
            <path d="M34 8H42L54 206H45L38 64L31 206H22L34 8Z" fill="#CE5050" />
            <rect x="30" y="118" width="16" height="6" fill="#CE5050" />
          </g>

          {/* (E) NATIONAL ARTS THEATRE, IGANMU — Iconic Flared Crown (Right) */}
          <g transform="translate(344, 444)" fill="#D65757" opacity="0.9" data-testid="monument-national-theatre">
            {/* Flared military-cap / festival crown silhouette */}
            <path d="M4 54L18 18C38 30 62 30 82 18L94 54V124H4V54Z" />
            <path d="M14 20C36 8 64 8 86 20L82 26C62 16 38 16 18 26L14 20Z" fill="#C24141" />
            {/* Vertical Brutalist Facade Ribs */}
            <g fill="#FCA5A5" opacity="0.48">
              <rect x="18" y="48" width="4" height="58" />
              <rect x="30" y="50" width="4" height="56" />
              <rect x="42" y="52" width="4" height="54" />
              <rect x="54" y="52" width="4" height="54" />
              <rect x="66" y="50" width="4" height="56" />
              <rect x="78" y="48" width="4" height="58" />
            </g>
          </g>
        </g>

        {/* Soft Atmospheric Mist Veil Blending Monuments into Mid-ground */}
        <rect x="0" y="350" width="440" height="225" fill="url(#smhMonumentMistGrad)" />

        {/* 4. Mid-ground Flappy-Bird Isometric Tonal-Red City Blocks */}
        <g className="onb-splash-midcity">
          {[
            { x: -6, y: 548, w: 46, h: 92 },
            { x: 44, y: 528, w: 52, h: 112 },
            { x: 102, y: 556, w: 44, h: 84 },
            { x: 152, y: 536, w: 56, h: 104 },
            { x: 214, y: 552, w: 46, h: 88 },
            { x: 266, y: 526, w: 54, h: 114 },
            { x: 326, y: 546, w: 48, h: 94 },
            { x: 380, y: 532, w: 66, h: 108 },
          ].map((b, idx) => (
            <g key={idx}>
              {/* Roof slant */}
              <polygon
                points={`${b.x},${b.y} ${b.x + b.w * 0.62},${b.y - 10} ${b.x + b.w},${b.y} ${b.x},${b.y}`}
                fill="#F87171"
              />
              {/* Lit left facade */}
              <rect x={b.x} y={b.y} width={b.w * 0.62} height={b.h} fill="#DC2626" opacity="0.84" />
              {/* Shaded right facade */}
              <rect x={b.x + b.w * 0.62} y={b.y} width={b.w * 0.38} height={b.h} fill="#991B1B" opacity="0.88" />
              {/* Subtle pixel windows */}
              <g fill="#FECACA" opacity="0.48">
                <rect x={b.x + 6} y={b.y + 10} width="6" height="8" rx="1" />
                <rect x={b.x + 16} y={b.y + 10} width="6" height="8" rx="1" />
                <rect x={b.x + 6} y={b.y + 24} width="6" height="8" rx="1" />
                <rect x={b.x + 16} y={b.y + 24} width="6" height="8" rx="1" />
                <rect x={b.x + 6} y={b.y + 38} width="6" height="8" rx="1" />
                <rect x={b.x + 16} y={b.y + 38} width="6" height="8" rx="1" />
              </g>
            </g>
          ))}
        </g>

        {/* 5. SCROLLING RED FLAPPY BIRD POLES (Seamless 440px loop across 880px track) */}
        <g className="onb-splash-pipe-track" data-testid="red-flappy-poles">
          {/* Cycle 1 (0..440) */}
          {/* Pair 1 at x=230: gap from y=252 to y=412 (center y=332) */}
          <RedFlappyPipe x={230} y={-8} height={260} lipAt="bottom" />
          <RedFlappyPipe x={230} y={412} height={245} lipAt="top" />

          {/* Pair 2 at x=450: gap from y=214 to y=374 (center y=294) */}
          <RedFlappyPipe x={450} y={-8} height={222} lipAt="bottom" />
          <RedFlappyPipe x={450} y={374} height={283} lipAt="top" />

          {/* Cycle 2 (+440 offset for seamless infinite scroll) */}
          <RedFlappyPipe x={670} y={-8} height={260} lipAt="bottom" />
          <RedFlappyPipe x={670} y={412} height={245} lipAt="top" />

          <RedFlappyPipe x={890} y={-8} height={222} lipAt="bottom" />
          <RedFlappyPipe x={890} y={374} height={283} lipAt="top" />
        </g>

        {/* 6. FOREGROUND FLAPPY ENVIRONMENT: Scalloped Crimson Bushes, Tilted Red Pipes & Rolling Ruby Hills */}
        <g className="onb-splash-foreground">
          {/* Scalloped Bush Hedge Line (in rich Crimson instead of green) */}
          <path
            d="M-16 640C-6 618 22 616 34 632C46 612 76 612 88 630C102 610 134 610 148 628C164 612 194 614 206 632C222 612 254 612 268 630C284 610 316 610 330 628C346 610 378 612 392 630C406 614 434 616 452 636V684H-16V640Z"
            fill="#DC2626"
            stroke="#2A0505"
            strokeWidth="2.5"
          />
          {/* Bush top highlights */}
          <path
            d="M2 628C10 620 24 620 30 628M50 624C60 616 74 616 82 626M108 622C118 614 134 614 142 624M288 622C298 614 314 614 322 624M350 622C360 614 374 616 382 624"
            stroke="#FCA5A5"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.7"
          />

          {/* Distant Small Hillside Pipes (like background pipes in Flappy Bird art) */}
          <RedFlappyPipe x={14} y={588} height={90} lipAt="top" scale={0.68} rotate={-5} />
          <RedFlappyPipe x={392} y={592} height={86} lipAt="top" scale={0.65} rotate={6} />

          {/* Back Rolling Ruby Hill */}
          <path
            d="M-20 666C68 624 176 626 266 658C338 636 402 640 460 666V820H-20V666Z"
            fill="url(#smhRubyHillBack)"
            stroke="#2A0505"
            strokeWidth="2.8"
          />

          {/* Iconic Tilted Foreground Red Flappy Pipes jutting from the hills */}
          <RedFlappyPipe x={68} y={606} height={124} lipAt="top" rotate={-14} scale={0.92} />
          <RedFlappyPipe x={306} y={600} height={138} lipAt="top" rotate={9} scale={1.04} />

          {/* Front Rolling Deep Burgundy Hill */}
          <path
            d="M-20 704C82 666 184 676 268 708C344 682 406 686 460 712V820H-20V704Z"
            fill="url(#smhRubyHillFront)"
            stroke="#2A0505"
            strokeWidth="2.8"
          />

          {/* Smooth Dark Volcanic Pebbles on Hills */}
          <ellipse cx="48" cy="692" rx="12" ry="5.5" fill="#450A0A" stroke="#2A0505" strokeWidth="1.8" />
          <ellipse cx="222" cy="712" rx="9" ry="4" fill="#450A0A" stroke="#2A0505" strokeWidth="1.8" />
          <ellipse cx="404" cy="706" rx="14" ry="6" fill="#450A0A" stroke="#2A0505" strokeWidth="1.8" />

          {/* Tufted Dark-Burgundy Grass Blade Border Along Bottom */}
          <path
            d="M-10 820V768L6 756L14 770L28 754L38 772L54 758L64 772L82 752L94 772L112 758L124 772L142 754L154 770L172 756L184 772L204 752L216 770L234 758L246 772L266 754L278 770L296 756L310 772L328 752L340 770L358 756L372 772L390 754L402 770L420 756L432 770L450 758V820H-10Z"
            fill="#3B0606"
            stroke="#220303"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </g>
      </svg>

      {/* Top Brand Lockup */}
      <div className="onb-splash-brand">
        <img
          src="/logo.svg"
          alt="Smokeyhut"
          className="onb-splash-logo"
        />
        <span className="onb-splash-sub">Lagos&apos;s Finest Firewood Grilled Guineafowl</span>
      </div>

      {/* Flying Pixelated Vector Guinea Fowl Actor */}
      <div className="onb-splash-guinea-stage" aria-hidden="true">
        <div className="onb-splash-guinea-actor">
          {/* Pixel wind-puff trail */}
          <span className="onb-gf-puff onb-gf-puff-1" />
          <span className="onb-gf-puff onb-gf-puff-2" />
          <PixelGuineaFowl />
        </div>
      </div>
    </div>
  );
}
