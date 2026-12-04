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
  ORDERS: 'posterized_orders_v2',
  ADDRESSES: 'posterized_addresses_v2',
  CUSTOM_DESIGNS: 'posterized_custom_designs_v2',
  SETTINGS: 'posterized_settings_v1',
  THEME: 'posterized_theme_v1'
};

const GLOBAL_KEYS = new Set([StorageKeys.SETTINGS, StorageKeys.THEME]);

function resolveStorageKey(key) {
  if (GLOBAL_KEYS.has(key)) return key;
  const visitorId = getVisitorId();
  return `${key}:${visitorId}`;
}

export const normalizeCustomerData = (data) => {
  if (!data || typeof data !== 'object') return null;
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
  const houseFlat = typeof data.houseFlat === 'string' ? data.houseFlat.trim() : '';
  const streetArea = typeof data.streetArea === 'string' ? data.streetArea.trim() : '';
  const landmark = typeof data.landmark === 'string' ? data.landmark.trim() : '';
  const rawAddress = typeof data.address === 'string' ? data.address.trim() : '';
  const address =
    rawAddress ||
    [houseFlat, streetArea, landmark ? `Near ${landmark}` : ''].filter(Boolean).join(', ');
  const city = typeof data.city === 'string' ? data.city.trim() : '';
  const state = typeof data.state === 'string' ? data.state.trim() : '';
  const pincode = typeof data.pincode === 'string' ? data.pincode.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';

  // Return null if no identifying customer detail was provided
  if (!name && !phone && !address && !houseFlat && !streetArea && !email) return null;

  return {
    name,
    phone,
    houseFlat,
    streetArea,
    landmark,
    address,
    city,
    state,
    pincode,
    email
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

  getCustomer() {
    try {
      const scopedKey = resolveStorageKey(StorageKeys.CUSTOMER);
      const item = localStorage.getItem(scopedKey);
      if (!item) return null;
      const parsed = JSON.parse(item);
      return normalizeCustomerData(parsed);
    } catch (e) {
      console.warn('Error reading customer from localStorage:', e);
      return null;
    }
  },

  saveCustomer(customerData) {
    try {
      const normalized = normalizeCustomerData(customerData);
      if (!normalized) return null;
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
