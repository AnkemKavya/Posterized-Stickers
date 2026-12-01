import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { storageService, StorageKeys } from '../services/storageService';
import { getVisitorId } from '../services/visitorService';

const ProfileContext = createContext(null);

function syncDetailsToMongo(payload) {
  const visitorId = getVisitorId();
  fetch('/api/customer/details', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    keepalive: true,
    body: JSON.stringify({ visitorId, ...payload })
  }).catch(() => {});
}

export const ProfileProvider = ({ children }) => {
  // Customer details loaded safely from localStorage (posterizedCustomer)
  const [customer, setCustomer] = useState(() => {
    return storageService.getCustomer();
  });

  // Orders placed (Pending WhatsApp confirmation)
  const [orders, setOrders] = useState(() => {
    return storageService.get(StorageKeys.ORDERS, []);
  });

  // Saved Addresses
  const [addresses, setAddresses] = useState(() => {
    return storageService.get(StorageKeys.ADDRESSES, []);
  });

  // Custom designs saved by user
  const [customDesigns, setCustomDesigns] = useState(() => {
    return storageService.get(StorageKeys.CUSTOM_DESIGNS, []);
  });

  const hasHydratedMongoRef = useRef(false);

  useEffect(() => {
    storageService.set(StorageKeys.ORDERS, orders);
  }, [orders]);

  useEffect(() => {
    storageService.set(StorageKeys.ADDRESSES, addresses);
  }, [addresses]);

  useEffect(() => {
    storageService.set(StorageKeys.CUSTOM_DESIGNS, customDesigns);
  }, [customDesigns]);

  // Hydrate or sync customer user details directly with MongoDB
  useEffect(() => {
    if (hasHydratedMongoRef.current) return;
    hasHydratedMongoRef.current = true;

    const visitorId = getVisitorId();
    fetch(`/api/customer/details?visitorId=${encodeURIComponent(visitorId)}`, {
      credentials: 'include',
      cache: 'no-store'
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!data) return;
        if (data.found) {
          if (data.customer) {
            storageService.saveCustomer(data.customer);
            setCustomer(data.customer);
          }
          if (Array.isArray(data.addresses) && data.addresses.length > 0) {
            setAddresses(data.addresses);
          }
          if (Array.isArray(data.customDesigns) && data.customDesigns.length > 0) {
            setCustomDesigns(data.customDesigns);
          }
        } else if (customer || addresses.length > 0 || customDesigns.length > 0) {
          syncDetailsToMongo({
            customer: customer || undefined,
            addresses,
            customDesigns
          });
        }
      })
      .catch(() => {});
  }, []);

  /**
   * Updates or saves customer details to localStorage (posterizedCustomer) & MongoDB
   */
  const updateCustomer = (updatedData) => {
    const merged = customer ? { ...customer, ...updatedData } : { ...updatedData };
    const saved = storageService.saveCustomer(merged);
    if (saved) {
      setCustomer(saved);

      let nextAddresses = addresses;
      if (saved.address) {
        const exists = addresses.some(
          a => a.addressLine === saved.address && a.pincode === saved.pincode
        );
        if (!exists) {
          nextAddresses = [
            {
              id: `addr-${Date.now()}`,
              isDefault: addresses.length === 0,
              fullName: saved.name || '',
              phone: saved.phone || '',
              addressLine: saved.address,
              city: saved.city || '',
              state: saved.state || '',
              pincode: saved.pincode || ''
            },
            ...addresses
          ];
          setAddresses(nextAddresses);
        }
      }

      syncDetailsToMongo({ customer: saved, addresses: nextAddresses });
    }
    return saved;
  };

  /**
   * Clear saved customer details
   */
  const clearCustomer = () => {
    storageService.clearCustomer();
    setCustomer(null);
    syncDetailsToMongo({ customer: null });
  };

  // Backwards-compatible profile object
  const profile = customer || {
    name: '',
    email: '',
    phone: '',
    avatar: null
  };

  const updateProfile = (data) => updateCustomer(data);

  const addOrder = (newOrder) => {
    setOrders(prev => [newOrder, ...prev]);
  };

  const addAddress = (address) => {
    const newAddr = { ...address, id: `addr-${Date.now()}` };
    setAddresses(prev => {
      const next = newAddr.isDefault
        ? prev.map(a => ({ ...a, isDefault: false })).concat(newAddr)
        : [...prev, newAddr];
      syncDetailsToMongo({ addresses: next });
      return next;
    });
  };

  const updateAddress = (id, updated) => {
    setAddresses(prev => {
      const next = prev.map(a => {
        if (a.id === id) {
          return { ...a, ...updated };
        }
        if (updated.isDefault) {
          return { ...a, isDefault: false };
        }
        return a;
      });
      syncDetailsToMongo({ addresses: next });
      return next;
    });
  };

  const deleteAddress = (id) => {
    setAddresses(prev => {
      const next = prev.filter(a => a.id !== id);
      syncDetailsToMongo({ addresses: next });
      return next;
    });
  };

  const saveCustomDesign = (design) => {
    const newDesign = {
      ...design,
      id: `design-${Date.now()}`,
      createdAt: new Date().toISOString().split('T')[0]
    };
    setCustomDesigns(prev => {
      const next = [newDesign, ...prev];
      syncDetailsToMongo({ customDesigns: next });
      return next;
    });
  };

  const deleteCustomDesign = (id) => {
    setCustomDesigns(prev => {
      const next = prev.filter(d => d.id !== id);
      syncDetailsToMongo({ customDesigns: next });
      return next;
    });
  };

  return (
    <ProfileContext.Provider
      value={{
        customer,
        updateCustomer,
        clearCustomer,
        profile,
        updateProfile,
        orders,
        addOrder,
        addresses,
        addAddress,
        updateAddress,
        deleteAddress,
        customDesigns,
        saveCustomDesign,
        deleteCustomDesign
      }}
    >
      {children}
    </ProfileContext.Provider>
  );
};

export const useProfile = () => {
  const context = useContext(ProfileContext);
  if (!context) throw new Error('useProfile must be used within ProfileContext');
  return context;
};
