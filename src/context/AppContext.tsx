import React, { createContext, useContext, useState, useEffect } from 'react';
import { Product, Village, CartItem, Order, Review, User, ProductCategory, OrderStatus, InteractionEvent, AnalyticsStats } from '../types';
import { INITIAL_PRODUCTS, INITIAL_VILLAGES, INITIAL_REVIEWS, INITIAL_ORDERS, MOCK_PICS } from '../data/mockData';
import { getCartItemTotal } from '../utils/booking';
import { translations, Language, TranslationKey } from '../i18n/translations';
import { 
  getStoredEvents, 
  fetchRemoteEvents,
  trackProductTap, 
  trackSearchQuery, 
  trackWhatsAppClick, 
  trackDealCompleted, 
  calculateAnalyticsStats 
} from '../utils/analytics';

export type PageRoute =
  | 'home'
  | 'marketplace'
  | 'homestay'
  | 'paket-wisata'
  | 'desa-detail'
  | 'product-detail'
  | 'cart'
  | 'dashboard'
  | 'auth';

interface ToastState {
  message: string;
  type: 'success' | 'info' | 'error';
  id: number;
}

interface AppContextType {
  // Localization / i18n
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;

  // Navigation & Page state
  page: PageRoute;
  selectedProductId: string | null;
  selectedVillageId: string | null;
  navigateTo: (route: PageRoute, productId?: string, villageId?: string) => void;

  // Search & Filter state
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  categoryFilter: ProductCategory | 'all';
  setCategoryFilter: (cat: ProductCategory | 'all') => void;
  villageFilter: string | 'all';
  setVillageFilter: (vId: string | 'all') => void;
  priceFilter: number | null;
  setPriceFilter: (p: number | null) => void;
  ratingFilter: number;
  setRatingFilter: (r: number) => void;
  sortBy: 'popular' | 'price-asc' | 'price-desc' | 'rating';
  setSortBy: (sort: 'popular' | 'price-asc' | 'price-desc' | 'rating') => void;
  resetFilters: () => void;

  // Data
  products: Product[];
  villages: Village[];
  reviews: Review[];
  orders: Order[];

  // Cart
  cart: CartItem[];
  addToCart: (
    product: Product,
    quantity?: number,
    dateStart?: string,
    dateEnd?: string,
    guestCount?: number,
    notes?: string
  ) => void;
  removeFromCart: (productId: string) => void;
  updateCartQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  cartTotal: number;
  cartCount: number;

  // Checkout
  placeOrder: (
    customerName: string,
    customerEmail: string,
    customerPhone: string,
    paymentMethod: string,
    notes?: string,
    extraOrderData?: Partial<Order>
  ) => Order;

  // User Auth (Admin / PIC only)
  currentUser: User | null;
  login: (user: User) => void;
  loginWithCredentials: (usernameOrEmail: string, password: string) => Promise<boolean>;
  logout: () => void;

  // Seller / PIC Dashboard Actions
  addProduct: (newProd: Omit<Product, 'id' | 'rating' | 'totalReviews'>) => void;
  updateProduct: (updatedProd: Product) => void;
  deleteProduct: (productId: string) => void;
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  updateVillage: (updatedVillage: Village) => void;

  // Reviews
  addReview: (productId: string, rating: number, comment: string, authorName?: string) => void;

  // Analytics & Interaction Tracking (Option A)
  analyticsEvents: InteractionEvent[];
  recordProductTap: (product: Product) => void;
  recordSearch: (query: string, resultCount?: number) => void;
  recordWhatsAppLead: (
    product: Product,
    quantity?: number,
    totalAmount?: number,
    notes?: string,
    customerName?: string,
    customerPhone?: string
  ) => Order;
  confirmOrderDeal: (orderId: string) => void;
  cancelOrder: (orderId: string) => void;
  getVillageAnalytics: (villageId?: string) => AnalyticsStats;

