import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SplashOverlay, { SPLASH_DURATION_MS } from './SplashOverlay';

describe('SplashOverlay (Red Flappy Guinea Fowl & Lagos Monuments)', () => {
  it('renders nothing when visible is false', () => {
    const html = renderToStaticMarkup(<SplashOverlay visible={false} />);
    expect(html).toBe('');
  });

  it('uses a shorter crisp splash duration (<= 1600ms)', () => {
    expect(SPLASH_DURATION_MS).toBeGreaterThan(0);
    expect(SPLASH_DURATION_MS).toBeLessThanOrEqual(1600);
  });

  it('renders pixelated guinea fowl, red flappy poles, and Lagos monuments with zero green colors', () => {
    const html = renderToStaticMarkup(<SplashOverlay visible={true} />);

    expect(html).toContain('data-testid="pixel-guinea-fowl"');
    expect(html).toContain('shape-rendering="crispEdges"');
    expect(html).toContain('data-testid="red-flappy-poles"');
    expect(html).toContain('data-testid="lagos-monuments-backdrop"');
    expect(html).toContain('data-testid="monument-eyo"');
    expect(html).toContain('data-testid="monument-tbs"');
    expect(html).toContain('data-testid="monument-lekki-bridge"');
    expect(html).toContain('data-testid="monument-national-theatre"');
    expect(html).toContain('Lagos&#x27;s Finest Firewood Grilled Guineafowl');

    // Guardrail: ensure zero green hexes in the splash artwork
    expect(html.toLowerCase()).not.toContain('#16a34a');
    expect(html.toLowerCase()).not.toContain('#22c55e');
    expect(html.toLowerCase()).not.toContain('#4d8b31');
  });
});
