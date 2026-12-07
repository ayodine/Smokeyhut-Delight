/* eslint-disable react-refresh/only-export-components */
import React from 'react';
import SlitTypeFaq from '../../ui/SlitTypeFaq';
import { faqs } from '../../../data/mockData';

export const SMOKEYHUT_FAQ_ITEMS = faqs.map((faq) => ({
  question: faq.q,
  answer: faq.a,
}));

export const SMOKEYHUT_FAQ_PROPS = {
  items: SMOKEYHUT_FAQ_ITEMS,
  headline: 'Before you\norder',
  slit: 0.38,
  intro:
    'Real firewood-grilled guineafowl, fresh daily in Sabo Yaba. Here is everything to know about ordering, Lagos delivery windows, pickup, and freshness.',
  theme: 'light',
  palette: {
    paper: '#FAFAF8',
    ink: '#141210',
    accent: '#C31C1A',
    onInk: '#FFFFFF',
    onAccent: '#FFFFFF',
  },
  displayFont: 'var(--font-heading)',
  textFont: 'var(--font-body)',
  idPrefix: 'faq-',
  defaultOpen: 0,
  search: true,
  searchLabel: 'Search the answers',
  contact: {
    prompt: 'Still have a question?',
    label: 'Chat on WhatsApp',
    href: 'https://wa.me/2348141748281',
  },
  copyLinks: false,
  syncHash: false,
};

export default function FaqMasterDetailSection() {
  return (
    <div id="faqs" className="smh-nb-faq scroll-mt-24 border-t-[3px] border-[#141210]">
      <SlitTypeFaq {...SMOKEYHUT_FAQ_PROPS} />
    </div>
  );
}
