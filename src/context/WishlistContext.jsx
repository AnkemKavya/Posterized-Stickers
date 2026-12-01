import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { storageService, StorageKeys } from '../services/storageService';
import { getVisitorId } from '../services/visitorService';

const WishlistContext = createContext(null);

export const WishlistProvider = ({ children }) => {
  const [wishlistIds, setWishlistIds] = useState(() => {
    return storageService.get(StorageKeys.WISHLIST, ['trending-1', 'bestseller-3']);
  });
  const hasSyncedInitialRef = useRef(false);

  useEffect(() => {
    storageService.set(StorageKeys.WISHLIST, wishlistIds);
  }, [wishlistIds]);

  // Hydrate or initialize wishlist directly in MongoDB
  useEffect(() => {
    if (hasSyncedInitialRef.current) return;
    hasSyncedInitialRef.current = true;

    const visitorId = getVisitorId();
    fetch(`/api/wishlist?visitorId=${encodeURIComponent(visitorId)}`, {
      credentials: 'include',
      cache: 'no-store'
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!data) return;
        if (data.found && Array.isArray(data.productIds)) {
          setWishlistIds(data.productIds);
        } else {
          fetch('/api/wishlist', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ visitorId, productIds: wishlistIds })
          }).catch(() => {});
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
