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
  // Always start empty for a new guest; scoped per guest visitor ID
  const [customer, setCustomer] = useState(() => {
    return storageService.getCustomer();
  });

  const [orders, setOrders] = useState(() => {
    const stored = storageService.get(StorageKeys.ORDERS, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [addresses, setAddresses] = useState(() => {
    const stored = storageService.get(StorageKeys.ADDRESSES, []);
    return Array.isArray(stored) ? stored : [];
  });

  const [customDesigns, setCustomDesigns] = useState(() => {
    const stored = storageService.get(StorageKeys.CUSTOM_DESIGNS, []);
    return Array.isArray(stored) ? stored : [];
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

  // Hydrate previously saved details for THIS guest/user only (never write empty profile on mount)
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
        if (!data?.found) return;
        if (data.customer) {
          const saved = storageService.saveCustomer(data.customer);
          setCustomer(saved);
        }
        if (Array.isArray(data.addresses) && data.addresses.length > 0) {
          setAddresses(data.addresses);
        }
        if (Array.isArray(data.customDesigns) && data.customDesigns.length > 0) {
          setCustomDesigns(data.customDesigns);
        }
      })
      .catch(() => {});
  }, []);

  /**
   * Updates or saves customer details to guest-scoped localStorage & MongoDB
   */
  const updateCustomer = (updatedData) => {
    const merged = customer ? { ...customer, ...updatedData } : { ...updatedData };
    const saved = storageService.saveCustomer(merged);
    if (saved) {
      setCustomer(saved);

      let nextAddresses = addresses;
      if (saved.address || saved.houseFlat || saved.streetArea) {
        const addrLine = saved.address || [saved.houseFlat, saved.streetArea].filter(Boolean).join(', ');
        const exists = addresses.some(
          a => a.addressLine === addrLine && a.pincode === saved.pincode
        );
        if (!exists && addrLine) {
          nextAddresses = [
            {
              id: `addr-${Date.now()}`,
              isDefault: addresses.length === 0,
              fullName: saved.name || '',
              phone: saved.phone || '',
              houseFlat: saved.houseFlat || '',
              streetArea: saved.streetArea || '',
              landmark: saved.landmark || '',
              addressLine: addrLine,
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
