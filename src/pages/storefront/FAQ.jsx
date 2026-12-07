import React from 'react';
import MobilePageBackHeader from '../../components/MobilePageBackHeader';
import SlitTypeFaq from '../../components/ui/SlitTypeFaq';
import { SMOKEYHUT_FAQ_PROPS } from '../../components/desktop/sections/FaqMasterDetailSection';
import { useSEO } from '../../hooks/useSEO';

export default function FAQ() {
  useSEO({
    title: 'FAQ – Frequently Asked Questions',
    description:
      'Got questions about ordering, delivery, or our food? Find answers to the most common questions about Smokeyhut Delight here.',
    path: '/faq',
  });

  return (
    <>
      <MobilePageBackHeader title="FAQ" />
      <SlitTypeFaq {...SMOKEYHUT_FAQ_PROPS} idPrefix="faq-page-" />
    </>
  );
}
