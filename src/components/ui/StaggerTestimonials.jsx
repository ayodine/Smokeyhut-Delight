import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';

const SMOKEYHUT_TESTIMONIALS = [
  {
    tempId: 0,
    testimonial:
      'Ordered two whole firewood-grilled guineafowl for Friday dinner in Surulere—arrived piping hot and smoky to the bone.',
    by: 'Babatunde K., Surulere',
    imgSrc: '/product-images/1776179277782-m3d223y3j9e.jpeg',
  },
  {
    tempId: 1,
    testimonial:
      'Authentic palm wine paired with peppered guineafowl from Smokeyhut Delight is unmatched anywhere in Lekki Phase 1.',
    by: 'Chioma N., Lekki Phase 1',
    imgSrc: '/product-images/1776179352839-qzfl1hxj0i.jpeg',
  },
  {
    tempId: 2,
    testimonial:
      'Walked into 13 McNeil Street in Sabo Yaba for pickup and my order was packed fresh right off the open flame.',
    by: 'Damilola F., Sabo Yaba',
    imgSrc: '/shop_front.png',
  },
  {
    tempId: 3,
    testimonial:
      'Delivery always arrives warm and neatly sealed in Ikeja GRA. Easily the most consistent grilled food in Lagos.',
    by: 'Fatimah U., Ikeja GRA',
    imgSrc: '/product-images/1783775498509-smgx4cr1gq8.jpeg',
  },
  {
    tempId: 4,
    testimonial:
      'Placed a morning first-batch order for Ikoyi hosting and the guineafowl rice bowls vanished before noon.',
    by: 'Tunde A., Ikoyi',
    imgSrc: '/product-images/1783775472605-mafzo2vvcg.jpeg',
  },
  {
    tempId: 5,
    testimonial:
      'Zero frozen reheating—you can taste the real hardwood char and house pepper spice in every bite.',
    by: 'Nkechi E., Gbagada',
    imgSrc: '/product-images/1776179186814-74j0lul2jqq.jpeg',
  },
  {
    tempId: 6,
    testimonial:
      'The smokiness is unreal. Whole guineafowl, Smokey Rice, and chilled zobo have become a weekly staple at home in Victoria Island.',
    by: 'Adaeze O., Victoria Island',
    imgSrc: '/product-images/1776179169236-n5mzd2qbl3a.jpeg',
  },
  {
    tempId: 7,
    testimonial:
      'The Combo Packs take all the guesswork out of weekend family lunch in Magodo. Generous portions every single time.',
    by: 'Segun M., Magodo',
    imgSrc: '/product-images/1776179222910-ycs79bt29dq.jpeg',
  },
  {
    tempId: 8,
    testimonial:
      'Added extra gifting packaging for my parents in Maryland and the presentation was spotless when the rider arrived.',
    by: 'Zainab B., Maryland',
    imgSrc: '/product-images/1776179295381-ov70sr60tpk.jpeg',
  },
  {
    tempId: 9,
    testimonial:
      'Freshly spiced kilishi, smoky gizzard, and cold pineapple zobo together—best comfort spread in Ogudu.',
    by: 'Chinedu I., Ogudu',
    imgSrc: '/product-images/1776179322086-c8l19fpxx8a.jpeg',
  },
  {
    tempId: 10,
    testimonial:
      'Even all the way in Festac, same-day dispatch came right inside the promised window and still steaming warm.',
    by: 'Bisola T., Festac',
    imgSrc: '/product-images/1776179408096-oeblpqytno.jpeg',
  },
  {
    tempId: 11,
    testimonial:
      'Hosted friends around Chevron and nobody believed firewood guineafowl could arrive this juicy across the Lagoon.',
    by: 'Kolawole S., Chevron / Ajah',
    imgSrc: '/product-images/1776179447534-xqph6alu9d.jpeg',
  },
];

