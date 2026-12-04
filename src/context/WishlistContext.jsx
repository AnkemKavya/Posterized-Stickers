import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { storageService, StorageKeys } from '../services/storageService';
import { getVisitorId } from '../services/visitorService';

const WishlistContext = createContext(null);

export const WishlistProvider = ({ children }) => {
  // Always start empty for a completely new user/guest
  const [wishlistIds, setWishlistIds] = useState(() => {
    const stored = storageService.get(StorageKeys.WISHLIST, []);
    return Array.isArray(stored) ? stored : [];
  });
  const hasHydratedRef = useRef(false);

  useEffect(() => {
    storageService.set(StorageKeys.WISHLIST, wishlistIds);
  }, [wishlistIds]);

  // Hydrate existing guest's saved wishlist from MongoDB (never seed or write on empty visit)
  useEffect(() => {
    if (hasHydratedRef.current) return;
    hasHydratedRef.current = true;

    const visitorId = getVisitorId();
    fetch(`/api/wishlist?visitorId=${encodeURIComponent(visitorId)}`, {
      credentials: 'include',
      cache: 'no-store'
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data?.found && Array.isArray(data.productIds)) {
          setWishlistIds(data.productIds);
        }
      })
      .catch(() => {});
  }, []);

  const syncWishlistToMongo = (nextIds) => {
    const visitorId = getVisitorId();
    fetch('/api/wishlist', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      keepalive: true,
      body: JSON.stringify({ visitorId, productIds: nextIds })
    }).catch(() => {});
  };

  const toggleWishlist = (productId) => {
    if (!productId) return;
    setWishlistIds(prev => {
      const next = prev.includes(productId)
        ? prev.filter(id => id !== productId)
        : [...prev, productId];
      syncWishlistToMongo(next);
      return next;
    });
  };

  const isInWishlist = (productId) => {
    return wishlistIds.includes(productId);
  };

  const removeFromWishlist = (productId) => {
    setWishlistIds(prev => {
      const next = prev.filter(id => id !== productId);
      syncWishlistToMongo(next);
      return next;
    });
  };

  return (
    <WishlistContext.Provider
      value={{
        wishlistIds,
        toggleWishlist,
        isInWishlist,
        removeFromWishlist,
        wishlistCount: wishlistIds.length
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
};

export const useWishlist = () => {
  const context = useContext(WishlistContext);
  if (!context) throw new Error('useWishlist must be used within WishlistProvider');
  return context;
};
