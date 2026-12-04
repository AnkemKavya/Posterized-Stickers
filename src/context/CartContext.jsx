import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { storageService, StorageKeys } from '../services/storageService';
import { getVisitorId } from '../services/visitorService';
import { calculateCartTotals } from '../utils/cartCalculations';
import { useProducts } from './ProductContext';

const CartContext = createContext(null);

function syncCartToMongo(nextItems) {
  const visitorId = getVisitorId();
  return fetch('/api/cart', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    keepalive: true,
    body: JSON.stringify({ visitorId, items: nextItems })
  }).catch(() => {});
}

export const CartProvider = ({ children }) => {
  const { products, deliverySettings, isCatalogLoaded } = useProducts();

  // Always start empty for a completely new user/guest
  const [cartItems, setCartItems] = useState(() => {
    const stored = storageService.get(StorageKeys.CART, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [toastMessage, setToastMessage] = useState(null);
  const hasHydratedCartRef = useRef(false);
  const cartItemsRef = useRef(cartItems);

  useEffect(() => {
    cartItemsRef.current = cartItems;
    storageService.set(StorageKeys.CART, cartItems);
  }, [cartItems]);

  // Hydrate existing guest's saved cart from MongoDB (never auto-write empty cart on visit)
  useEffect(() => {
    if (hasHydratedCartRef.current) return;
    hasHydratedCartRef.current = true;

    const visitorId = getVisitorId();
    fetch(`/api/cart?visitorId=${encodeURIComponent(visitorId)}`, {
      credentials: 'include',
      cache: 'no-store'
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data?.found && Array.isArray(data.items)) {
          cartItemsRef.current = data.items;
          setCartItems(data.items);
        }
      })
      .catch(() => {});
  }, []);

  // Sync non-custom catalog item prices whenever backend product prices update
  useEffect(() => {
    if (!isCatalogLoaded || products.length === 0) return;

    setCartItems(prev => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map(item => {
        if (item.isCustom) return item;
        const liveProduct = products.find(p => p.id === item.id);
        if (!liveProduct) return item;

        const sizeMatch = liveProduct.sizes?.find(s => s.name === item.selectedSize);
        const livePrice = sizeMatch ? sizeMatch.price : liveProduct.price;
        if (Number(livePrice) !== Number(item.price)) {
          changed = true;
          return { ...item, price: Number(livePrice) };
        }
        return item;
      });
      if (changed) {
        cartItemsRef.current = next;
      }
      return changed ? next : prev;
    });
  }, [products, isCatalogLoaded]);

  const showToast = useCallback((message) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  /**
   * Add product to cart. Generates a unique cartItemId incorporating size & custom specs
   */
  const addToCart = useCallback((product, quantity = 1, options = {}) => {
    const selectedSize = options.selectedSize || (product.sizes && product.sizes[0]?.name) || 'Standard';
    const unitPrice = options.customPrice || (
      product.sizes?.find(s => s.name === selectedSize)?.price || product.price
    );

    const customSuffix = options.isCustom ? `-${Date.now()}` : '';
    const cartItemId = `${product.id}-${selectedSize}${customSuffix}`;

    setCartItems(prev => {
      let next;
      if (!options.isCustom) {
        const existingIndex = prev.findIndex(item => item.cartItemId === cartItemId);
        if (existingIndex > -1) {
          next = [...prev];
          next[existingIndex] = {
            ...next[existingIndex],
            quantity: next[existingIndex].quantity + quantity
          };
          cartItemsRef.current = next;
          syncCartToMongo(next);
          return next;
        }
      }

      const newItem = {
        id: product.id,
        cartItemId,
        title: product.title,
        price: unitPrice,
        quantity,
        selectedSize,
        image: options.previewImage || product.image,
        category: product.category,
        productType: options.productType || product.subCategory || product.category,
        isCustom: !!options.isCustom,
        customText: options.customText || '',
        customDesign: options.customDesign || '',
        customInstructions: options.customInstructions || '',
        uploadedFileName: options.uploadedFileName || '',
        addedAt: new Date().toISOString()
      };

      next = [newItem, ...prev];
      cartItemsRef.current = next;
      syncCartToMongo(next);
      return next;
    });

    showToast(`Added "${product.title}" to your cart`);
  }, [showToast]);

  const updateQuantity = useCallback((cartItemId, newQuantity) => {
    if (newQuantity < 1) return;
    setCartItems(prev => {
      const next = prev.map(item =>
        item.cartItemId === cartItemId ? { ...item, quantity: newQuantity } : item
      );
      cartItemsRef.current = next;
      syncCartToMongo(next);
      return next;
    });
  }, []);

  const removeFromCart = useCallback((cartItemId) => {
    setCartItems(prev => {
      const removed = prev.find(i => i.cartItemId === cartItemId);
      if (removed) {
        showToast(`Removed "${removed.title}" from cart`);
      }
      const next = prev.filter(item => item.cartItemId !== cartItemId);
      cartItemsRef.current = next;
      syncCartToMongo(next);
      return next;
    });
  }, [showToast]);

  /**
   * Clears only the items included in a successfully submitted order
   * and returns the MongoDB persistence promise.
   */
  const removeOrderedItems = useCallback(async (orderedCartItemIds = []) => {
    if (!Array.isArray(orderedCartItemIds) || orderedCartItemIds.length === 0) return;
    const idSet = new Set(orderedCartItemIds);
    const next = cartItemsRef.current.filter(item => !idSet.has(item.cartItemId));
    cartItemsRef.current = next;
    setCartItems(next);
    storageService.set(StorageKeys.CART, next);
    await syncCartToMongo(next);
  }, []);

  const clearCart = useCallback(async () => {
    cartItemsRef.current = [];
    setCartItems([]);
    storageService.set(StorageKeys.CART, []);
    await syncCartToMongo([]);
  }, []);

  const totals = calculateCartTotals(cartItems, deliverySettings);

  return (
    <CartContext.Provider
      value={{
        cartItems,
        uniqueCartCount: cartItems.length,
        addToCart,
        updateQuantity,
        removeFromCart,
        removeOrderedItems,
        clearCart,
        totals,
        toastMessage,
        showToast
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within CartProvider');
  return context;
};
