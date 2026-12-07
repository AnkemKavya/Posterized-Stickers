import { getVisitorId } from './visitorService';

/**
 * LocalStorage Service scoped per guest visitor ID with safe fallbacks and JSON parsing.
 */
export const StorageKeys = {
  CART: 'posterized_cart_v2',
  WISHLIST: 'posterized_wishlist_v2',
  RECENTLY_VIEWED: 'posterized_recent_v2',
  USER_PROFILE: 'posterized_profile_v2',
  CUSTOMER: 'posterized_customer_v2',
  CUSTOMER_ID: 'posterized_guest_customer_id_v1',
  ORDERS: 'posterized_orders_v2',
  ADDRESSES: 'posterized_addresses_v2',
  CUSTOM_DESIGNS: 'posterized_custom_designs_v2',
  SETTINGS: 'posterized_settings_v1',
  THEME: 'posterized_theme_v1'
};

const GLOBAL_KEYS = new Set([StorageKeys.SETTINGS, StorageKeys.THEME, StorageKeys.CUSTOMER_ID]);
const VALID_CUSTOMER_ID_REGEX = /^cust_[a-zA-Z0-9_-]{8,48}$/;

export function isValidCustomerId(id) {
  return VALID_CUSTOMER_ID_REGEX.test(String(id || '').trim());
}

export function generateGuestCustomerId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cust_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `cust_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`.slice(0, 21);
}

function resolveStorageKey(key) {
  if (GLOBAL_KEYS.has(key)) return key;
  const visitorId = getVisitorId();
  return `${key}:${visitorId}`;
}

export const normalizeCustomerData = (data) => {
  if (!data || typeof data !== 'object') return null;
  const rawCustomerId = typeof data.customerId === 'string' ? data.customerId.trim() : '';
  const customerId = isValidCustomerId(rawCustomerId) ? rawCustomerId : '';
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
  const houseFlat = typeof data.houseFlat === 'string' ? data.houseFlat.trim() : '';
  const streetArea = typeof data.streetArea === 'string' ? data.streetArea.trim() : '';
  const landmark = typeof data.landmark === 'string' ? data.landmark.trim() : '';
  const rawAddress = typeof data.address === 'string' ? data.address.trim() : '';
  const address =
    [houseFlat, streetArea, landmark ? `Near ${landmark}` : ''].filter(Boolean).join(', ') ||
    rawAddress;
  const city = typeof data.city === 'string' ? data.city.trim() : '';
  const state = typeof data.state === 'string' ? data.state.trim() : '';
  const pincode = typeof data.pincode === 'string' ? data.pincode.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  const createdAt = typeof data.createdAt === 'string' ? data.createdAt : '';
  const updatedAt = typeof data.updatedAt === 'string' ? data.updatedAt : '';
  const lastOrderAt = typeof data.lastOrderAt === 'string' ? data.lastOrderAt : '';
  const pendingSync = Boolean(data.pendingSync);
  const syncedFromAt = typeof data.syncedFromAt === 'string' ? data.syncedFromAt : '';

  // Return null if no identifying customer detail was provided
  if (!name && !phone && !address && !houseFlat && !streetArea && !email) return null;

  return {
    customerId,
    name,
    phone,
    houseFlat,
    streetArea,
    landmark,
    address,
    city,
    state,
    pincode,
    email,
    createdAt,
    updatedAt,
    lastOrderAt,
    ...(pendingSync ? { pendingSync: true, syncedFromAt } : {})
  };
};

export const storageService = {
  get(key, defaultValue = null) {
    try {
      const scopedKey = resolveStorageKey(key);
      const item = localStorage.getItem(scopedKey);
      if (!item) return defaultValue;
      return JSON.parse(item);
    } catch (e) {
      console.warn(`Error reading LocalStorage key "${key}":`, e);
      return defaultValue;
    }
  },

  set(key, value) {
    try {
      const scopedKey = resolveStorageKey(key);
      localStorage.setItem(scopedKey, JSON.stringify(value));
    } catch (e) {
      console.warn(`Error writing LocalStorage key "${key}":`, e);
    }
  },

  remove(key) {
    try {
      const scopedKey = resolveStorageKey(key);
      localStorage.removeItem(scopedKey);
    } catch (e) {
      console.warn(`Error removing LocalStorage key "${key}":`, e);
    }
  },

  getCustomerId() {
    try {
      const direct = localStorage.getItem(StorageKeys.CUSTOMER_ID);
      if (isValidCustomerId(direct)) return direct.trim();
      const customer = this.getCustomer();
      if (customer?.customerId && isValidCustomerId(customer.customerId)) {
        localStorage.setItem(StorageKeys.CUSTOMER_ID, customer.customerId);
        return customer.customerId;
      }
      return '';
    } catch {
      return '';
    }
  },

  saveCustomerId(customerId) {
    try {
      const clean = String(customerId || '').trim();
      if (!isValidCustomerId(clean)) return '';
      localStorage.setItem(StorageKeys.CUSTOMER_ID, clean);
      return clean;
    } catch {
      return '';
    }
  },

  clearCustomerId() {
    try {
      localStorage.removeItem(StorageKeys.CUSTOMER_ID);
    } catch (e) {
      console.warn('Error clearing customer ID from localStorage:', e);
    }
  },

  getCustomer() {
    try {
      const scopedKey = resolveStorageKey(StorageKeys.CUSTOMER);
      const item = localStorage.getItem(scopedKey);
      if (!item) return null;
      const parsed = JSON.parse(item);
      const normalized = normalizeCustomerData(parsed);
      if (normalized && !normalized.customerId) {
        const directId = localStorage.getItem(StorageKeys.CUSTOMER_ID);
        if (isValidCustomerId(directId)) {
          normalized.customerId = directId.trim();
        }
      }
      return normalized;
    } catch (e) {
      console.warn('Error reading customer from localStorage:', e);
      return null;
    }
  },

  saveCustomer(customerData) {
    try {
      const normalized = normalizeCustomerData(customerData);
      if (!normalized) return null;
      if (normalized.customerId) {
        this.saveCustomerId(normalized.customerId);
      } else {
        const existingId = this.getCustomerId();
        if (existingId) normalized.customerId = existingId;
      }
      const scopedKey = resolveStorageKey(StorageKeys.CUSTOMER);
      localStorage.setItem(scopedKey, JSON.stringify(normalized));
      return normalized;
    } catch (e) {
      console.warn('Error saving customer to localStorage:', e);
      return null;
    }
  },

  clearCustomer() {
    try {
      const scopedKey = resolveStorageKey(StorageKeys.CUSTOMER);
      localStorage.removeItem(scopedKey);
      localStorage.removeItem(StorageKeys.CUSTOMER_ID);
    } catch (e) {
      console.warn('Error clearing customer from localStorage:', e);
    }
  },

  clearDemoData() {
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('posterized') || k === 'ps_visitor_id_v1' || k === 'ps_visitor_id_v2')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => localStorage.removeItem(k));
      try {
        sessionStorage.removeItem('ps_session_id_v1');
        sessionStorage.removeItem('ps_session_id_v2');
      } catch {
        // Ignore sessionStorage errors
      }
      return true;
    } catch (e) {
      console.error('Error clearing shopping data:', e);
      return false;
    }
  }
};
