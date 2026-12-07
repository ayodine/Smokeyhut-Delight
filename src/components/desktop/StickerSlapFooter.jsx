import * as React from 'react';
import { Link } from 'react-router-dom';
import {
  clamp,
  layoutScript,
  round,
  starPath,
  stickerSpots,
} from './stickerSlapMath';

const DEFAULT_JOBS = [
  { title: 'guinea fowl', href: '/menu?category=guineafowl' },
  { title: 'smoky rice bowls', href: '/menu?category=foods' },
];

const DEFAULT_SOCIALS = [
  { kind: 'instagram', href: 'https://www.instagram.com/smokeyhut_delight/', label: 'Instagram' },
  { kind: 'whatsapp', href: 'https://wa.me/2348141748281', label: 'WhatsApp' },
];

const DEFAULT_STICKERS = ['burst', 'smiley', 'heart', 'daisy', 'bubble', 'camera'];

const DEFAULT_CREDITS = [
  { role: 'kitchen', name: 'Smokeyhut Delight, Sabo Yaba' },
  { role: 'stickers', name: 'drag anywhere, double-click to reset' },
];

const LABELS = {
  burst: 'Burst sticker',
  smiley: 'Smiley sticker',
  heart: 'Heart sticker',
  bubble: 'Speech bubble sticker',
  daisy: 'Daisy sticker',
  camera: 'Camera sticker',
  bolt: 'Lightning bolt sticker',
};

/** How far below baseline the panel edge cuts the giant wordmark, in script units. */
const CUT = -1.2;
const STROKE = 3.3;
/** Script lean angle tangent: tan(9deg). */
const SLANT = 0.1584;

const SQUIGGLE = 'M1 5C7 1 11 1 15 4S24 8 29 4S38 0 43 4S52 8 57 4S66 1 71 4S80 7 87 3';

const ICONS = {
  linkedin: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" />
      <path d="M8 10.5V16.5M12 16.5V10.5M12 13.2C12 11.6 13.1 10.4 14.6 10.4C16.1 10.4 17 11.4 17 13.1V16.5" />
      <path className="ssf-dot" d="M8 7.4L8 7.5" />
    </>
  ),
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5.2" />
      <circle cx="12" cy="12" r="3.8" />
      <path className="ssf-dot" d="M16.9 7.1L16.9 7.2" />
    </>
  ),
  tiktok: <path d="M13.6 4V15A3.3 3.3 0 1 1 10.3 11.7M13.6 4C14 6.6 15.8 8.2 18.4 8.4" />,
  x: <path d="M5 4.5H8.8L19 19.5H15.2ZM18.6 4.5L13.3 10.5M5.4 19.5L10.7 13.5" />,
  youtube: (
    <>
      <rect x="3" y="6" width="18" height="12.4" rx="4" />
      <path d="M10.4 9.6L14.6 12.2L10.4 14.8Z" />
    </>
  ),
  dribbble: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M7.4 4.9C11 9 13.6 14 15 20.2M3.6 10.6C9 11 14 9.6 18 6.2M5.6 17.6C8.6 14 13 12.6 20.4 13.4" />
    </>
  ),
  whatsapp: (
    <>
      <path d="M12 3.2A8.8 8.8 0 0 0 4.4 16.5L3.3 20.7L7.6 19.6A8.8 8.8 0 1 0 12 3.2Z" />
      <path d="M9.1 8.5C9.4 8.3 9.7 8.4 9.9 8.8L10.4 9.8C10.5 10.1 10.4 10.4 10.1 10.7C10.7 11.7 11.4 12.4 12.4 13C12.7 12.7 13 12.6 13.3 12.7L14.3 13.2C14.7 13.4 14.8 13.7 14.6 14.1C14.1 14.8 13.3 15 12.5 14.7C10.5 13.9 9.2 12.6 8.4 10.6C8.1 9.8 8.3 9 9.1 8.5Z" />
    </>
  ),
};

