import { Product, InteractionEvent, AnalyticsStats, Order } from '../types';
import { getCartItemTotal } from './booking';

export const STORAGE_KEY_EVENTS = 'saba_analytics_events_v1';

// Safe Google Analytics gtag helper
declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
    dataLayer?: any[];
  }
}

export const emitGtag = (eventName: string, params?: Record<string, any>) => {
  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
    try {
      window.gtag('event', eventName, params);
    } catch {
      // ignore gtag error
    }
  }
};

export const getStoredEvents = (): InteractionEvent[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EVENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const clearStoredEvents = (): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY_EVENTS);
  } catch {
    // ignore storage error
  }
};

export const syncStoredEvents = (events: InteractionEvent[]): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_EVENTS, JSON.stringify(events.slice(0, 500)));
  } catch {
    // ignore storage error
  }
};

export const fetchRemoteEvents = async (): Promise<InteractionEvent[] | null> => {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  try {
    const res = await fetch('/api/events');
    if (!res.ok) return null;
    const data = await res.json();
    if (Array.isArray(data?.events)) {
      syncStoredEvents(data.events);
      return data.events;
    }
    return null;
  } catch {
    return null;
  }
};

export const saveEvent = (event: Omit<InteractionEvent, 'id' | 'timestamp'>): InteractionEvent => {
  const newEvent: InteractionEvent = {
    ...event,
    id: `ev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString()
  };

  if (typeof window !== 'undefined') {
    try {
      const current = getStoredEvents();
      const updated = [newEvent, ...current].slice(0, 500); // keep up to 500 latest events
      localStorage.setItem(STORAGE_KEY_EVENTS, JSON.stringify(updated));
    } catch {
      // storage quota or private browsing
    }

    if (typeof fetch === 'function') {
      fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newEvent),
        keepalive: true
      }).catch(() => {
        // Offline or local vite dev without D1 binding
      });
    }
  }

  return newEvent;
};

// 1. Track Product Tap / View
export const trackProductTap = (product: Product) => {
  saveEvent({
    type: 'product_tap',
    productId: product.id,
    productTitle: product.title,
    villageId: product.villageId,
    villageName: product.villageName,
    amount: product.price
  });

  emitGtag('view_item', {
    items: [{
      item_id: product.id,
      item_name: product.title,
      item_category: product.category,
      price: product.price,
      item_brand: product.villageName
    }]
  });
};

// 2. Track Search Keyword
export const trackSearchQuery = (query: string, resultCount?: number) => {
  const clean = query.trim().toLowerCase();
  if (!clean || clean.length < 2) return;

  saveEvent({
    type: 'search',
    query: clean
  });

  emitGtag('search', {
    search_term: clean,
    results_count: resultCount
  });
};

// 3. Track WhatsApp Chat / Order Intent
export const trackWhatsAppClick = (product: Product, quantity = 1, totalAmount?: number) => {
  const finalAmount = totalAmount || product.price * quantity;

  saveEvent({
    type: 'wa_chat',
    productId: product.id,
    productTitle: product.title,
    villageId: product.villageId,
    villageName: product.villageName,
    amount: finalAmount
  });

  emitGtag('begin_checkout', {
    currency: 'IDR',
    value: finalAmount,
    items: [{
      item_id: product.id,
      item_name: product.title,
      quantity,
      price: product.price
    }]
  });
};

// 4. Track Deal Completed (When Admin marks as Deal/Lunas)
export const trackDealCompleted = (order: Order) => {
  saveEvent({
    type: 'deal_completed',
    orderId: order.id,
    villageId: order.villageId,
    villageName: order.villageName,
    amount: order.totalAmount
  });

  emitGtag('purchase', {
    transaction_id: order.id,
    value: order.totalAmount,
    currency: 'IDR'
  });
};

// Calculate aggregated statistics for a specific village or whole region
export const calculateAnalyticsStats = (events: InteractionEvent[], orders: Order[], villageId?: string): AnalyticsStats => {
  const isScoped = Boolean(villageId && villageId !== 'all');

  // Filter events: search events are global marketplace queries; all other events are strictly scoped by villageId
  const filteredEvents = isScoped
    ? events.filter(e => e.type === 'search' || e.villageId === villageId)
    : events;

  const filteredOrders = isScoped
    ? orders.filter(o =>
        o.villageId === villageId ||
        o.items.some(item => item.product.villageId === villageId)
      )
    : orders;

  const totalViews = filteredEvents.filter(e => e.type === 'product_tap').length;
  const searchEvents = filteredEvents.filter(e => e.type === 'search');
  const totalSearches = searchEvents.length;
  const totalWaChats = filteredEvents.filter(e => e.type === 'wa_chat').length;

  const completedOrders = filteredOrders.filter(o => o.status === 'selesai');
  const totalCompletedDeals = completedOrders.length;
  const totalRevenue = completedOrders.reduce((sum, o) => {
    if (!isScoped) return sum + (o.totalAmount || 0);
    const matchingItems = o.items.filter(item => item.product.villageId === villageId);
    if (matchingItems.length > 0) {
      return sum + matchingItems.reduce((itemSum, item) => itemSum + getCartItemTotal(item), 0);
    }
    return sum + (o.villageId === villageId ? (o.totalAmount || 0) : 0);
  }, 0);

  // Conversion rate: Completed Deals / WA Chats * 100
  const conversionRate = totalWaChats > 0
    ? Number(((totalCompletedDeals / totalWaChats) * 100).toFixed(1))
    : (totalCompletedDeals > 0 ? 100 : 0);

  // Top searches
  const searchCounts: Record<string, number> = {};
  searchEvents.forEach(e => {
    if (e.query) {
      searchCounts[e.query] = (searchCounts[e.query] || 0) + 1;
    }
  });

  const topSearches = Object.entries(searchCounts)
    .map(([query, count]) => ({ query, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Top viewed products
  const productViewCounts: Record<string, { title: string; count: number }> = {};
  filteredEvents
    .filter(e => e.type === 'product_tap' && e.productId)
    .forEach(e => {
      const pId = e.productId!;
      if (!productViewCounts[pId]) {
        productViewCounts[pId] = { title: e.productTitle || 'Produk Desa', count: 0 };
      }
      productViewCounts[pId].count += 1;
    });

  const topViewedProducts = Object.entries(productViewCounts)
    .map(([id, info]) => ({ id, title: info.title, views: info.count }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 5);

  return {
    totalViews,
    totalSearches,
    totalWaChats,
    totalCompletedDeals,
    totalRevenue,
    conversionRate,
    topSearches,
    topViewedProducts
  };
};
