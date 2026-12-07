import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import ScheduledOrderConfirmModal from './ScheduledOrderConfirmModal';
import CheckoutDisclaimerModal from './CheckoutDisclaimerModal';

describe('ScheduledOrderConfirmModal & CheckoutDisclaimerModal', () => {
  it('renders nothing when closed', () => {
    const html = renderToString(
      <ScheduledOrderConfirmModal
        isOpen={false}
        scheduleDate="2026-12-03"
        onProceed={vi.fn()}
        onSwitchToToday={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(html).toBe('');
  });

  it('renders bottom-anchored sheet with 2 side-by-side buttons and no dashes when eligible for today', () => {
    const html = renderToString(
      <ScheduledOrderConfirmModal
        isOpen
        scheduleDate="2026-12-04"
        isPickup={false}
        canSwitchToSameDay
        onProceed={vi.fn()}
        onSwitchToToday={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(html).toContain('items-end justify-center');
    expect(html).toContain('rounded-t-[24px]');
    expect(html).toContain('Scheduled delivery');
    expect(html).toContain('Fri, Dec 4, 2026');
    expect(html).toContain('Not for today');
    expect(html).toContain('Deliver today');
    expect(html).toContain('Proceed');
    expect(html).not.toContain('—');
  });

  it('shows Cancel + Proceed and lock reason when delivery today is unavailable', () => {
    const html = renderToString(
      <ScheduledOrderConfirmModal
        isOpen
        scheduleDate="2026-12-04"
        isPickup={false}
        canSwitchToSameDay={false}
        lockedReason="today's 3:00 PM cutoff has passed"
        onProceed={vi.fn()}
        onSwitchToToday={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(html).toContain('Cancel');
    expect(html).toContain('Proceed');
    expect(html).toContain('cutoff has passed');
    expect(html).not.toContain('Deliver today');
  });

  it('renders CheckoutDisclaimerModal as a concise bottom-anchored sheet without dashes', () => {
    const html = renderToString(
      <CheckoutDisclaimerModal
        isOpen
        onAgree={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(html).toContain('items-end justify-center');
    expect(html).toContain('rounded-t-[24px]');
    expect(html).toContain('Before you order');
    expect(html).toContain('I understand');
    expect(html).not.toContain('–');
    expect(html).not.toContain('—');
  });
});