const CSS =
  '.ssf{position:relative;isolation:isolate;overflow:hidden;overflow:clip;container-type:inline-size;display:flex;flex-direction:column;width:100%;box-sizing:border-box;padding:0 clamp(6px,.9cqw,12px) clamp(6px,.9cqw,12px);background:var(--ssf-paper);color:var(--ssf-ink);font-family:var(--ssf-sans);font-weight:500;-webkit-font-smoothing:antialiased}' +
  ':where(.ssf) *,:where(.ssf) *::before,:where(.ssf) *::after{box-sizing:border-box}' +
  ':where(.ssf) button{appearance:none;background:none;border:0;padding:0;margin:0;font:inherit;color:inherit;cursor:pointer}' +
  ':where(.ssf) a{color:inherit;text-decoration:none}' +
  ':where(.ssf) ul,:where(.ssf) p,:where(.ssf) h3{margin:0;padding:0;list-style:none;font:inherit}' +
  '.ssf svg{display:block;max-width:none;overflow:visible}' +
  '.ssf :focus-visible{outline:2.5px solid var(--ssf-accent);outline-offset:3px;border-radius:6px}' +
  '.ssf-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}' +
  '.ssf-top{position:relative;z-index:2;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:clamp(14px,2cqw,26px) clamp(10px,1.6cqw,22px) clamp(24px,5cqw,80px)}' +
  '.ssf-nav{justify-self:start;position:relative;display:grid;place-items:center;width:clamp(58px,6.2cqw,80px);height:clamp(42px,4.4cqw,56px);font-weight:800;font-size:clamp(15px,1.6cqw,20px);letter-spacing:-.02em;color:var(--ssf-ink)}' +
  '.ssf-nav svg{position:absolute;left:-6%;top:-14%;width:72%;height:auto;color:var(--ssf-accent);transition:transform .7s cubic-bezier(.2,1.4,.3,1)}' +
  '.ssf-nav span{position:relative;transition:transform .4s cubic-bezier(.2,1.6,.3,1)}' +
  '.ssf-nav:hover svg{transform:rotate(72deg) scale(1.12)}' +
  '.ssf-nav:hover span{transform:rotate(-6deg) scale(1.06)}' +
  '.ssf-logo{display:block;color:var(--ssf-ink)}' +
  '.ssf-logo svg{height:clamp(24px,2.5cqw,34px);width:auto}' +
  '.ssf-logo path{fill:none;stroke:currentColor;stroke-width:3.3;stroke-linecap:round;stroke-linejoin:round}' +
  '.ssf-chat{justify-self:end;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;color:var(--ssf-ink);transition:transform .45s cubic-bezier(.2,1.6,.3,1)}' +
  '.ssf-chat svg{width:24px;height:24px}' +
  '.ssf-chat:hover{transform:rotate(-14deg) scale(1.12)}' +
  '.ssf-panel{position:relative;z-index:1;flex:1;display:flex;flex-direction:column;overflow:hidden;overflow:clip;border-radius:clamp(14px,1.8cqw,24px);background:var(--ssf-panel);color:var(--ssf-cream);transform-origin:50% 100%}' +
  '.ssf-cols{position:relative;z-index:2;display:grid;grid-template-columns:repeat(var(--ssf-n,3),minmax(0,1fr));gap:clamp(22px,3cqw,44px) clamp(16px,2.4cqw,36px);padding:clamp(26px,5.4cqw,72px) clamp(18px,1.8cqw,26px) clamp(20px,3cqw,40px)}' +
  '.ssf-col{display:flex;flex-direction:column;align-items:flex-start;min-width:0}' +
  '.ssf-tag{display:inline-block;margin-bottom:clamp(14px,1.6cqw,22px);padding:.28em .72em .32em;border-radius:999px;background:var(--ssf-cream);color:var(--ssf-ink);font-size:clamp(12px,1.05cqw,14px);font-weight:600;line-height:1.2;letter-spacing:-.005em}' +
  '.ssf-big{font-size:clamp(19px,2.1cqw,30px);font-weight:800;line-height:1.16;letter-spacing:-.022em}' +
  '.ssf-line{display:block;overflow:hidden;overflow:clip;padding:0 .08em .06em;margin:0 -.08em -.06em}' +
  '.ssf-line>*{display:inline-block}' +
  '.ssf-big a,.ssf-big button{position:relative;text-align:left;transition:color .2s}' +
  '.ssf-big a::after,.ssf-big button::after{content:"";position:absolute;left:0;right:0;bottom:-.02em;height:.09em;border-radius:1em;background:currentColor;transform:scaleX(0);transform-origin:100% 50%;transition:transform .45s cubic-bezier(.6,0,.2,1)}' +
  '.ssf-big a:hover::after,.ssf-big button:hover::after,.ssf-big a:focus-visible::after,.ssf-big button:focus-visible::after{transform:scaleX(1);transform-origin:0 50%}' +
  '.ssf-copy{display:inline-grid !important}' +
  '.ssf-copy>span{grid-area:1/1;transition:transform .5s cubic-bezier(.2,1.2,.3,1),opacity .3s}' +
  '.ssf-copy .ssf-done{transform:translateY(105%);opacity:0}' +
  '.ssf-copy.is-copied .ssf-addr{transform:translateY(-105%);opacity:0}' +
  '.ssf-copy.is-copied .ssf-done{transform:none;opacity:1}' +
  '.ssf-ast{display:inline-block;margin-left:.04em;transition:transform .6s cubic-bezier(.2,1.6,.3,1)}' +
  '.ssf-big a:hover .ssf-ast{transform:rotate(180deg) scale(1.2)}' +
  '.ssf-map{position:relative;display:inline-block;margin-top:clamp(16px,1.8cqw,24px);font-size:clamp(14px,1.25cqw,17px);font-weight:700;letter-spacing:-.01em;padding-bottom:.55em}' +
  '.ssf-map svg{position:absolute;left:-2%;bottom:0;width:104%;height:.5em}' +
  '.ssf-map path{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-dasharray:var(--l,120px) var(--l,120px);stroke-dashoffset:0}' +
  '.ssf-map:hover path,.ssf-map:focus-visible path{animation:ssf-rewrite .7s cubic-bezier(.6,0,.3,1)}' +
  '.ssf-note{margin-top:clamp(12px,1.3cqw,18px);max-width:34ch;font-size:clamp(11px,.92cqw,13px);line-height:1.45;opacity:.82}' +
  '.ssf-socials{display:flex;gap:clamp(8px,.9cqw,12px);margin-top:clamp(16px,2cqw,26px)}' +
  '.ssf-soc{display:grid;place-items:center;width:clamp(34px,2.9cqw,40px);height:clamp(34px,2.9cqw,40px);border-radius:12px;color:var(--ssf-cream);box-shadow:inset 0 0 0 1.5px color-mix(in oklab,var(--ssf-cream) 45%,transparent);transition:background .25s,color .25s,box-shadow .25s,transform .45s cubic-bezier(.2,1.6,.3,1)}' +
  '.ssf-soc svg{width:58%;height:58%}' +
  '.ssf-soc svg *{fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}' +
  '.ssf-soc .ssf-dot{stroke-width:2.8}' +
  '.ssf-soc:hover,.ssf-soc:focus-visible{background:var(--ssf-cream);color:var(--ssf-panel);box-shadow:inset 0 0 0 1.5px var(--ssf-cream);transform:translateY(-3px) rotate(-8deg)}' +
  '.ssf-stage{position:relative;z-index:1;margin-top:auto;width:min(100%,calc(var(--ssf-wmh) * var(--ssf-ar)));align-self:center;padding:0 clamp(6px,.8cqw,12px)}' +
  '.ssf-stage-in{position:relative;container-type:inline-size}' +
  '.ssf-wm-btn{display:block;width:100%;border-radius:0 !important;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
  '.ssf-wm{width:100%;height:auto;color:var(--ssf-cream)}' +
  '.ssf-wm path{fill:none;stroke:currentColor;stroke-width:' + STROKE + ';stroke-linecap:round;stroke-linejoin:round}' +
  '.ssf-st{position:absolute;z-index:3;translate:-50% -50%;touch-action:none;user-select:none;-webkit-user-select:none}' +
  '.ssf-st-btn{display:block;width:100%;cursor:grab;rotate:calc(var(--r) + var(--tilt,0deg));transition:rotate .5s cubic-bezier(.2,1.4,.3,1)}' +
  '.ssf-st.is-drag{z-index:9}' +
  '.ssf-st.is-drag .ssf-st-btn{cursor:grabbing;transition:rotate .12s linear}' +
  '.ssf-st-lift{display:block;transition:transform .35s cubic-bezier(.2,1.5,.3,1),filter .35s;filter:drop-shadow(0 1px .5px rgba(10,16,60,.28)) drop-shadow(0 4px 6px rgba(10,16,60,.18))}' +
  '.ssf-st-btn:hover .ssf-st-lift,.ssf-st-btn:focus-visible .ssf-st-lift{transform:translateY(-4%) scale(1.06);filter:drop-shadow(0 2px 1px rgba(10,16,60,.2)) drop-shadow(0 14px 16px rgba(10,16,60,.3))}' +
  '.ssf-st.is-drag .ssf-st-lift{transform:translateY(-7%) scale(1.12);filter:drop-shadow(0 2px 1px rgba(10,16,60,.16)) drop-shadow(0 22px 22px rgba(10,16,60,.34))}' +
  '.ssf-st-slap{display:block}' +
  '.ssf-st svg,.ssf-st img{width:100%;height:auto;display:block}' +
  '.ssf-st img{pointer-events:none;user-select:none;-webkit-user-drag:none}' +
  '.ssf-sheen{transform:translateX(-130%);transition:transform 0s}' +
  '.ssf-st-btn:hover .ssf-sheen{transform:translateX(130%);transition:transform .9s cubic-bezier(.4,0,.2,1)}' +
  '.ssf-ring{position:absolute;left:50%;top:50%;width:150%;aspect-ratio:1;translate:-50% -50%;border-radius:50%;border:2px solid var(--ssf-cream);opacity:0;pointer-events:none}' +
  '.ssf-credits{position:absolute;z-index:6;right:clamp(10px,1.2cqw,16px);bottom:clamp(10px,1.2cqw,16px)}' +
  '.ssf-pill{display:block;padding:.3em .8em .34em;border-radius:999px;background:var(--ssf-ink);color:var(--ssf-paper);font-size:clamp(12px,1cqw,14px);font-weight:600;transition:transform .4s cubic-bezier(.2,1.6,.3,1),background .2s}' +
  '.ssf-pill:hover{transform:rotate(-5deg) scale(1.06)}' +
  '.ssf-pop{position:absolute;right:0;bottom:calc(100% + 10px);width:max-content;max-width:min(300px,80cqw);padding:14px 16px;border-radius:16px;background:var(--ssf-paper);color:var(--ssf-ink);box-shadow:0 0 0 4px #fff,0 18px 40px rgba(10,16,60,.35);transform-origin:90% 100%;animation:ssf-popin .45s cubic-bezier(.2,1.5,.3,1)}' +
  '.ssf-pop li{display:flex;flex-direction:column;padding:6px 0;font-size:13px;line-height:1.3}' +
  '.ssf-pop li+li{border-top:1.5px dashed color-mix(in oklab,var(--ssf-ink) 22%,transparent)}' +
  '.ssf-pop b{font-size:11px;font-weight:600;opacity:.6;text-transform:lowercase}' +
  '.ssf-pop strong{font-weight:800;letter-spacing:-.01em}' +
  '.ssf-pop a:hover{text-decoration:underline}' +
  '@container (max-width: 760px){.ssf-cols{grid-template-columns:minmax(0,1fr)}.ssf-top{padding-bottom:24px}.ssf-stage{width:min(165%,calc(var(--ssf-wmh) * var(--ssf-ar)));max-width:none;margin-left:-6%}}' +
  '@keyframes ssf-rewrite{0%{stroke-dashoffset:var(--l,120px)}100%{stroke-dashoffset:0}}' +
  '@keyframes ssf-popin{from{opacity:0;transform:translateY(10px) scale(.7) rotate(4deg)}}' +
  '@media (prefers-reduced-motion: no-preference){' +
  '.ssf-panel{scale:calc(.9 + .1 * var(--ssf-sp,1));border-radius:calc(clamp(14px,1.8cqw,24px) + (1 - var(--ssf-sp,1)) * 60px)}' +
  '.ssf-stage-in{transform:translateY(calc((1 - var(--ssf-sp,1)) * 18%))}' +
  '.ssf-st{transform:translate(calc(var(--ssf-px,0) * var(--d) * 9px),calc(var(--ssf-py,0) * var(--d) * 6px));transition:transform .7s cubic-bezier(.2,.8,.2,1)}' +
  '.ssf-st.is-drag{transition:none}' +
  '.ssf:not(.is-in) .ssf-top>*,.ssf:not(.is-in) .ssf-tag,.ssf:not(.is-in) .ssf-line>*,.ssf:not(.is-in) .ssf-map,.ssf:not(.is-in) .ssf-note,.ssf:not(.is-in) .ssf-soc,.ssf:not(.is-in) .ssf-pill{opacity:0}' +
  '.ssf.is-in .ssf-top>*{animation:ssf-fall .8s cubic-bezier(.2,1.3,.3,1) both}' +
  '.ssf.is-in .ssf-top>:nth-child(2){animation-delay:.08s}.ssf.is-in .ssf-top>:nth-child(3){animation-delay:.16s}' +
  '.ssf.is-in .ssf-panel{animation:ssf-grow 1.1s cubic-bezier(.7,0,.2,1) both}' +
  '.ssf.is-in .ssf-tag{animation:ssf-pop .7s cubic-bezier(.2,1.7,.3,1) both;animation-delay:calc(.45s + var(--c) * .1s)}' +
  '.ssf.is-in .ssf-line>*{animation:ssf-rise .8s cubic-bezier(.2,.9,.2,1) both;animation-delay:calc(.55s + var(--c) * .1s + var(--i) * .07s)}' +
  '.ssf.is-in .ssf-map,.ssf.is-in .ssf-note{animation:ssf-fade .7s ease both;animation-delay:calc(.85s + var(--c) * .1s)}' +
  '.ssf.is-in .ssf-soc{animation:ssf-pop .6s cubic-bezier(.2,1.7,.3,1) both;animation-delay:calc(1s + var(--i) * .08s)}' +
  '.ssf.is-in .ssf-pill{animation:ssf-pop .6s cubic-bezier(.2,1.7,.3,1) both;animation-delay:var(--end)}' +
  '.ssf .ssf-wm path{stroke-dasharray:var(--l,3000px) calc(var(--l,3000px) + 8px);stroke-dashoffset:calc(var(--l,3000px) + 4px)}' +
  '.ssf:not(.is-in) .ssf-wm path{visibility:hidden}' +
  '.ssf.is-in .ssf-wm path{animation:ssf-write var(--dur) var(--at) cubic-bezier(.55,.1,.35,1) both}' +
  '.ssf:not(.is-in) .ssf-st-slap{opacity:0}' +
  '.ssf.is-in .ssf-st-slap{animation:ssf-slap .62s var(--at) cubic-bezier(.3,1.5,.4,1) both}' +
  '.ssf.is-in .ssf-ring{animation:ssf-ring .7s var(--at) cubic-bezier(.2,.8,.2,1) both}' +
  '.ssf-logo:hover path{animation:ssf-rewrite 1.1s cubic-bezier(.55,.1,.35,1)}' +
  '.ssf-logo path{stroke-dasharray:var(--l,3000px) calc(var(--l,3000px) + 8px)}' +
  '.ssf-st-btn:active .ssf-st-lift{transform:translateY(-6%) scale(1.1)}' +
  '}' +
  '@keyframes ssf-write{0%{stroke-dashoffset:calc(var(--l,3000px) + 4px);visibility:visible}100%{stroke-dashoffset:0;visibility:visible}}' +
  '@keyframes ssf-fall{from{opacity:0;transform:translateY(-14px) rotate(-6deg)}}' +
  '@keyframes ssf-grow{0%{clip-path:inset(30% 12% 0 12% round 80px);transform:translateY(40px)}100%{clip-path:inset(0 0 0 0 round 0);transform:none}}' +
  '@keyframes ssf-pop{0%{opacity:0;transform:scale(.4) rotate(-12deg)}100%{opacity:1;transform:none}}' +
  '@keyframes ssf-rise{from{opacity:1;transform:translateY(110%)}to{opacity:1;transform:none}}' +
  '@keyframes ssf-fade{from{opacity:0;transform:translateY(8px)}}' +
  '@keyframes ssf-slap{0%{opacity:0;transform:scale(2.1) rotate(24deg) translateY(-30%);filter:blur(1.5px)}55%{opacity:1;transform:scale(.9) rotate(-3deg);filter:none}78%{transform:scale(1.05) rotate(1deg)}100%{opacity:1;transform:none}}' +
  '@keyframes ssf-ring{0%{opacity:0;transform:scale(.3)}40%{opacity:.75}100%{opacity:0;transform:scale(1)}}';

