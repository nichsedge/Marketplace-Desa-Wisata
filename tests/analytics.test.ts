import { describe, expect, it } from 'bun:test';
import { calculateAnalyticsStats, getStoredEvents } from '../src/utils/analytics';
import { INITIAL_ORDERS, INITIAL_PRODUCTS, INITIAL_VILLAGES, MOCK_PICS } from '../src/data/mockData';
import { InteractionEvent, Order } from '../src/types';

describe('Admin Dashboard Analytics & Data Validity', () => {
  it('should not seed dummy analytics events or dummy orders by default', () => {
    expect(getStoredEvents()).toEqual([]);
    expect(INITIAL_ORDERS).toEqual([]);
  });

  it('should link every PIC admin account in MOCK_PICS to a valid active village', () => {
    const activeVillageIds = new Set(INITIAL_VILLAGES.map(v => v.id));
    for (const pic of MOCK_PICS) {
      expect(pic.picVillageId).toBeDefined();
      expect(activeVillageIds.has(pic.picVillageId!)).toBe(true);
    }
  });

  it('should scope analytics stats strictly by villageId without cross-village leakage', () => {
    const prodSunten = INITIAL_PRODUCTS.find(p => p.villageId === 'des-01')!;
    const prodCikole = INITIAL_PRODUCTS.find(p => p.villageId === 'des-03')!;

    expect(prodSunten).toBeDefined();
    expect(prodCikole).toBeDefined();

    const events: InteractionEvent[] = [
      {
        id: 'ev-1',
        type: 'product_tap',
        productId: prodSunten.id,
        productTitle: prodSunten.title,
        villageId: 'des-01',
        villageName: prodSunten.villageName,
        timestamp: '2026-12-11T10:00:00Z',
      },
      {
        id: 'ev-2',
        type: 'wa_chat',
        productId: prodSunten.id,
        productTitle: prodSunten.title,
        villageId: 'des-01',
        villageName: prodSunten.villageName,
        amount: prodSunten.price,
        timestamp: '2026-12-11T10:05:00Z',
      },
      {
        id: 'ev-3',
        type: 'product_tap',
        productId: prodCikole.id,
        productTitle: prodCikole.title,
        villageId: 'des-03',
        villageName: prodCikole.villageName,
        timestamp: '2026-12-11T10:10:00Z',
      },
      {
        id: 'ev-4',
        type: 'search',
        query: 'kopi',
        timestamp: '2026-12-11T10:15:00Z',
      },
    ];

    const orders: Order[] = [
      {
        id: 'ORD-1',
        customerName: 'Budi',
        customerEmail: 'budi@example.com',
        customerPhone: '+628123456789',
        items: [
          { product: prodSunten, quantity: 2 },
          { product: prodCikole, quantity: 1 },
        ],
        totalAmount: prodSunten.price * 2 + prodCikole.price,
        paymentMethod: 'QRIS',
        status: 'selesai',
        createdAt: '11 Des 2026, 10:20',
        villageId: 'des-01',
        villageName: prodSunten.villageName,
        source: 'cart_checkout',
      },
    ];

    const suntenStats = calculateAnalyticsStats(events, orders, 'des-01');
    expect(suntenStats.totalViews).toBe(1);
    expect(suntenStats.totalWaChats).toBe(1);
    expect(suntenStats.totalSearches).toBe(1);
    expect(suntenStats.totalCompletedDeals).toBe(1);
    expect(suntenStats.totalRevenue).toBe(prodSunten.price * 2);
    expect(suntenStats.conversionRate).toBe(100);

    const cikoleStats = calculateAnalyticsStats(events, orders, 'des-03');
    expect(cikoleStats.totalViews).toBe(1);
    expect(cikoleStats.totalWaChats).toBe(0);
    expect(cikoleStats.totalCompletedDeals).toBe(1);
    expect(cikoleStats.totalRevenue).toBe(prodCikole.price);

    const allStats = calculateAnalyticsStats(events, orders, 'all');
    expect(allStats.totalViews).toBe(2);
    expect(allStats.totalWaChats).toBe(1);
    expect(allStats.totalSearches).toBe(1);
    expect(allStats.totalCompletedDeals).toBe(1);
    expect(allStats.totalRevenue).toBe(prodSunten.price * 2 + prodCikole.price);
  });
});
