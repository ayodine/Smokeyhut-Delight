import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import CutoffClosedSheet from './CutoffClosedSheet';

describe('CutoffClosedSheet', () => {
  it('renders nothing when closed', () => {
    const html = renderToString(
      <CutoffClosedSheet
        isOpen={false}
        items={[{ id: '1', name: 'Buka Rice Combo', same_day_cutoff: '00:00' }]}
        onClose={vi.fn()}
        onProceedNextDay={vi.fn()}
        onRemoveAffectedItems={vi.fn()}
      />
    );
    expect(html).toBe('');
  });

  it('renders header, divider, clock icon, and single-item scheduling/removal CTAs', () => {
    const html = renderToString(
      <CutoffClosedSheet
        isOpen
        items={[{ id: '1', name: 'Buka Rice Combo', same_day_cutoff: '00:00' }]}
        onClose={vi.fn()}
        onProceedNextDay={vi.fn()}
        onRemoveAffectedItems={vi.fn()}
      />
    );

    expect(html).toContain('Same-day cutoff');
    expect(html).toContain('<hr');
    expect(html).toContain('lucide-clock');
    expect(html).toContain('Buka Rice Combo is not available today');
    expect(html).toContain('Schedule for tomorrow or another day');
    expect(html).toContain('Remove affected item');
    expect(html).not.toContain('Remove affected items');
  });

  it('renders plural summary, affected names list, and plural remove CTA when multiple items passed cutoff', () => {
    const html = renderToString(
      <CutoffClosedSheet
        isOpen
        items={[
          { id: '1', name: 'Buka Rice Combo', same_day_cutoff: '00:00' },
          { id: '2', name: 'Jollof Rice Bowl', same_day_cutoff: '00:00' },
        ]}
        onClose={vi.fn()}
        onProceedNextDay={vi.fn()}
        onRemoveAffectedItems={vi.fn()}
      />
    );

    expect(html).toContain('2 items are not available today');
    expect(html).toContain('Affected: Buka Rice Combo, Jollof Rice Bowl');
    expect(html).toContain('Remove affected items');
  });

  it('falls back to Browse open items when onRemoveAffectedItems is omitted and onBrowseMenu is passed', () => {
    const html = renderToString(
      <CutoffClosedSheet
        isOpen
        items={[{ id: '1', name: 'Buka Rice Combo', same_day_cutoff: '00:00' }]}
        onClose={vi.fn()}
        onProceedNextDay={vi.fn()}
        onBrowseMenu={vi.fn()}
      />
    );

    expect(html).toContain('Schedule for tomorrow or another day');
    expect(html).toContain('Browse open items');
    expect(html).not.toContain('Remove affected item</button>');
  });

  it('renders mixed-cart warning and same-day removal CTA when cart also contains same-day items', () => {
    const html = renderToString(
      <CutoffClosedSheet
        isOpen
        items={[{ id: '72', name: 'BUKA RICE COMBO', same_day_cutoff: '00:00' }]}
        hasSameDayItems
        onClose={vi.fn()}
        onProceedNextDay={vi.fn()}
        onRemoveAffectedItems={vi.fn()}
      />
    );

    expect(html).toContain('Same-day cutoff (Mixed Cart)');
    expect(html).toContain('schedule your entire mixed cart for tomorrow');
    expect(html).toContain('Schedule entire cart for tomorrow');
    expect(html).toContain('Remove item &amp; deliver others today');
  });
});
