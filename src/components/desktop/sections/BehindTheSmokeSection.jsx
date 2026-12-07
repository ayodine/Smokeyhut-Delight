import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const STORY_CARDS = [
  {
    id: 'story',
    title: 'REAL FIREWOOD, ZERO SHORTCUTS',
    excerpt:
      'Every guineafowl is seasoned in house and grilled fresh over open hardwood every morning in Sabo Yaba. Never frozen or reheated.',
    image: '/product-images/1783775472605-mafzo2vvcg.jpeg',
    to: '/about',
    cta: 'Read Our Story',
  },
  {
    id: 'rules',
    title: 'HOW ORDERING & DISPATCH WORKS',
    excerpt:
      'First batch orders close at 10:00 AM for 10:30 AM dispatch, with delivery windows between 4 and 5 hours across Lagos.',
    image: '/HERO.png',
    to: '/store-rules',
    cta: 'Read Store Rules',
  },
  {
    id: 'pickup',
    title: 'VISIT US AT 13 MCNEIL STREET, SABO YABA',
    excerpt:
      'Prefer to pick up hot straight off the grill? Visit our Yaba hub Mon to Sat from 8:00 AM to 6:00 PM or Sun 10:00 AM to 5:00 PM.',
    image: '/shop_front.png',
    to: '/contact',
    cta: 'Get Store Details',
  },
];

export default function BehindTheSmokeSection() {
  return (
    <section className="bg-white pt-6 pb-24">
      <div className="max-w-[1200px] mx-auto px-6">
        <div className="mb-10">
          <h2 className="font-[family-name:var(--font-heading)] font-extrabold text-[clamp(2.4rem,3.8vw,3.3rem)] leading-[1.1] tracking-[-0.03em] text-[#141210] m-0">
            Behind the Smoke
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {STORY_CARDS.map((story) => (
            <article
              key={story.id}
              className="group smh-card-lift rounded-[16px] bg-white border-[3px] border-[#141210] overflow-hidden flex flex-col shadow-[0_2px_10px_rgba(20,18,16,0.06)]"
            >
              <div className="h-[200px] bg-[#FAFAF8] overflow-hidden border-b-[3px] border-[#141210]">
                <img
                  src={story.image}
                  alt={story.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              </div>

              <div className="p-5 bg-white flex-1 flex flex-col justify-between text-center min-h-[240px]">
                <div>
                  <h3 className="font-[family-name:var(--font-heading)] font-bold text-[14px] leading-[20px] uppercase tracking-[0.04em] text-[#141210] m-0 pb-3.5">
                    {story.title}
                  </h3>
                  <p className="font-[family-name:var(--font-body)] font-medium text-[16.5px] leading-[1.45] text-[#141210] m-0 line-clamp-3">
                    {story.excerpt}
                  </p>
                </div>

                <div className="pt-5">
                  <Link
                    to={story.to}
                    className="smh-btn-micro w-full py-3 px-6 rounded-[10px] bg-[#C31C1A]/[0.08] text-[#C31C1A] font-semibold text-[15.5px] leading-[24px] no-underline inline-flex items-center justify-center gap-2 hover:bg-[#C31C1A] hover:text-white"
                  >
                    <span>{story.cta}</span>
                    <ArrowRight size={15} className="smh-arrow-right" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
