import { describe, it, expect } from 'vitest';
import { buildOrderPushPayload, normalizePhoneForPush } from './webpush.ts';

describe('normalizePhoneForPush', () => {
  it('normalizes +234, 234, and 10-digit Nigerian numbers to 11-digit local format', () => {
    expect(normalizePhoneForPush('+234 801 234 5678')).toEqual({
      normalized: '08012345678',
      last10: '8012345678',
    });
    expect(normalizePhoneForPush('2348012345678')).toEqual({
      normalized: '08012345678',
      last10: '8012345678',
    });
    expect(normalizePhoneForPush('8012345678')).toEqual({
      normalized: '08012345678',
      last10: '8012345678',
    });
  });
});

describe('buildOrderPushPayload', () => {
  it('formats payment confirmed notification', () => {
    const payload = buildOrderPushPayload(
      { id: 'SHD-1001', payment_status: 'paid' },
      { payment_status: 'pending' }
    );
    expect(payload).toMatchObject({
      title: 'Payment confirmed for SHD-1001',
      orderId: 'SHD-1001',
      url: '/orders/SHD-1001',
      tag: 'order-SHD-1001',
    });
  });

  it('formats rider assigned / in-transit notification with rider name', () => {
    const payload = buildOrderPushPayload(
      { id: 'SHD-1002', delivery_status: 'in_transit', rider_name: 'Tunde' },
      { delivery_status: 'pending', rider_name: null }
    );
    expect(payload).toMatchObject({
      title: 'Order SHD-1002 is on the way!',
      body: 'Rider Tunde picked up your order and is heading to you.',
      url: '/orders/SHD-1002',
    });
  });

  it('formats arrived notification', () => {
    const payload = buildOrderPushPayload(
      { id: 'SHD-1003A', delivery_status: 'arrived', rider_name: 'Tunde' },
      { delivery_status: 'in_transit', rider_name: 'Tunde' }
    );
    expect(payload).toMatchObject({
      title: 'Order SHD-1003A has arrived!',
      body: 'Rider Tunde has arrived with your Smokeyhut order.',
      url: '/orders/SHD-1003A',
    });
  });

  it('formats delivered notification', () => {
    const payload = buildOrderPushPayload(
      { id: 'SHD-1003', status: 'delivered', delivered_at: '2026-11-19T10:00:00Z' },
      { status: 'in_transit', delivered_at: null }
    );
    expect(payload?.title).toBe('Order SHD-1003 delivered!');
  });

  it('returns null when no customer-facing lifecycle field changed', () => {
    const payload = buildOrderPushPayload(
      { id: 'SHD-1004', status: 'processing', payment_status: 'paid' },
      { status: 'processing', payment_status: 'paid' }
    );
    expect(payload).toBeNull();
  });

  it('formats External Third Party awaiting collection notification', () => {
    const payload = buildOrderPushPayload(
      {
        id: 'SHD-1005',
        rider_type: 'external_third_party',
        external_rider_status: 'awaiting_collection',
        rider_name: 'External Third Party (Awaiting Rider)',
      },
      { rider_type: 'internal', rider_name: null }
    );
    expect(payload).toMatchObject({
      title: 'Order SHD-1005 ready for your rider',
      body: 'Your order is ready at Smokey Hut for your dispatch rider to collect.',
      orderId: 'SHD-1005',
      url: '/orders/SHD-1005',
    });
  });

  it('formats External Third Party collected notification', () => {
    const payload = buildOrderPushPayload(
      {
        id: 'SHD-1005',
        status: 'delivered',
        rider_type: 'external_third_party',
        external_rider_status: 'collected',
        delivered_at: '2026-12-01T15:00:00Z',
      },
      {
        status: 'processing',
        rider_type: 'external_third_party',
        external_rider_status: 'awaiting_collection',
        delivered_at: null,
      }
    );
    expect(payload).toMatchObject({
      title: 'Order SHD-1005 collected!',
      body: 'Your order has been handed over to your dispatch rider.',
      orderId: 'SHD-1005',
    });
  });
});
