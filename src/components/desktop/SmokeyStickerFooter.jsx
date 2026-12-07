import React from 'react';
import StickerSlapFooter from './StickerSlapFooter';

const WHITE_DIE_CUT_SHADOW =
  'drop-shadow(2px 0 0 #fff) drop-shadow(-2px 0 0 #fff) drop-shadow(0 2px 0 #fff) drop-shadow(0 -2px 0 #fff) drop-shadow(1.5px 1.5px 0 #fff) drop-shadow(-1.5px -1.5px 0 #fff) drop-shadow(1.5px -1.5px 0 #fff) drop-shadow(-1.5px 1.5px 0 #fff)';

function DieCutImg({ src }) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      style={{ filter: WHITE_DIE_CUT_SHADOW }}
    />
  );
}

function DieCutLogoBadge() {
  return (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: '100%',
        aspectRatio: '1',
        borderRadius: '50%',
        background: '#FFF8F3',
        border: '4px solid #fff',
        padding: '16%',
      }}
    >
      <img src="/logo.svg" alt="" draggable={false} decoding="async" />
    </span>
  );
}

const SMOKEY_JOBS = [
  { title: 'guinea fowl', href: '/menu?category=guineafowl' },
  { title: 'smoky rice bowls', href: '/menu?category=foods' },
  { title: 'combo packs', href: '/menu?category=combo' },
  { title: 'track your order', href: '/orders' },
];

const SMOKEY_ADDRESS = ['13 McNeil Street,', 'Sabo Yaba, Lagos State'];

const SMOKEY_SOCIALS = [
  {
    kind: 'instagram',
    href: 'https://www.instagram.com/smokeyhut_delight/',
    label: 'Instagram @smokeyhut_delight',
  },
  {
    kind: 'whatsapp',
    href: 'https://wa.me/2348141748281',
    label: 'WhatsApp Order Support',
  },
];

const SMOKEY_STICKERS = [
  { kind: 'burst', text: 'hot!', label: 'Hot off the grill sticker' },
  {
    label: 'Firewood grilled guinea fowl sticker',
    node: <DieCutImg src="/figma-accordion/guineafowl.png" />,
  },
  { kind: 'daisy', label: 'Sunny daisy sticker' },
  {
    label: 'Smoky rice bowl sticker',
    node: <DieCutImg src="/figma-accordion/smokey-rice.png" />,
  },
  { kind: 'bubble', text: 'yum!', label: 'Yum speech bubble sticker' },
  {
    label: 'Smokeyhut Delight emblem sticker',
    node: <DieCutLogoBadge />,
  },
];

const SMOKEY_CREDITS = [
  { role: 'our story', name: 'About Smokeyhut Delight', href: '/about' },
  { role: 'help & info', name: 'FAQs & Answers', href: '/faq' },
  { role: 'store info', name: 'Store Rules', href: '/store-rules' },
  { role: 'policies', name: 'Privacy & Refund Policy', href: '/privacy' },
  { role: 'crafted in lagos', name: `© ${new Date().getFullYear()} Smokeyhut Delight` },
];

/** Smokeyhut Delight homepage desktop wrapper around StickerSlapFooter. */
export default function SmokeyStickerFooter() {
  return (
    <StickerSlapFooter
      wordmark="smokeyhut"
      homeHref="/"
      navLabel="menu"
      navHref="/menu"
      chatHref="https://wa.me/2348141748281"
      chatLabel="chat on whatsapp"
      jobsLabel="on the grill"
      jobs={SMOKEY_JOBS}
      officeLabel="yaba kitchen"
      address={SMOKEY_ADDRESS}
      mapLabel="Google Maps"
      mapHref="https://www.google.com/maps/search/?api=1&query=13+McNeil+Street,+Sabo+Yaba,+Lagos+State"
      contactLabel="contact"
      email="Smokeyhut04@gmail.com"
      copiedLabel="copied, talk soon!"
      note="*fresh firewood grill daily · mon–sat 8am–6pm, sun 10am–5pm."
      socials={SMOKEY_SOCIALS}
      stickers={SMOKEY_STICKERS}
      credits={SMOKEY_CREDITS}
      paper="#F6F0E6"
      panel="#C31C1A"
      ink="#141210"
      cream="#FFF8F3"
      accent="#FF7A2F"
      height="min(100svh, 920px)"
      wordmarkMaxHeight="46svh"
    />
  );
}