function TestimonialCard({ position, testimonial, handleMove, cardSize }) {
  const isCenter = position === 0;
  const authorName = testimonial.by.split(',')[0];

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Read testimonial from ${testimonial.by}`}
      onClick={() => handleMove(position)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleMove(position);
        }
      }}
      className={`absolute left-1/2 top-1/2 cursor-pointer rounded-[28px] border-[3px] p-7 sm:p-8 transition-all duration-500 ease-in-out motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFEFE9] ${
        isCenter
          ? 'z-10 bg-[#C31C1A] text-white border-[#141210]'
          : 'z-0 bg-[#FFF8F5] text-[#292524] border-[#E7E5E4] hover:border-[#141210]'
      }`}
      style={{
        width: cardSize,
        height: cardSize,
        transform: `
          translate(-50%, -50%)
          translateX(${(cardSize / 1.5) * position}px)
          translateY(${isCenter ? -65 : position % 2 ? 15 : -15}px)
          rotate(${isCenter ? 0 : position % 2 ? 2.5 : -2.5}deg)
        `,
        boxShadow: isCenter
          ? '0 20px 50px rgba(195, 28, 26, 0.30)'
          : '0 12px 32px rgba(0, 0, 0, 0.28)',
      }}
    >
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <img
          src={testimonial.imgSrc}
          alt={authorName}
          className={`h-14 w-14 rounded-[14px] bg-[#292524]/10 object-cover object-center border-[3px] shadow-md ${
            isCenter ? 'border-white/25' : 'border-[#141210]'
          }`}
        />
        <div
          className={`inline-flex items-center gap-0.5 ${
            isCenter ? 'text-[#FFEFE9]' : 'text-[#C31C1A]'
          }`}
          aria-hidden="true"
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <Star key={i} size={12} fill="currentColor" stroke="currentColor" />
          ))}
        </div>
      </div>

      <h3
        className={`font-[family-name:var(--font-heading)] text-[16.5px] sm:text-[19px] font-bold leading-[1.35] tracking-[-0.015em] m-0 ${
          isCenter ? 'text-white' : 'text-[#292524]'
        }`}
      >
        &ldquo;{testimonial.testimonial}&rdquo;
      </h3>

      <p
        className={`font-[family-name:var(--font-body)] absolute bottom-7 left-7 right-7 m-0 text-[13.5px] font-medium italic ${
          isCenter ? 'text-[#FFEFE9]/90' : 'text-[#78716C]'
        }`}
      >
        &mdash; {testimonial.by}
      </p>
    </div>
  );
}

export function StaggerTestimonials() {
  const [cardSize, setCardSize] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches ? 365 : 290
  );
  const [testimonialsList, setTestimonialsList] = useState(SMOKEYHUT_TESTIMONIALS);
  const nextIdRef = useRef(100);

  const handleMove = (steps) => {
    if (!steps) return;
    setTestimonialsList((prev) => {
      const next = [...prev];
      if (steps > 0) {
        for (let i = steps; i > 0; i--) {
          const item = next.shift();
          if (!item) return prev;
          next.push({ ...item, tempId: nextIdRef.current++ });
        }
      } else {
        for (let i = steps; i < 0; i++) {
          const item = next.pop();
          if (!item) return prev;
          next.unshift({ ...item, tempId: nextIdRef.current++ });
        }
      }
      return next;
    });
  };

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const updateSize = () => setCardSize(mq.matches ? 365 : 290);
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  return (
    <div
      className="relative w-full overflow-hidden bg-transparent"
      style={{ height: 600 }}
      role="region"
      aria-label="Customer testimonials"
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleMove(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleMove(1);
        }
      }}
    >
      {testimonialsList.map((testimonial, index) => {
        const position =
          testimonialsList.length % 2
            ? index - (testimonialsList.length + 1) / 2
            : index - testimonialsList.length / 2;
        return (
          <TestimonialCard
            key={testimonial.tempId}
            testimonial={testimonial}
            handleMove={handleMove}
            position={position}
            cardSize={cardSize}
          />
        );
      })}

      <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 gap-2">
        <button
          type="button"
          onClick={() => handleMove(-1)}
          className="smh-btn-micro flex h-14 w-14 items-center justify-center rounded-[16px] bg-[#1E1A17] border-2 border-white/20 text-white hover:bg-[#C31C1A] hover:border-[#C31C1A] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFEFE9] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141210]"
          aria-label="Previous testimonial"
        >
          <ChevronLeft size={24} className="smh-arrow-left" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => handleMove(1)}
          className="smh-btn-micro flex h-14 w-14 items-center justify-center rounded-[16px] bg-[#1E1A17] border-2 border-white/20 text-white hover:bg-[#C31C1A] hover:border-[#C31C1A] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFEFE9] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141210]"
          aria-label="Next testimonial"
        >
          <ChevronRight size={24} className="smh-arrow-right" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export default StaggerTestimonials;
