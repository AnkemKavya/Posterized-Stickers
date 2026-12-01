import { STORE_CONFIG } from '../config/storeConfig.js';

/**
 * Calculates cart totals including subtotal, dynamic delivery charge, and grand total.
 */
export function calculateCartTotals(items = [], deliverySettings = null) {
  const deliveryFee = Number.isFinite(Number(deliverySettings?.deliveryFee))
    ? Number(deliverySettings.deliveryFee)
    : STORE_CONFIG.deliveryFee;

  const freeDeliveryThreshold = Number.isFinite(Number(deliverySettings?.freeDeliveryThreshold))
    ? Number(deliverySettings.freeDeliveryThreshold)
    : STORE_CONFIG.freeDeliveryThreshold;

  const subtotal = items.reduce((sum, item) => {
    const unitPrice = Number(item.price) || 0;
    const qty = Number(item.quantity) || 1;
    return sum + unitPrice * qty;
  }, 0);

  const isEligibleForFreeShipping = subtotal >= freeDeliveryThreshold && subtotal > 0;
  const delivery = items.length === 0 ? 0 : (isEligibleForFreeShipping ? 0 : deliveryFee);
  const total = subtotal + delivery;

  return {
    subtotal,
    delivery,
    total,
    uniqueCount: items.length,
    itemCount: items.length,
    totalQuantity: items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0),
    isFreeDelivery: isEligibleForFreeShipping,
    freeDeliveryThreshold
  };
}
