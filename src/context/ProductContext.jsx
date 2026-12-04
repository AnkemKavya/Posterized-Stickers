import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { products as offlineFallbackProducts } from '../data/products';
import { categories as allCategories } from '../data/categories';
import { collections as allCollections } from '../data/collections';
import { spaces as allSpaces } from '../data/spaces';
import { STORE_CONFIG } from '../config/storeConfig';
import { storageService, StorageKeys } from '../services/storageService';

const ProductContext = createContext(null);

const CATALOG_CHANNEL_NAME = 'posterized_catalog_updates';

export function broadcastCatalogUpdate() {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CATALOG_CHANNEL_NAME);
      ch.postMessage({ type: 'CATALOG_UPDATED', ts: Date.now() });
      ch.close();
    }
  } catch {
    // Ignore environments without BroadcastChannel
  }
}

export const ProductProvider = ({ children }) => {
  const [products, setProducts] = useState([]);
  const [customProducts, setCustomProducts] = useState([]);
  const [pricingAddons, setPricingAddons] = useState([]);
  const [deliverySettings, setDeliverySettings] = useState({
    deliveryFee: STORE_CONFIG.deliveryFee,
    freeDeliveryThreshold: STORE_CONFIG.freeDeliveryThreshold
  });
  const [isCatalogLoaded, setIsCatalogLoaded] = useState(false);

  const [categories] = useState(allCategories);
  const [collections] = useState(allCollections);
  const [spaces] = useState(allSpaces);

  // Recently viewed product IDs (starts empty for new guests)
  const [recentlyViewedIds, setRecentlyViewedIds] = useState(() => {
    const stored = storageService.get(StorageKeys.RECENTLY_VIEWED, []);
    return Array.isArray(stored) ? stored : [];
  });

  useEffect(() => {
    storageService.set(StorageKeys.RECENTLY_VIEWED, recentlyViewedIds);
  }, [recentlyViewedIds]);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/products', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Catalog API returned ${res.status}`);
      }
      const data = await res.json();

      if (Array.isArray(data.products)) {
        setProducts(data.products);
      }
      if (Array.isArray(data.customProducts)) {
        setCustomProducts(data.customProducts);
      }
      if (Array.isArray(data.pricingAddons)) {
        setPricingAddons(data.pricingAddons);
      }
      if (data.deliverySettings) {
        setDeliverySettings({
          deliveryFee: Number(data.deliverySettings.deliveryFee ?? STORE_CONFIG.deliveryFee),
          freeDeliveryThreshold: Number(data.deliverySettings.freeDeliveryThreshold ?? STORE_CONFIG.freeDeliveryThreshold)
        });
      }
      setIsCatalogLoaded(true);
    } catch {
      // Only fall back to bundled snapshot if backend is unavailable
      setProducts(prev => (prev.length > 0 ? prev : offlineFallbackProducts));
      setIsCatalogLoaded(true);
    }
  }, []);

  useEffect(() => {
    refreshCatalog();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshCatalog();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    let channel = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(CATALOG_CHANNEL_NAME);
        channel.onmessage = () => {
          refreshCatalog();
        };
      }
    } catch {
      channel = null;
    }

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (channel) channel.close();
    };
  }, [refreshCatalog]);

  const addRecentlyViewed = (productId) => {
    if (!productId) return;
    setRecentlyViewedIds(prev => {
      const filtered = prev.filter(id => id !== productId);
      return [productId, ...filtered].slice(0, 10);
    });
  };

  const getProductById = (id) => {
    return products.find(p => p.id === id);
  };

  const getProductsByTheme = (theme) => {
    if (!theme) return products;
    const lower = theme.toLowerCase();
    return products.filter(p =>
      p.theme.toLowerCase() === lower ||
      p.tags.some(t => t.toLowerCase() === lower)
    );
  };

  const getProductsBySpace = (spaceQuery) => {
    if (!spaceQuery) return products;
    const lower = spaceQuery.toLowerCase();
    return products.filter(p =>
      (p.space && p.space.toLowerCase() === lower) ||
      p.tags.some(t => t.toLowerCase() === lower)
    );
  };

  return (
    <ProductContext.Provider
      value={{
        products,
        customProducts,
        pricingAddons,
        deliverySettings,
        isCatalogLoaded,
        refreshCatalog,
        categories,
        collections,
        spaces,
        getProductById,
        getProductsByTheme,
        getProductsBySpace,
        recentlyViewedIds,
        addRecentlyViewed
      }}
    >
      {children}
    </ProductContext.Provider>
  );
};

export const useProducts = () => {
  const context = useContext(ProductContext);
  if (!context) throw new Error('useProducts must be used within ProductProvider');
  return context;
};
