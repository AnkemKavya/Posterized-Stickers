import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  storageService,
  StorageKeys,
  generateGuestCustomerId,
  isValidCustomerId
} from '../services/storageService';
import { getVisitorId } from '../services/visitorService';

const ProfileContext = createContext(null);

async function pushDetailsToMongo(payload) {
  const visitorId = getVisitorId();
  const res = await fetch('/api/customer/details', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    keepalive: true,
    body: JSON.stringify({ visitorId, ...payload })
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

function buildUpdatedAddressList(prevAddresses, savedCustomer) {
  const list = Array.isArray(prevAddresses) ? [...prevAddresses] : [];
  const addrLine =
    savedCustomer.address ||
    [savedCustomer.houseFlat, savedCustomer.streetArea, savedCustomer.landmark ? `Near ${savedCustomer.landmark}` : '']
      .filter(Boolean)
      .join(', ');
  if (!addrLine && !savedCustomer.pincode) return list;

  const nextPrimary = {
    isDefault: true,
    fullName: savedCustomer.name || '',
    phone: savedCustomer.phone || '',
    houseFlat: savedCustomer.houseFlat || '',
    streetArea: savedCustomer.streetArea || '',
    landmark: savedCustomer.landmark || '',
    addressLine: addrLine,
    city: savedCustomer.city || '',
    state: savedCustomer.state || '',
    pincode: savedCustomer.pincode || ''
  };

  const defaultIdx = list.findIndex(a => a.isDefault);
  if (defaultIdx >= 0) {
    list[defaultIdx] = { ...list[defaultIdx], ...nextPrimary };
    return list;
  }

  return [{ id: `addr-${Date.now()}`, ...nextPrimary }, ...list.map(a => ({ ...a, isDefault: false }))];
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

  const [profileSyncStatus, setProfileSyncStatus] = useState('idle');
  const hasHydratedMongoRef = useRef(false);

  useEffect(() => {
    if (orders.length > 0) storageService.set(StorageKeys.ORDERS, orders);
    else storageService.remove(StorageKeys.ORDERS);
  }, [orders]);

  useEffect(() => {
    if (addresses.length > 0) storageService.set(StorageKeys.ADDRESSES, addresses);
    else storageService.remove(StorageKeys.ADDRESSES);
  }, [addresses]);

  useEffect(() => {
    if (customDesigns.length > 0) storageService.set(StorageKeys.CUSTOM_DESIGNS, customDesigns);
    else storageService.remove(StorageKeys.CUSTOM_DESIGNS);
  }, [customDesigns]);

  const applyServerCustomer = useCallback((serverCustomer, serverAddresses) => {
    if (!serverCustomer) return null;
    const saved = storageService.saveCustomer({
      ...serverCustomer,
      pendingSync: false
    });
    if (saved) {
      setCustomer(saved);
      setProfileSyncStatus('synced');
      if (Array.isArray(serverAddresses)) {
        setAddresses(serverAddresses);
      } else {
        setAddresses(prev => buildUpdatedAddressList(prev, saved));
      }
    }
    return saved;
  }, []);

  // Hydrate previously saved details for THIS guest/user from MongoDB (primary source of truth)
  useEffect(() => {
    if (hasHydratedMongoRef.current) return;
    hasHydratedMongoRef.current = true;

    const visitorId = getVisitorId();
    const localCustomer = storageService.getCustomer();
    const savedCustomerId = localCustomer?.customerId || storageService.getCustomerId();

    const params = new URLSearchParams({ visitorId });
    if (isValidCustomerId(savedCustomerId)) {
      params.set('customerId', savedCustomerId);
    }

    fetch(`/api/customer/details?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store'
    })
      .then(res => (res.ok ? res.json() : null))
      .then(async (data) => {
        if (!data) {
          if (localCustomer) setProfileSyncStatus('offline');
          return;
        }

        if (!data.found) {
          return;
        }

        if (data.customer) {
          const dbTime = Date.parse(data.customer.updatedAt || data.customer.createdAt || 0);
          const localTime = Date.parse(localCustomer?.updatedAt || 0);
          const hasNewerOfflineEdit =
            Boolean(localCustomer?.pendingSync) &&
            Number.isFinite(localTime) &&
            (!Number.isFinite(dbTime) || localTime > dbTime);

          if (!hasNewerOfflineEdit) {
            applyServerCustomer(
              data.customer,
              Array.isArray(data.addresses) ? data.addresses : undefined
            );
          } else {
            // Sync offline edits only if the database record has not changed since localCustomer.syncedFromAt
            try {
              const syncRes = await pushDetailsToMongo({
                customerId: data.customer.customerId || savedCustomerId,
                customer: localCustomer,
                ifUnmodifiedSince: localCustomer.syncedFromAt || '1970-01-01T00:00:00.000Z'
              });
              if (syncRes.ok && syncRes.data?.customer) {
                applyServerCustomer(syncRes.data.customer, syncRes.data.addresses);
              } else if (syncRes.status === 409 && syncRes.data?.customer) {
                applyServerCustomer(syncRes.data.customer, syncRes.data.addresses);
              }
            } catch {
              setProfileSyncStatus('offline');
            }
          }
        } else if (data.customer === null && !localCustomer?.pendingSync) {
          // Server explicitly reports profile was cleared
          storageService.clearCustomer();
          setCustomer(null);
          setAddresses([]);
        }

        if (Array.isArray(data.customDesigns) && data.customDesigns.length > 0) {
          setCustomDesigns(data.customDesigns);
        }
      })
      .catch(() => {
        if (localCustomer) setProfileSyncStatus('offline');
      });
  }, [applyServerCustomer]);

  /**
   * Updates or saves customer details to guest-scoped localStorage & MongoDB
   */
  const updateCustomer = async (updatedData) => {
    const nowIso = new Date().toISOString();
    const existingId = customer?.customerId || storageService.getCustomerId();
    const activeCustomerId = isValidCustomerId(existingId)
      ? existingId
      : generateGuestCustomerId();

    const syncedFromAt = customer?.updatedAt || '';
    const merged = {
      ...(customer || {}),
      ...updatedData,
      customerId: activeCustomerId,
      createdAt: customer?.createdAt || nowIso,
      updatedAt: nowIso,
      lastOrderAt: customer?.lastOrderAt || updatedData?.lastOrderAt || '',
      syncedFromAt,
      pendingSync: true
    };

    const optimistic = storageService.saveCustomer(merged);
    if (!optimistic) {
      return { saved: false, syncedToDb: false, customer: null };
    }

    setCustomer(optimistic);
    const nextAddresses = buildUpdatedAddressList(addresses, optimistic);
    setAddresses(nextAddresses);
    setProfileSyncStatus('syncing');

    try {
      const res = await pushDetailsToMongo({
        customerId: activeCustomerId,
        customer: optimistic,
        addresses: nextAddresses
      });
      if (res.ok && res.data?.customer) {
        const synced = applyServerCustomer(res.data.customer, res.data.addresses);
        return { saved: true, syncedToDb: true, customer: synced || optimistic };
      }
      setProfileSyncStatus('offline');
      return { saved: true, syncedToDb: false, customer: optimistic };
    } catch {
      setProfileSyncStatus('offline');
      return { saved: true, syncedToDb: false, customer: optimistic };
    }
  };

  /**
   * Clear saved customer details from this browser and handle MongoDB record cleanly
   */
  const clearCustomer = async () => {
    const visitorId = getVisitorId();
    const activeCustomerId = customer?.customerId || storageService.getCustomerId();

    storageService.clearCustomer();
    storageService.remove(StorageKeys.ADDRESSES);
    setCustomer(null);
    setAddresses([]);
    setProfileSyncStatus('idle');

    try {
      const params = new URLSearchParams();
      if (isValidCustomerId(activeCustomerId)) {
        params.set('customerId', activeCustomerId);
      }
      if (visitorId) {
        params.set('visitorId', visitorId);
      }
      await fetch(`/api/customer/details?${params.toString()}`, {
        method: 'DELETE',
        credentials: 'include',
        keepalive: true
      });
      return { cleared: true, syncedToDb: true };
    } catch {
      return { cleared: true, syncedToDb: false };
    }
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
      pushDetailsToMongo({
        customerId: customer?.customerId || storageService.getCustomerId(),
        addresses: next
      }).catch(() => {});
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
      pushDetailsToMongo({
        customerId: customer?.customerId || storageService.getCustomerId(),
        addresses: next
      }).catch(() => {});
      return next;
    });
  };

  const deleteAddress = (id) => {
    setAddresses(prev => {
      const next = prev.filter(a => a.id !== id);
      pushDetailsToMongo({
        customerId: customer?.customerId || storageService.getCustomerId(),
        addresses: next
      }).catch(() => {});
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
      pushDetailsToMongo({
        customerId: customer?.customerId || storageService.getCustomerId(),
        customDesigns: next
      }).catch(() => {});
      return next;
    });
  };

  const deleteCustomDesign = (id) => {
    setCustomDesigns(prev => {
      const next = prev.filter(d => d.id !== id);
      pushDetailsToMongo({
        customerId: customer?.customerId || storageService.getCustomerId(),
        customDesigns: next
      }).catch(() => {});
      return next;
    });
  };

  return (
    <ProfileContext.Provider
      value={{
        customer,
        customerId: customer?.customerId || storageService.getCustomerId() || '',
        profileSyncStatus,
        applyServerCustomer,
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