/** Stamps each SVG path's computed total length into `--l` for stroke animations. */
const useStrokeLengths = (ref, key) => {
  React.useEffect(() => {
    ref.current?.querySelectorAll('path[data-draw]').forEach((p) => {
      p.style.setProperty('--l', Math.ceil(p.getTotalLength()) + 1 + 'px');
    });
  }, [ref, key]);
};

function ScriptText({ text, cx, cy, w, color, stroke = STROKE }) {
  const { main, extra, width, top } = React.useMemo(() => layoutScript(text), [text]);
  if (!width) return null;
  const s = w / (width + stroke);
  const h = (-top + 1) * s;
  return (
    <g
      transform={
        'translate(' +
        round(cx - (width * s) / 2) +
        ' ' +
        round(cy + h / 2 - s) +
        ') scale(' +
        round(s) +
        ')'
      }
    >
      <path
        d={main + extra.join('')}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

const sparkle = (cx, cy, r) =>
  'M' +
  cx +
  ' ' +
  (cy - r) +
  'Q' +
  cx +
  ' ' +
  cy +
  ' ' +
  (cx + r) +
  ' ' +
  cy +
  'Q' +
  cx +
  ' ' +
  cy +
  ' ' +
  cx +
  ' ' +
  (cy + r) +
  'Q' +
  cx +
  ' ' +
  cy +
  ' ' +
  (cx - r) +
  ' ' +
  cy +
  'Q' +
  cx +
  ' ' +
  cy +
  ' ' +
  cx +
  ' ' +
  (cy - r) +
  'Z';

const BURST = starPath(13, 54, 39, 60, 60, 0.2, 4);
const BOLT = 'M70 8L26 66H55L44 112L94 48H64Z';
const HEART =
  'M60 100C22 76 10 56 18 38C26 20 50 18 60 38C70 18 94 20 102 38C110 56 98 76 60 100Z';
const BUBBLE =
  'M24 22H96A14 14 0 0 1 110 36V70A14 14 0 0 1 96 84H56L34 102L38 84H24A14 14 0 0 1 10 70V36A14 14 0 0 1 24 22Z';

const stickerArt = (kind, text) => {
  switch (kind) {
    case 'burst':
      return {
        shape: <path d={BURST} />,
        art: (
          <>
            <path d={BURST} fill="#ff6a2b" />
            <path d={starPath(13, 44, 33, 60, 60, 0.2, 4)} fill="#ff8a4c" />
            <ScriptText text={text ?? 'wow'} cx={60} cy={58} w={62} color="#1b1230" stroke={3.4} />
          </>
        ),
      };
    case 'smiley':
      return {
        shape: <circle cx="60" cy="60" r="50" />,
        art: (
          <>
            <circle cx="60" cy="60" r="50" fill="#9ab8ff" />
            <circle cx="60" cy="60" r="40" fill="none" stroke="#fff" strokeWidth="3" opacity=".9" />
            <ellipse cx="47" cy="50" rx="4" ry="7.5" fill="#fff" />
            <ellipse cx="73" cy="50" rx="4" ry="7.5" fill="#fff" />
            <path
              d="M36 66Q60 92 84 66M32 63L39 69M88 63L81 69"
              fill="none"
              stroke="#fff"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </>
        ),
      };
    case 'heart':
      return {
        shape: (
          <>
            <path d={HEART} />
            <path d={sparkle(100, 20, 14)} />
            <path d={sparkle(18, 92, 10)} />
          </>
        ),
        art: (
          <>
            <path d={HEART} fill="#b0245e" />
            <path
              d="M30 42Q32 30 45 29"
              fill="none"
              stroke="#fff"
              strokeWidth="5.5"
              strokeLinecap="round"
              opacity=".9"
            />
            <path d={sparkle(100, 20, 14)} fill="#ffd0e3" />
            <path d={sparkle(18, 92, 10)} fill="#ffd0e3" />
          </>
        ),
      };
    case 'bubble':
      return {
        shape: <path d={BUBBLE} />,
        art: (
          <>
            <path d={BUBBLE} fill="#ffb6e1" />
            <ScriptText
              text={text ?? 'hi!'}
              cx={60}
              cy={53}
              w={text ? 76 : 44}
              color="#8a1550"
              stroke={3.6}
            />
          </>
        ),
      };
    case 'daisy': {
      const petals = Array.from({ length: 9 }, (_, i) => (
        <ellipse
          key={i}
          cx="60"
          cy="31"
          rx="13"
          ry="22"
          transform={'rotate(' + i * 40 + ' 60 60)'}
        />
      ));
      return {
        shape: <>{petals}</>,
        art: (
          <>
            <g fill="#ffd23f">{petals}</g>
            <circle cx="60" cy="60" r="19" fill="#ff6a2b" />
            <circle cx="53.5" cy="57" r="2.6" fill="#1b1230" />
            <circle cx="66.5" cy="57" r="2.6" fill="#1b1230" />
            <path
              d="M53 65Q60 71 67 65"
              fill="none"
              stroke="#1b1230"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </>
        ),
      };
    }
    case 'camera':
      return {
        shape: (
          <>
            <rect x="12" y="36" width="96" height="66" rx="16" />
            <rect x="38" y="24" width="36" height="20" rx="6" />
          </>
        ),
        art: (
          <>
            <rect x="12" y="36" width="96" height="66" rx="16" fill="#1d1c22" />
            <rect x="38" y="24" width="36" height="20" rx="6" fill="#1d1c22" />
            <circle cx="60" cy="70" r="24" fill="#fff" />
            <circle cx="60" cy="70" r="17" fill="#1d1c22" />
            <circle cx="60" cy="70" r="11" fill="#5b7cff" />
            <circle cx="55" cy="65" r="4" fill="#fff" />
            <rect x="86" y="46" width="12" height="7" rx="3" fill="#ffd23f" />
            <path
              d="M22 50H30"
              stroke="#fff"
              strokeWidth="4"
              strokeLinecap="round"
              opacity=".5"
            />
          </>
        ),
      };
    case 'bolt':
    default:
      return {
        shape: <path d={BOLT} />,
        art: (
          <>
            <path d={BOLT} fill="#ffd23f" />
            <path
              d="M66 20L38 58"
              fill="none"
              stroke="#fff"
              strokeWidth="5"
              strokeLinecap="round"
              opacity=".75"
            />
          </>
        ),
      };
  }
};

function StickerSvg({ kind, text }) {
  const id = 'ssf' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const { shape, art } = stickerArt(kind, text);
  return (
    <svg viewBox="-6 -6 132 132" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={id + 'c'}>{shape}</clipPath>
        <linearGradient id={id + 'g'} x1="0" x2="1" y1="0" y2="0">
          <stop offset=".35" stopColor="#fff" stopOpacity="0" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".65" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="#fff" stroke="#fff" strokeWidth="11" strokeLinejoin="round">
        {shape}
      </g>
      {art}
      <g clipPath={'url(#' + id + 'c)'}>
        <g transform="rotate(20 60 60)">
          <rect
            className="ssf-sheen"
            x="-30"
            y="-30"
            width="180"
            height="180"
            fill={'url(#' + id + 'g)'}
          />
        </g>
      </g>
    </svg>
  );
}

const isExternal = (href) => !!href && /^https?:/.test(href);
const isInternal = (href) => !!href && href.startsWith('/');

/** Renders React Router <Link> for internal routes and hardened <a> for external URLs. */
function FooterLink({ href, children, onNavigate, ...rest }) {
  if (isInternal(href)) {
    return (
      <Link to={href} onClick={onNavigate} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a
      href={href || '#'}
      target={isExternal(href) ? '_blank' : undefined}
      rel={isExternal(href) ? 'noopener noreferrer' : undefined}
      onClick={(e) => {
        if (!href || href === '#') e.preventDefault();
        onNavigate?.();
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

/**
 * Interactive storefront footer featuring scroll-triggered panel entrance,
 * continuous marker-stroke script wordmark, and draggable die-cut stickers.
 */
export default function StickerSlapFooter({
  wordmark = 'smokeyhut',
  homeHref = '/',
  navLabel = 'menu',
  navHref = '/menu',
  chatHref = 'https://wa.me/2348141748281',
  chatLabel = 'chat on whatsapp',
  jobsLabel = 'on the grill',
  jobs = DEFAULT_JOBS,
  officeLabel = 'yaba kitchen',
  address = ['13 McNeil Street,', 'Sabo Yaba, Lagos State'],
  mapLabel = 'Google Maps',
  mapHref = '#',
  contactLabel = 'contact',
  email = 'Smokeyhut04@gmail.com',
  copiedLabel = 'copied, talk soon!',
  note = '*fresh firewood grill daily.',
  socials = DEFAULT_SOCIALS,
  stickers = DEFAULT_STICKERS,
  credits = DEFAULT_CREDITS,
  height = 'min(100svh, 920px)',
  wordmarkMaxHeight = '46svh',
  paper = '#F6F0E6',
  panel = '#C31C1A',
  ink = '#141210',
  cream,
  accent = '#FF7A2F',
  fontSans = "var(--font-body), 'DM Sans', 'Manrope', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  onStickerMove,
  className = '',
}) {
  const rootRef = React.useRef(null);
  const stageRef = React.useRef(null);
  const popRef = React.useRef(null);
  const [seen, setSeen] = React.useState(() => typeof IntersectionObserver === 'undefined');
  const [run, setRun] = React.useState(0);
  const [copied, setCopied] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [moved, setMoved] = React.useState({});
  const [order, setOrder] = React.useState([]);
  const drag = React.useRef(null);

  const word = React.useMemo(() => layoutScript(wordmark), [wordmark]);
  const small = word;
  const pad = STROKE / 2 + 0.6;
  const vbX = -1.4 - pad;
  const vbY = word.top - pad;
  const vbW = Math.max(word.width, 1) + 2.8 + pad * 2 - word.top * SLANT;
  const vbH = word.bottom + pad - vbY;
  const cutH = CUT - vbY;
  const smallVb = [
    -pad - 1,
    small.top - pad,
    Math.max(small.width, 1) + pad * 2 + 2 - small.top * SLANT,
    -small.top + pad * 2 + 1,
  ]
    .map(round)
    .join(' ');

  const spots = React.useMemo(
    () => stickerSpots(word, stickers.length, 3),
    [word, stickers.length]
  );
  const drawDur = clamp(0.7 + word.width / 45, 1.1, 2.6);
  const writeAt = 1.05;
  const toPct = (s) => ({
    x: ((s.x - s.y * SLANT - vbX) / vbW) * 100,
    y: ((s.y - vbY) / vbH) * 100,
  });

  const items = stickers.map((spec, i) => {
    const o = typeof spec === 'string' ? { kind: spec } : spec;
    const spot = spots[i] ?? { x: 0, y: 0, size: 11, rotate: 0, depth: 1 };
    const auto = toPct(spot);
    const home = { x: o.x ?? auto.x, y: o.y ?? auto.y };
    const xf = clamp((home.x / 100) * vbW + vbX, 0, word.width) / Math.max(word.width, 1);
    return {
      i,
      kind: o.kind ?? 'burst',
      node: o.node,
      text: o.text,
      label: o.label ?? LABELS[o.kind ?? 'burst'],
      home,
      at: moved[i] ?? home,
      size: o.size ?? (spot.size / vbW) * 100,
      rotate: o.rotate ?? spot.rotate,
      depth: spot.depth,
      delay: writeAt + drawDur * Math.pow(xf, 0.92) + 0.08,
    };
  });
  const endAt = writeAt + drawDur + word.extra.length * 0.16 + 0.5;

  useStrokeLengths(rootRef, `${wordmark}:${run}`);

  React.useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  React.useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === 'undefined') return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = document.documentElement.clientHeight || r.height;
      const span = Math.min(r.height, vh) || 1;
      const p = clamp((vh - r.top) / span, 0, 1);
      el.style.setProperty('--ssf-sp', (1 - Math.pow(1 - p, 2)).toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  React.useEffect(() => {
    if (!copied) return undefined;
    const id = window.setTimeout(() => setCopied(0), 2200);
    return () => window.clearTimeout(id);
  }, [copied]);

  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!popRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const reduced = () =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const copy = async () => {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopied((c) => c + 1);
    } catch {
      window.location.href = 'mailto:' + email;
    }
  };

  const raise = (i) => setOrder((o) => [...o.filter((k) => k !== i), i]);

  const putAt = (i, p, announce = true) => {
    setMoved((m) => ({ ...m, [i]: p }));
    if (announce) onStickerMove?.(i, round(p.x), round(p.y));
  };

  const wiggle = (el, frames, duration) => {
    if (!reduced()) {
      el?.animate?.(frames, { duration, easing: 'cubic-bezier(.3,1.4,.4,1)' });
    }
  };
  const slapFrames = [
    { transform: 'scale(1.14)' },
    { transform: 'scale(.93,1.04)', offset: 0.4 },
    { transform: 'scale(1.02,.98)', offset: 0.7 },
    { transform: 'none' },
  ];
  const shakeFrames = [
    { transform: 'none' },
    { transform: 'rotate(-14deg) scale(1.1)', offset: 0.3 },
    { transform: 'rotate(9deg)', offset: 0.6 },
    { transform: 'none' },
  ];

  const onDown = (e, i) => {
    if (e.button !== 0 || !stageRef.current) return;
    const r = stageRef.current.getBoundingClientRect();
    const at = items[i].at;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      i,
      id: e.pointerId,
      sx: at.x,
      sy: at.y,
      px: e.clientX,
      py: e.clientY,
      lx: e.clientX,
      t: e.timeStamp || 0,
      tilt: 0,
      w: r.width,
      h: r.height,
      went: false,
    };
    raise(i);
  };

  const onMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    if (!d.went && Math.hypot(dx, dy) < 4) return;
    const host = e.currentTarget.parentElement;
    if (!host) return;
    if (!d.went) host.classList.add('is-drag');
    d.went = true;
    const x = clamp(d.sx + (dx / d.w) * 100, 1, 99);
    const y = clamp(d.sy + (dy / d.h) * 100, -70, 96);
    host.style.left = x + '%';
    host.style.top = y + '%';
    const now = e.timeStamp || d.t + 16;
    const v = (e.clientX - d.lx) / Math.max(1, now - d.t);
    d.tilt = d.tilt * 0.75 + clamp(v * 22, -24, 24) * 0.25;
    d.lx = e.clientX;
    d.t = now;
    host.style.setProperty('--tilt', d.tilt.toFixed(2) + 'deg');
  };

  const onUp = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const host = e.currentTarget.parentElement;
    host?.classList.remove('is-drag');
    host?.style.setProperty('--tilt', '0deg');
    const lift = e.currentTarget.querySelector('.ssf-st-lift');
    if (d.went && host) {
      putAt(d.i, { x: parseFloat(host.style.left), y: parseFloat(host.style.top) });
      wiggle(lift, slapFrames, 420);
    } else {
      wiggle(lift, shakeFrames, 520);
    }
  };

  const goHome = (i, btn) => {
    setMoved((m) => {
      const next = { ...m };
      delete next[i];
      return next;
    });
    onStickerMove?.(i, round(items[i].home.x), round(items[i].home.y));
    wiggle(btn.querySelector('.ssf-st-lift'), slapFrames, 420);
  };

  const onKey = (e, i) => {
    const step = e.shiftKey ? 6 : 2;
    const at = items[i].at;
    const go = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (go[e.key]) {
      e.preventDefault();
      raise(i);
      putAt(i, {
        x: clamp(at.x + go[e.key][0], 1, 99),
        y: clamp(at.y + go[e.key][1], -70, 96),
      });
    } else if (e.key === 'Home' || e.key === 'Escape') {
      e.preventDefault();
      goHome(i, e.currentTarget);
    }
  };

  const replay = () => {
    setMoved({});
    setRun((r) => r + 1);
  };

  const style = {
    '--ssf-paper': paper,
    '--ssf-panel': panel,
    '--ssf-ink': ink,
    '--ssf-cream': cream ?? paper,
    '--ssf-accent': accent,
    '--ssf-sans': fontSans,
    '--ssf-wmh': wordmarkMaxHeight,
    '--ssf-ar': String(round(vbW / cutH)),
    minHeight: height,
  };

  const onPointer = (e) => {
    const el = rootRef.current;
    if (!el || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    el.style.setProperty('--ssf-px', (((e.clientX - r.left) / r.width - 0.5) * 2).toFixed(3));
    el.style.setProperty('--ssf-py', (((e.clientY - r.top) / r.height - 0.5) * 2).toFixed(3));
  };

  const onLeave = () => {
    rootRef.current?.style.setProperty('--ssf-px', '0');
    rootRef.current?.style.setProperty('--ssf-py', '0');
  };

  const cols = [];
  if (jobs.length) {
    const colIdx = cols.length;
    cols.push(
      <div className="ssf-col" key="jobs" style={{ '--c': colIdx }}>
        <h3 className="ssf-tag">{jobsLabel}</h3>
        <ul className="ssf-big">
          {jobs.map((j, i) => (
            <li key={i} className="ssf-line" style={{ '--i': i }}>
              {j.href ? <FooterLink href={j.href}>{j.title}</FooterLink> : <span>{j.title}</span>}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (address.length) {
    const colIdx = cols.length;
    cols.push(
      <div className="ssf-col" key="office" style={{ '--c': colIdx }}>
        <h3 className="ssf-tag">{officeLabel}</h3>
        <address className="ssf-big" style={{ fontStyle: 'normal' }}>
          {address.map((l, i) => (
            <span key={i} className="ssf-line" style={{ '--i': i }}>
              <span>{l}</span>
            </span>
          ))}
        </address>
        {mapLabel && (
          <FooterLink className="ssf-map" href={mapHref}>
            {mapLabel}
            <svg viewBox="0 0 88 8" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path d={SQUIGGLE} data-draw="" />
            </svg>
          </FooterLink>
        )}
      </div>
    );
  }

  if (email || chatHref || socials.length) {
    const colIdx = cols.length;
    cols.push(
      <div className="ssf-col" key="contact" style={{ '--c': colIdx }}>
        <h3 className="ssf-tag">{contactLabel}</h3>
        <ul className="ssf-big">
          {email && (
            <li className="ssf-line" style={{ '--i': 0 }}>
              <button
                type="button"
                className={'ssf-copy' + (copied ? ' is-copied' : '')}
                onClick={copy}
                title="Copy email address"
              >
                <span className="ssf-addr">{email}</span>
                <span className="ssf-done" aria-hidden="true">
                  {copiedLabel}
                </span>
              </button>
            </li>
          )}
          {chatHref && chatLabel && (
            <li className="ssf-line" style={{ '--i': 1 }}>
              <FooterLink href={chatHref}>
                {chatLabel}
                {note && <span className="ssf-ast">*</span>}
              </FooterLink>
            </li>
          )}
        </ul>
        {note && <p className="ssf-note">{note}</p>}
        {socials.length > 0 && (
          <ul className="ssf-socials">
            {socials.map((s, i) => (
              <li key={i}>
                <FooterLink
                  className="ssf-soc"
                  href={s.href}
                  aria-label={s.label ?? s.kind}
                  style={{ '--i': i }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    {ICONS[s.kind]}
                  </svg>
                </FooterLink>
              </li>
            ))}
          </ul>
        )}
        <span className="ssf-sr" role="status">
          {copied ? 'Email address copied' : ''}
        </span>
      </div>
    );
  }

  return (
    <footer
      ref={rootRef}
      className={'ssf' + (seen ? ' is-in' : '') + (className ? ' ' + className : '')}
      style={style}
      onPointerMove={onPointer}
      onPointerLeave={onLeave}
    >
      <style>{CSS}</style>

      <div className="ssf-top">
        {navLabel ? (
          <FooterLink className="ssf-nav" href={navHref}>
            <svg viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
              <path d={starPath(11, 48, 30, 0, 0, 0.3, 7)} fill="currentColor" />
            </svg>
            <span>{navLabel}</span>
          </FooterLink>
        ) : (
          <span />
        )}
        <FooterLink className="ssf-logo" href={homeHref} aria-label={wordmark + ', home'}>
          <svg viewBox={smallVb} aria-hidden="true" focusable="false">
            <path d={small.main + small.extra.join('')} data-draw="" transform="skewX(-9)" />
          </svg>
        </FooterLink>
        {chatHref ? (
          <FooterLink className="ssf-chat" href={chatHref} aria-label={chatLabel || 'Message us'}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="M12 2.6A9.4 9.4 0 0 0 3.9 16.8L2.7 21.3L7.3 20.1A9.4 9.4 0 1 0 12 2.6Z"
                fill="currentColor"
              />
              <path
                d="M8.6 7.6C9.2 7.2 9.7 7.4 10 8L10.6 9.5C10.8 10 10.5 10.4 10.1 10.8C10.8 12.2 11.8 13.2 13.2 13.9C13.6 13.5 14 13.2 14.5 13.4L16 14C16.6 14.3 16.8 14.8 16.4 15.4C15.7 16.4 14.6 16.8 13.4 16.3C10.6 15.2 8.8 13.4 7.7 10.6C7.2 9.4 7.6 8.3 8.6 7.6Z"
                fill="var(--ssf-paper)"
              />
            </svg>
          </FooterLink>
        ) : (
          <span />
        )}
      </div>

      <div className="ssf-panel">
        {cols.length > 0 && (
          <div className="ssf-cols" style={{ '--ssf-n': cols.length }}>
            {cols}
          </div>
        )}

        <div className="ssf-stage">
          <div
            className="ssf-stage-in"
            ref={stageRef}
            style={{ marginBottom: round(-((vbH - cutH) / vbW) * 100) + '%' }}
          >
            <button
              type="button"
              className="ssf-wm-btn"
              onClick={replay}
              aria-label={'Write ' + wordmark + ' again'}
            >
              <svg
                key={run}
                className="ssf-wm"
                viewBox={[vbX, vbY, vbW, vbH].map(round).join(' ')}
                aria-hidden="true"
                focusable="false"
              >
                <g transform="skewX(-9)">
                  <path
                    d={word.main}
                    data-draw=""
                    style={{ '--dur': drawDur + 's', '--at': writeAt + 's' }}
                  />
                  {word.extra.map((d, k) => (
                    <path
                      key={k}
                      d={d}
                      data-draw=""
                      style={{
                        '--dur': '.28s',
                        '--at': round(writeAt + drawDur + k * 0.16) + 's',
                      }}
                    />
                  ))}
                </g>
              </svg>
            </button>

            {items.map((s) => (
              <div
                key={s.i}
                className="ssf-st"
                style={{
                  left: s.at.x + '%',
                  top: s.at.y + '%',
                  width: 'max(' + round(s.size) + 'cqw, 46px)',
                  zIndex: 3 + Math.max(0, order.indexOf(s.i) + 1),
                  '--r': s.rotate + 'deg',
                  '--d': s.depth,
                  '--at': round(s.delay) + 's',
                }}
              >
                <button
                  type="button"
                  className="ssf-st-btn"
                  aria-label={
                    s.label + '. Drag, or use the arrow keys, to move it. Escape puts it back.'
                  }
                  onPointerDown={(e) => onDown(e, s.i)}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  onDoubleClick={(e) => goHome(s.i, e.currentTarget)}
                  onKeyDown={(e) => onKey(e, s.i)}
                >
                  <span key={run} className="ssf-st-slap">
                    <span className="ssf-st-lift">
                      {s.node ?? <StickerSvg kind={s.kind} text={s.text} />}
                    </span>
                  </span>
                </button>
                <span key={'r' + run} className="ssf-ring" aria-hidden="true" />
              </div>
            ))}
          </div>
        </div>

        {credits.length > 0 && (
          <div className="ssf-credits" ref={popRef}>
            {open && (
              <ul className="ssf-pop">
                {credits.map((c, i) => (
                  <li key={i}>
                    <b>{c.role}</b>
                    {c.href ? (
                      <FooterLink href={c.href} onNavigate={() => setOpen(false)}>
                        <strong>{c.name}</strong>
                      </FooterLink>
                    ) : (
                      <strong>{c.name}</strong>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="ssf-pill"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              style={{ '--end': round(endAt) + 's' }}
            >
              credits
            </button>
          </div>
        )}
      </div>
    </footer>
  );
}
