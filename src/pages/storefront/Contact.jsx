import React, { useState } from 'react';
import { ArrowRight, Camera, Clock, MessageCircle, Truck } from 'lucide-react';
import StorefrontPageHero from '../../components/storefront/StorefrontPageHero';
import { useToast } from '../../context/ToastContext';
import { useSEO } from '../../hooks/useSEO';

const CONTACT_EMAIL = 'Smokeyhut04@gmail.com';

const INPUT_CLASS =
  'w-full rounded-[12px] border border-[#E7E5E4] bg-[#FAFAF8] px-4 py-3 font-[family-name:var(--font-body)] text-[14.5px] text-[#141210] placeholder:text-[#A8A29E] focus:bg-white focus:border-[#C31C1A] focus:outline-none focus:ring-2 focus:ring-[#C31C1A]/15 transition-colors';

export default function Contact() {
  useSEO({
    title: 'Contact Us – Smokeyhut Delight',
    description:
      "Get in touch with Smokeyhut Delight. Call, WhatsApp, or visit us at 13 McNeil Street, Yaba, Lagos. We're open Mon–Sat 8am–6pm.",
    path: '/contact',
  });

  const { showToast } = useToast();
  const [form, setForm] = useState({ name: '', phone: '', email: '', subject: 'Order Inquiry', message: '' });

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.message.trim()) {
      showToast('Required fields missing', 'Please enter your name and message', 'error');
      return;
    }

    const body = `Name: ${form.name}\nPhone: ${form.phone || 'N/A'}\nEmail: ${form.email || 'N/A'}\n\nMessage:\n${form.message}`;
    const mailto = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`[Smokeyhut] ${form.subject}`)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailto;
    showToast('Message ready!', 'Your email client will open to send the message.', 'success');
  };

  return (
    <div className="bg-[#FAFAF8]">
      <StorefrontPageHero
        eyebrow="Get In Touch"
        title="We'd Love to "
        accentTitle="Hear From You"
        subtitle="Reach our Sabo Yaba kitchen team for orders, dispatch updates, or event catering."
      />

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 sm:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-8 items-start">
          {/* Left: Elevated Charcoal-Bordered Form Card */}
          <form
            onSubmit={handleSubmit}
            className="rounded-[24px] bg-white border-[3px] border-[#141210] p-6 sm:p-9 shadow-[0_4px_16px_rgba(20,18,16,0.06)] flex flex-col gap-5"
          >
            <h2 className="font-[family-name:var(--font-heading)] font-bold text-[24px] tracking-[-0.02em] text-[#141210] m-0">
              Send Us a Message
            </h2>

            <div>
              <label className="block text-[13px] font-semibold text-[#141210] mb-1.5">Full Name *</label>
              <input
                type="text"
                placeholder="Your name"
                value={form.name}
                onChange={set('name')}
                className={INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-semibold text-[#141210] mb-1.5">Phone Number</label>
                <input
                  type="tel"
                  placeholder="+234 000 0000 000"
                  value={form.phone}
                  onChange={set('phone')}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-[#141210] mb-1.5">Email</label>
                <input
                  type="email"
                  placeholder="your@email.com"
                  value={form.email}
                  onChange={set('email')}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-[#141210] mb-1.5">Subject</label>
              <select value={form.subject} onChange={set('subject')} className={`${INPUT_CLASS} cursor-pointer`}>
                <option>Order Inquiry</option>
                <option>Delivery Issue</option>
                <option>Feedback</option>
                <option>Partnership</option>
                <option>Other</option>
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-[#141210] mb-1.5">Message *</label>
              <textarea
                rows={4}
                placeholder="Tell us how we can help…"
                value={form.message}
                onChange={set('message')}
                className={`${INPUT_CLASS} resize-y min-h-[120px]`}
              />
            </div>

            <button
              type="submit"
              className="smh-btn-micro w-full h-[50px] px-6 rounded-[12px] bg-[#C31C1A] text-white font-semibold text-[15px] border-0 cursor-pointer inline-flex items-center justify-center gap-2 hover:bg-[#a81716]"
            >
              <span>Send Message</span>
              <ArrowRight size={17} className="smh-arrow-right" aria-hidden="true" />
            </button>
          </form>

          {/* Right: Smokeyhut Contact Info & Direct WhatsApp Support */}
          <div className="flex flex-col gap-4">
            <div className="smh-card-lift rounded-[18px] bg-white border-2 border-[#141210]/15 p-5 flex items-start gap-4">
              <span className="w-11 h-11 rounded-[12px] bg-[#FFF0EE] border border-[#F8B4B3] inline-flex items-center justify-center shrink-0">
                <img
                  src="/figma-hero/location-pin.svg"
                  alt=""
                  width="20"
                  height="20"
                  aria-hidden="true"
                  className="w-5 h-5 block"
                />
              </span>
              <div>
                <h3 className="font-[family-name:var(--font-heading)] font-bold text-[17px] text-[#141210] m-0">
                  Lagos Mainland Hub
                </h3>
                <p className="font-[family-name:var(--font-body)] text-[14px] leading-[1.6] text-[#57534E] mt-1 mb-0">
                  13 McNeil Street, Sabo Yaba, Lagos
                  <br />
                  Pickup available during opening hours
                </p>
              </div>
            </div>

            <div className="smh-card-lift rounded-[18px] bg-white border-2 border-[#141210]/15 p-5 flex items-start gap-4">
              <span className="w-11 h-11 rounded-[12px] bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] inline-flex items-center justify-center shrink-0">
                <Clock size={20} aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-[family-name:var(--font-heading)] font-bold text-[17px] text-[#141210] m-0">
                  Opening Hours
                </h3>
                <p className="font-[family-name:var(--font-body)] text-[14px] leading-[1.6] text-[#57534E] mt-1 mb-0">
                  Mon – Sat: 8:00 AM – 6:00 PM
                  <br />
                  Sunday: 10:00 AM – 5:00 PM
                </p>
              </div>
            </div>

            <div className="smh-card-lift rounded-[18px] bg-white border-2 border-[#141210]/15 p-5 flex items-start gap-4">
              <span className="w-11 h-11 rounded-[12px] bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] inline-flex items-center justify-center shrink-0">
                <Camera size={20} aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-[family-name:var(--font-heading)] font-bold text-[17px] text-[#141210] m-0">
                  Instagram
                </h3>
                <p className="font-[family-name:var(--font-body)] text-[14px] leading-[1.6] text-[#57534E] mt-1 mb-0">
                  <a
                    href="https://www.instagram.com/smokeyhut_delight/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#C31C1A] font-bold no-underline hover:underline"
                  >
                    @smokeyhut_delight
                  </a>
                  <br />
                  57,000+ followers
                </p>
              </div>
            </div>

            <div className="smh-card-lift rounded-[18px] bg-white border-2 border-[#141210]/15 p-5 flex items-start gap-4">
              <span className="w-11 h-11 rounded-[12px] bg-[#FFF0EE] border border-[#F8B4B3] text-[#C31C1A] inline-flex items-center justify-center shrink-0">
                <Truck size={20} aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-[family-name:var(--font-heading)] font-bold text-[17px] text-[#141210] m-0">
                  Delivery Info
                </h3>
                <p className="font-[family-name:var(--font-body)] text-[14px] leading-[1.6] text-[#57534E] mt-1 mb-0">
                  First dispatch: 10:30 AM daily
                  <br />
                  Delivery: 4–5 hours (location dependent)
                </p>
              </div>
            </div>

            {/* Direct WhatsApp Concierge Card */}
            <div className="rounded-[20px] bg-[#141210] text-white p-6 flex flex-col gap-3.5 shadow-[var(--elev-8)]">
              <div className="font-[family-name:var(--font-heading)] font-bold text-[19px]">
                Need an instant reply?
              </div>
              <p className="text-[14px] leading-[1.55] text-white/75 m-0">
                Message our kitchen desk directly on WhatsApp for order status, address updates, or bulk catering.
              </p>
              <a
                href="https://wa.me/2348141748281"
                target="_blank"
                rel="noopener noreferrer"
                className="smh-btn-micro h-[48px] px-5 rounded-[12px] bg-[#25D366] text-white font-semibold text-[14.5px] no-underline inline-flex items-center justify-center gap-2 hover:bg-[#1DA851]"
              >
                <MessageCircle size={17} aria-hidden="true" />
                <span>Chat on WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