  // Toast
  toast: ToastState | null;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEY_ORDERS = 'saba_orders_v1';

const getStoredOrders = (): Order[] => {
  if (typeof window === 'undefined') return INITIAL_ORDERS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ORDERS);
    if (!raw) return INITIAL_ORDERS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_ORDERS;
  } catch {
    return INITIAL_ORDERS;
  }
};

const getInitialPage = (): PageRoute => {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash.replace('#', '').toLowerCase();
  const searchParams = new URLSearchParams(window.location.search);
  const pageParam = searchParams.get('page') || searchParams.get('route');
  const pathname = window.location.pathname.toLowerCase();

  if (
    hash === 'login' ||
    hash === 'auth' ||
    hash === 'admin' ||
    pageParam === 'auth' ||
    pageParam === 'login' ||
    pageParam === 'admin' ||
    pathname === '/login' ||
    pathname.startsWith('/login') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin') ||
    pathname === '/auth' ||
    pathname.startsWith('/auth')
  ) {
    return 'auth';
  }
  if (hash === 'dashboard' || pageParam === 'dashboard' || pathname === '/dashboard' || pathname.startsWith('/dashboard')) {
    return 'dashboard';
  }
  if (hash === 'marketplace' || pageParam === 'marketplace' || pathname === '/marketplace' || pathname.startsWith('/marketplace')) return 'marketplace';
  if (hash === 'homestay' || pageParam === 'homestay' || pathname === '/homestay' || pathname.startsWith('/homestay')) return 'homestay';
  if (hash === 'paket-wisata' || pageParam === 'paket-wisata' || pathname === '/paket-wisata' || pathname.startsWith('/paket-wisata')) return 'paket-wisata';
  if (hash === 'desa-detail' || pageParam === 'desa-detail' || pathname === '/desa-detail' || pathname.startsWith('/desa-detail')) return 'desa-detail';
  if (hash === 'cart' || pageParam === 'cart' || pathname === '/cart' || pathname.startsWith('/cart')) return 'cart';

  return 'home';
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Localization / i18n
  const [language, setLanguageState] = useState<Language>(() => {
    if (typeof window !== 'undefined') {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const urlLang = searchParams.get('lang')?.toLowerCase();
        if (urlLang === 'en' || urlLang === 'id') {
          localStorage.setItem('saba_lang', urlLang);
          return urlLang;
        }

        const saved = localStorage.getItem('saba_lang');
        if (saved === 'en' || saved === 'id') return saved;
      } catch {
        // storage fallback
      }
    }
    return 'id';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('saba_lang', lang);
        document.documentElement.lang = lang;
        const url = new URL(window.location.href);
        if (url.searchParams.has('lang')) {
          url.searchParams.set('lang', lang);
          window.history.replaceState(window.history.state, '', url.toString());
        }
      } catch {
        // ignore storage error
      }
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        document.documentElement.lang = language;
        localStorage.setItem('saba_lang', language);
      } catch {
        // ignore storage error
      }
    }
  }, [language]);

  const t = (key: TranslationKey, params?: Record<string, string | number>): string => {
    const dict = translations[language] || translations.id;
    let text: string = dict[key] || translations.id[key] || key;
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      });
    }
    return text;
  };

  const [page, setPage] = useState<PageRoute>(getInitialPage());
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedVillageId, setSelectedVillageId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'all'>('all');
  const [villageFilter, setVillageFilter] = useState<string | 'all'>('all');
  const [priceFilter, setPriceFilter] = useState<number | null>(null);
  const [ratingFilter, setRatingFilter] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'popular' | 'price-asc' | 'price-desc' | 'rating'>('popular');

  // Master Data
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [villages, setVillages] = useState<Village[]>(INITIAL_VILLAGES);
  const [reviews, setReviews] = useState<Review[]>(INITIAL_REVIEWS);
  const [orders, setOrders] = useState<Order[]>(() => getStoredOrders());
  const [cart, setCart] = useState<CartItem[]>([]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(orders));
      } catch {
        // ignore storage error
      }
    }
  }, [orders]);

  // Hydrate auth session, catalog overrides, and reviews from D1; orders & analytics only when authenticated
  useEffect(() => {
    let active = true;
    const hydrateFromD1 = async () => {
      try {
        const [authRes, productsRes, villagesRes, reviewsRes] = await Promise.all([
          fetch('/api/auth').then(r => (r.ok ? r.json() : null)).catch(() => null),
          fetch('/api/products').then(r => (r.ok ? r.json() : null)).catch(() => null),
          fetch('/api/villages').then(r => (r.ok ? r.json() : null)).catch(() => null),
          fetch('/api/reviews').then(r => (r.ok ? r.json() : null)).catch(() => null)
        ]);
        if (!active) return;

        if (authRes?.user) {
          setCurrentUser(authRes.user);
          const [ordersRes, remoteEvents] = await Promise.all([
            fetch('/api/orders').then(r => (r.ok ? r.json() : null)).catch(() => null),
            fetchRemoteEvents()
          ]);
          if (!active) return;
          if (Array.isArray(ordersRes?.orders)) {
            setOrders(ordersRes.orders);
          }
          if (remoteEvents) {
            setAnalyticsEvents(remoteEvents);
          }
        }

        if (productsRes && Array.isArray(productsRes.products) && productsRes.products.length > 0) {
          setProducts(productsRes.products);
        }

        if (villagesRes && Array.isArray(villagesRes.villages) && villagesRes.villages.length > 0) {
          setVillages(villagesRes.villages);
        }

        if (reviewsRes && Array.isArray(reviewsRes.reviews) && reviewsRes.reviews.length > 0) {
          setReviews(reviewsRes.reviews);
        }
      } catch {
        // Fallback to localStorage/static data when running without Pages D1 binding
      }
    };
    hydrateFromD1();
    return () => {
      active = false;
    };
  }, []);

  // User auth state: Default is null (Regular Buyer/Guest doesn't need login)
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  // Analytics & Interaction tracking state
  const [analyticsEvents, setAnalyticsEvents] = useState<InteractionEvent[]>(() => getStoredEvents());

  // Toast state
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  // Synchronize browser history / URL with page changes
  const navigateTo = (route: PageRoute, productId?: string, villageId?: string) => {
    setPage(route);
    if (productId) setSelectedProductId(productId);
    if (villageId) setSelectedVillageId(villageId);

    if (typeof window !== 'undefined') {
      try {
        const cleanPath = route === 'home' ? '/' : route === 'auth' ? '/login' : `/${route}`;
        window.history.pushState({ route, productId, villageId }, '', cleanPath);
      } catch {
        // ignore navigation history error
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const handleLocationChange = () => {
      setPage(getInitialPage());
    };
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setVillageFilter('all');
    setPriceFilter(null);
    setRatingFilter(0);
    setSortBy('popular');
  };

  // Cart Operations
  const addToCart = (
    product: Product,
    quantity = 1,
    bookingDateStart?: string,
    bookingDateEnd?: string,
    guestCount?: number,
    notes?: string
  ) => {
    setCart(prevCart => {
      const existingIndex = prevCart.findIndex(item => item.product.id === product.id);
      if (existingIndex > -1) {
        const updated = [...prevCart];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + quantity,
          bookingDateStart: bookingDateStart || updated[existingIndex].bookingDateStart,
          bookingDateEnd: bookingDateEnd || updated[existingIndex].bookingDateEnd,
          guestCount: guestCount || updated[existingIndex].guestCount,
          notes: notes || updated[existingIndex].notes
        };
        return updated;
      } else {
        return [
          ...prevCart,
          { product, quantity, bookingDateStart, bookingDateEnd, guestCount, notes }
        ];
      }
    });
    showToast(`"${product.title}" telah ditambahkan ke keranjang pesanan!`, 'success');
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
    showToast('Item berhasil dihapus dari keranjang.', 'info');
  };

  const updateCartQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart(prev => prev.map(item => item.product.id === productId ? { ...item, quantity } : item));
  };

  const clearCart = () => setCart([]);

  const cartTotal = cart.reduce((acc, item) => acc + getCartItemTotal(item), 0);
  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);

  // Place Order
  const placeOrder = (
    customerName: string,
    customerEmail: string,
    customerPhone: string,
    paymentMethod: string,
    notes?: string,
    extraOrderData?: Partial<Order>
  ) => {
    const primaryVillageId = cart[0]?.product?.villageId;
    const primaryVillageName = cart[0]?.product?.villageName;

    const newOrder: Order = {
      id: extraOrderData?.id || `ORD-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      customerName,
      customerEmail,
      customerPhone,
      items: [...cart],
      totalAmount: cartTotal,
      paymentMethod,
      status: extraOrderData?.status || 'menunggu',
      createdAt: new Date().toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }),
      notes,
      source: extraOrderData?.source || 'cart_checkout',
      villageId: primaryVillageId,
      villageName: primaryVillageName,
      ...extraOrderData
    };

    if (newOrder.status === 'selesai') {
      trackDealCompleted(newOrder);
    } else {
      // Track analytics for cart checkout
      cart.forEach(item => {
        trackWhatsAppClick(item.product, item.quantity, getCartItemTotal(item));
      });
    }
    setAnalyticsEvents(getStoredEvents());

    setOrders(prev => [newOrder, ...prev]);
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newOrder),
      keepalive: true
    }).catch(() => {});
    clearCart();
    showToast(
      language === 'id'
        ? newOrder.status === 'selesai'
          ? `Pembayaran berhasil! Pesanan #${newOrder.id} lunas.`
          : `Pesanan #${newOrder.id} berhasil dibuat!`
        : newOrder.status === 'selesai'
          ? `Payment successful! Order #${newOrder.id} completed.`
          : `Order #${newOrder.id} created successfully!`,
      'success'
    );
    return newOrder;
  };

  // Auth Operations
  const login = (user: User) => {
    setCurrentUser(user);
    showToast(`Selamat datang kembali, ${user.name}!`, 'success');
  };

  const loginWithCredentials = async (usernameOrEmail: string, pass: string): Promise<boolean> => {
    const cleanId = usernameOrEmail.trim().toLowerCase();
    const cleanPass = pass.trim();

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernameOrEmail: cleanId, password: cleanPass })
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.user) {
          setCurrentUser(data.user);
          Promise.all([
            fetch('/api/orders').then(r => (r.ok ? r.json() : null)).catch(() => null),
            fetchRemoteEvents()
          ]).then(([ordersRes, remoteEvents]) => {
            if (Array.isArray(ordersRes?.orders)) setOrders(ordersRes.orders);
            if (remoteEvents) setAnalyticsEvents(remoteEvents);
          });
          showToast(`Login berhasil! Selamat datang ${data.user.name}.`, 'success');
          navigateTo('dashboard');
          return true;
        }
      } else if (res.status === 401 || res.status === 400) {
        showToast('Username atau password PIC salah. Silakan periksa kredensial demo.', 'error');
        return false;
      }
    } catch {
      // Fallback to local auth only when /api/auth is unavailable (plain vite dev)
    }

    if (!import.meta.env.DEV) {
      showToast('Layanan autentikasi sedang tidak tersedia. Silakan coba lagi.', 'error');
      return false;
    }

    // Check Super Admin Kawasan master login (local dev fallback)
    if (
      (cleanId === 'admin.lembang' || cleanId === 'admin@sabalembang.id' || cleanId === 'admin') &&
      (cleanPass === 'lembang2026' || cleanPass === 'admin123')
    ) {
      const superAdminPic: User = {
        ...MOCK_PICS[0],
        name: 'Admin Kawasan Saba Lembang',
        picVillageId: 'all',
        picVillageName: 'Kawasan Lembang',
        picRoleTitle: 'Super Administrator Kawasan Lembang'
      };
      setCurrentUser(superAdminPic);
      showToast('Login berhasil! Selamat datang Admin Kawasan Lembang.', 'success');
      navigateTo('dashboard');
      return true;
    }

    // Match against official PIC accounts (local dev fallback)
    const matchedPic = MOCK_PICS.find(p => {
      const userMatch =
        (p.username && p.username.toLowerCase() === cleanId) ||
        (p.email && p.email.toLowerCase() === cleanId) ||
        (cleanId.startsWith('pic.') && p.username && p.username.toLowerCase() === cleanId.replace('pic.', 'admin.')) ||
        (cleanId.startsWith('admin.') && p.username && p.username.toLowerCase() === cleanId.replace('admin.', 'pic.'));

      const passMatch =
        p.password === cleanPass ||
        (p.username === 'admin.gudangkahuripan' && (cleanPass === 'gudang123' || cleanPass === 'gudangkahuripan123'));

      return userMatch && passMatch;
    });

    if (matchedPic) {
      setCurrentUser(matchedPic);
      showToast(`Login berhasil! Selamat datang ${matchedPic.name} (${matchedPic.picVillageName?.replace('Desa Wisata ', '')}).`, 'success');
      navigateTo('dashboard');
      return true;
    }

    showToast('Username atau password PIC salah. Silakan periksa kredensial demo.', 'error');
    return false;
  };

  const logout = () => {
    setCurrentUser(null);
    fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
      keepalive: true
    }).catch(() => {});
    showToast('Anda telah keluar dari sesi PIC/Admin.', 'info');
    navigateTo('home');
  };

  // Seller Dashboard Actions
  const addProduct = (newProd: Omit<Product, 'id' | 'rating' | 'totalReviews'>) => {
    const created: Product = {
      ...newProd,
      id: `prod-${Date.now()}`,
      rating: 5.0,
      totalReviews: 1
    };
    setProducts(prev => [created, ...prev]);
    fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(created),
      keepalive: true
    }).catch(() => {});
    showToast(`Produk baru "${created.title}" berhasil diterbitkan!`, 'success');
  };

  const updateProduct = (updatedProd: Product) => {
    setProducts(prev => prev.map(p => p.id === updatedProd.id ? updatedProd : p));
    fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedProd),
      keepalive: true
    }).catch(() => {});
    showToast(`Data produk "${updatedProd.title}" berhasil diperbarui.`, 'success');
  };

  const deleteProduct = (productId: string) => {
    const target = products.find(p => p.id === productId);
    setProducts(prev => prev.filter(p => p.id !== productId));
    const params = new URLSearchParams({ id: productId });
    if (target?.villageId) params.set('villageId', target.villageId);
    fetch(`/api/products?${params.toString()}`, {
      method: 'DELETE',
      keepalive: true
    }).catch(() => {});
    showToast('Produk berhasil dihapus.', 'info');
  };

  const updateOrderStatus = (orderId: string, status: OrderStatus) => {
    const targetOrder = orders.find(o => o.id === orderId);
    if (status === 'selesai' && targetOrder && targetOrder.status !== 'selesai') {
      trackDealCompleted(targetOrder);
      setAnalyticsEvents(getStoredEvents());
    }
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status } : o));
    fetch('/api/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: orderId, status }),
      keepalive: true
    }).catch(() => {});
    showToast(`Status pesanan #${orderId} diubah menjadi "${status}".`, 'success');
  };

  const updateVillage = (updatedVillage: Village) => {
    setVillages(prev => prev.map(v => v.id === updatedVillage.id ? updatedVillage : v));
    fetch('/api/villages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedVillage),
      keepalive: true
    }).catch(() => {});
    showToast(`Data profil "${updatedVillage.name}" berhasil diperbarui.`, 'success');
  };

  const addReview = (productId: string, rating: number, comment: string) => {
    const newRev: Review = {
      id: `rev-${Date.now()}`,
      productId,
      authorName: currentUser ? currentUser.name : 'Wisatawan',
      authorAvatar: currentUser?.avatar || '/images/default-avatar.svg',
      rating,
      date: 'Baru saja',
      comment,
      userRole: 'Wisatawan Terverifikasi'
    };
    setReviews(prev => [newRev, ...prev]);
    fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newRev),
      keepalive: true
    }).catch(() => {});

    // update product rating & review count
    setProducts(prev => prev.map(p => {
      if (p.id === productId) {
        const newTotal = p.totalReviews + 1;
        const newRating = Number(((p.rating * p.totalReviews + rating) / newTotal).toFixed(1));
        return { ...p, rating: newRating, totalReviews: newTotal };
      }
      return p;
    }));

    showToast('Terima kasih! Ulasan Anda telah terpublikasi.', 'success');
  };

  // Analytics & Interaction Handlers (Option A)
  const recordProductTap = (product: Product) => {
    trackProductTap(product);
    setAnalyticsEvents(getStoredEvents());
  };

  const recordSearch = (query: string, resultCount?: number) => {
    trackSearchQuery(query, resultCount);
    setAnalyticsEvents(getStoredEvents());
  };

  const recordWhatsAppLead = (
    product: Product,
    quantity = 1,
    totalAmount?: number,
    notes?: string,
    customerName = 'Wisatawan (WA Lead)',
    customerPhone?: string
  ): Order => {
    const finalTotal = totalAmount || product.price * quantity;
    trackWhatsAppClick(product, quantity, finalTotal);
    setAnalyticsEvents(getStoredEvents());

    // Automatically create a pending order in Admin Desa system
    const newOrder: Order = {
      id: `ORD-WA-${Date.now().toString().slice(-4)}`,
      customerName,
      customerEmail: 'via.whatsapp@sabalembang.id',
      customerPhone: customerPhone || product.sellerPhone || 'Pengunjung WhatsApp',
      items: [{
        product,
        quantity,
        notes
      }],
      totalAmount: finalTotal,
      paymentMethod: 'WhatsApp Fast Checkout',
      status: 'menunggu',
      createdAt: new Date().toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }),
      notes: notes || `Inquiry via WhatsApp dari produk "${product.title}"`,
      villageId: product.villageId,
      villageName: product.villageName,
      source: 'direct_wa'
    };

    setOrders(prev => [newOrder, ...prev]);
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newOrder),
      keepalive: true
    }).catch(() => {});
    return newOrder;
  };

  const confirmOrderDeal = (orderId: string) => {
    const targetOrder = orders.find(o => o.id === orderId);
    if (targetOrder && targetOrder.status !== 'selesai') {
      updateOrderStatus(orderId, 'selesai');
      showToast(language === 'id' ? `Pesanan #${orderId} telah dikonfirmasi DEAL / LUNAS!` : `Order #${orderId} confirmed as COMPLETED / PAID!`, 'success');
    }
  };

  const cancelOrder = (orderId: string) => {
    updateOrderStatus(orderId, 'dibatalkan');
    showToast(language === 'id' ? `Pesanan #${orderId} ditandai batal.` : `Order #${orderId} marked as cancelled.`, 'info');
  };

  const getVillageAnalytics = (villageId?: string): AnalyticsStats => {
    return calculateAnalyticsStats(analyticsEvents, orders, villageId);
  };

  return (
    <AppContext.Provider value={{
      language,
      setLanguage,
      t,
      page,
      selectedProductId,
      selectedVillageId,
      navigateTo,
      searchQuery,
      setSearchQuery,
      categoryFilter,
      setCategoryFilter,
      villageFilter,
      setVillageFilter,
      priceFilter,
      setPriceFilter,
      ratingFilter,
      setRatingFilter,
      sortBy,
      setSortBy,
      resetFilters,
      products,
      villages,
      reviews,
      orders,
      cart,
      addToCart,
      removeFromCart,
      updateCartQuantity,
      clearCart,
      cartTotal,
      cartCount,
      placeOrder,
      currentUser,
      login,
      loginWithCredentials,
      logout,
      addProduct,
      updateProduct,
      deleteProduct,
      updateOrderStatus,
      updateVillage,
      addReview,
      analyticsEvents,
      recordProductTap,
      recordSearch,
      recordWhatsAppLead,
      confirmOrderDeal,
      cancelOrder,
      getVillageAnalytics,
      toast,
      showToast
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
