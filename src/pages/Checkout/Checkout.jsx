import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageCircle,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  AlertCircle,
  ExternalLink,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useProfile } from '../../context/ProfileContext';
import { whatsappService } from '../../services/whatsappService';
import { getVisitorId } from '../../services/visitorService';
import { isValidIndianPincode, lookupIndianPincode } from '../../services/pincodeService';
import { formatPrice } from '../../utils/currency';
import { STORE_CONFIG } from '../../config/storeConfig';
import './Checkout.css';

export const Checkout = () => {
  const { cartItems, totals, removeOrderedItems } = useCart();
  const { customer, customerId, applyServerCustomer, updateCustomer, addresses, addOrder } = useProfile();

  // Only use details previously saved by THIS guest/user (never defaults for new guests)
  const defaultAddr = addresses.find(a => a.isDefault) || addresses[0] || null;

  const [customerDetails, setCustomerDetails] = useState(() => ({
    name: customer?.name || defaultAddr?.fullName || '',
    phone: customer?.phone || defaultAddr?.phone || '',
    houseFlat: customer?.houseFlat || defaultAddr?.houseFlat || '',
    streetArea: customer?.streetArea || defaultAddr?.streetArea || customer?.address || defaultAddr?.addressLine || '',
    landmark: customer?.landmark || defaultAddr?.landmark || '',
    pincode: customer?.pincode || defaultAddr?.pincode || '',
    city: customer?.city || defaultAddr?.city || '',
    state: customer?.state || defaultAddr?.state || '',
    email: customer?.email || '',
    notes: ''
  }));

  const [saveProfile, setSaveProfile] = useState(true);
  const [showOptionalExtras, setShowOptionalExtras] = useState(Boolean(customer?.email));
  const [errors, setErrors] = useState({});
  const [isCopied, setIsCopied] = useState(false);

  // Order submission & duplicate-click protection state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState(null);
  const isSubmittingRef = useRef(false);

  // Direct India Post internet pincode lookup state
  const [isLookingUpPincode, setIsLookingUpPincode] = useState(false);
  const [pincodeStatus, setPincodeStatus] = useState(null); // { type: 'success' | 'error' | 'unavailable', message: string }
  const lookupAbortRef = useRef(null);
  const lastFetchedPinRef = useRef('');
  const hasUserEditedRef = useRef(false);

  // Sync returning guest's hydrated profile once if user hasn't typed yet
  useEffect(() => {
    if (hasUserEditedRef.current) return;
    if (!customer && !defaultAddr) {
      setCustomerDetails(prev => ({
        ...prev,
        name: '',
        phone: '',
        houseFlat: '',
        streetArea: '',
        landmark: '',
        pincode: '',
        city: '',
        state: '',
        email: ''
      }));
      return;
    }

    setCustomerDetails(prev => ({
      ...prev,
      name: customer?.name || defaultAddr?.fullName || '',
      phone: customer?.phone || defaultAddr?.phone || '',
      houseFlat: customer?.houseFlat || defaultAddr?.houseFlat || '',
      streetArea:
        customer?.streetArea ||
        defaultAddr?.streetArea ||
        customer?.address ||
        defaultAddr?.addressLine ||
        '',
      landmark: customer?.landmark || defaultAddr?.landmark || '',
      pincode: customer?.pincode || defaultAddr?.pincode || '',
      city: customer?.city || defaultAddr?.city || '',
      state: customer?.state || defaultAddr?.state || '',
      email: customer?.email || ''
    }));
    if (customer?.email) {
      setShowOptionalExtras(true);
    }
  }, [customer, defaultAddr]);

  // Cleanup any in-flight pincode request on unmount
  useEffect(() => {
    return () => {
      if (lookupAbortRef.current) {
        lookupAbortRef.current.abort();
      }
    };
  }, []);

  // Show confirmed post-order screen even after cart items are cleared automatically
  if (submittedOrder) {
    return (
      <div className="checkout-page-container">
        <div className="order-success-card">
          <div className="order-success-icon">
            <CheckCircle2 size={34} color="#16a34a" />
          </div>
          <h1 className="order-success-title">Order Recorded Successfully!</h1>
          <p className="order-success-sub">
            Order <strong>{submittedOrder.orderId}</strong> for{' '}
            <strong>{formatPrice(submittedOrder.total)}</strong> has been saved and your cart has been cleared.
          </p>

          <p className="order-success-note">
            {submittedOrder.popupBlocked
              ? 'Your browser paused automatic redirect. Tap the green button below to open your pre-filled WhatsApp order message and hit Send.'
              : 'Please tap Send inside your WhatsApp chat to finalize delivery with our print desk.'}
          </p>

          <div className="order-success-actions">
            <a
              href={submittedOrder.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-whatsapp btn-lg order-wa-cta"
            >
              <MessageCircle size={20} />
              <span>Continue to WhatsApp Chat</span>
              <ExternalLink size={16} />
            </a>

            <div className="order-success-secondary-links">
              <Link to="/profile/orders" className="btn btn-secondary btn-sm">
                View My Orders
              </Link>
              <Link to="/posters" className="btn btn-primary btn-sm">
                Continue Shopping
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (cartItems.length === 0) {
    return (
      <div className="checkout-page-container">
        <div className="empty-checkout-notice">
          <h2>Your cart has no items.</h2>
          <p>Please add products before checking out.</p>
          <Link to="/posters" className="btn btn-primary">Browse Posters</Link>
        </div>
      </div>
    );
  }

  const updateField = (field, value) => {
    hasUserEditedRef.current = true;
    setSubmitError('');
    setCustomerDetails(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const handlePhoneChange = (rawVal) => {
    const cleaned = rawVal.replace(/[^\d+\s-]/g, '').slice(0, 14);
    updateField('phone', cleaned);
  };

  const runPincodeLookup = async (pin) => {
    if (lookupAbortRef.current) {
      lookupAbortRef.current.abort();
    }

    if (!isValidIndianPincode(pin)) {
      const msg = 'Enter a valid 6-digit Indian pincode (cannot start with 0).';
      lastFetchedPinRef.current = '';
      setIsLookingUpPincode(false);
      setPincodeStatus({ type: 'error', message: msg });
      setErrors(prev => ({ ...prev, pincode: msg }));
      return;
    }

    // Avoid redundant repeated requests for the same already-verified 6-digit pincode
    if (lastFetchedPinRef.current === pin) {
      return;
    }

    const controller = new AbortController();
    lookupAbortRef.current = controller;
    setIsLookingUpPincode(true);
    setPincodeStatus(null);

    try {
      const locationData = await lookupIndianPincode(pin, { signal: controller.signal });
      if (controller.signal.aborted) return;

      lastFetchedPinRef.current = pin;
      setCustomerDetails(prev => ({
        ...prev,
        city: locationData.city || prev.city,
        state: locationData.state || prev.state
      }));
      setErrors(prev => ({
        ...prev,
        pincode: '',
        city: '',
        state: ''
      }));
      setPincodeStatus({
        type: 'success',
        message: `Detected: ${locationData.city}, ${locationData.state} (editable)`
      });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      lastFetchedPinRef.current = '';

      const isInvalidOrNotFound = err?.code === 'INVALID' || err?.code === 'NOT_FOUND';
      const msg = err?.message || 'Unable to verify pincode right now. Enter City and State manually.';

      setPincodeStatus({
        type: isInvalidOrNotFound ? 'error' : 'unavailable',
        message: msg
      });

      if (isInvalidOrNotFound) {
        setErrors(prev => ({ ...prev, pincode: msg }));
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsLookingUpPincode(false);
      }
    }
  };

  const handlePincodeChange = (rawVal) => {
    hasUserEditedRef.current = true;
    setSubmitError('');
    const digitsOnly = rawVal.replace(/\D/g, '').slice(0, 6);
    setCustomerDetails(prev => ({ ...prev, pincode: digitsOnly }));

    if (errors.pincode) {
      setErrors(prev => ({ ...prev, pincode: '' }));
    }

    if (digitsOnly.length < 6) {
      if (lookupAbortRef.current) lookupAbortRef.current.abort();
      lastFetchedPinRef.current = '';
      setIsLookingUpPincode(false);
      setPincodeStatus(null);
      return;
    }

    runPincodeLookup(digitsOnly);
  };

  const validateForm = () => {
    const errs = {};
    const digitsPhone = customerDetails.phone.replace(/\D/g, '');
    const normalizedPhone = digitsPhone.length === 12 && digitsPhone.startsWith('91')
      ? digitsPhone.slice(2)
      : digitsPhone;

    if (!customerDetails.name.trim()) {
      errs.name = 'Full name is required';
    }
    if (!normalizedPhone || normalizedPhone.length !== 10) {
      errs.phone = 'Enter a valid 10-digit mobile number';
    }
    if (customerDetails.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerDetails.email.trim())) {
      errs.email = 'Enter a valid email address';
    }
    if (!customerDetails.houseFlat.trim()) {
      errs.houseFlat = 'Flat / House number is required';
    }
    if (!customerDetails.streetArea.trim()) {
      errs.streetArea = 'Area / Street is required';
    }
    if (!isValidIndianPincode(customerDetails.pincode)) {
      errs.pincode = 'Enter a valid 6-digit Indian pincode';
    } else if (pincodeStatus?.type === 'error') {
      errs.pincode = pincodeStatus.message;
    }
    if (!customerDetails.city.trim()) {
      errs.city = 'City is required';
    }
    if (!customerDetails.state.trim()) {
      errs.state = 'State is required';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const combinedAddress = [
    customerDetails.houseFlat.trim(),
    customerDetails.streetArea.trim(),
    customerDetails.landmark.trim() ? `Near ${customerDetails.landmark.trim()}` : ''
  ]
    .filter(Boolean)
    .join(', ');

  const previewMessage = whatsappService.generateOrderMessage({
    cartItems,
    customerDetails: {
      ...customerDetails,
      address: combinedAddress
    },
    totals
  });

  const handleSendWhatsAppOrder = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    if (!validateForm()) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError('');

    const submittedItems = [...cartItems];
    const orderedCartItemIds = submittedItems.map(item => item.cartItemId);
    const submittedTotals = { ...totals };

    const customerToSave = {
      name: customerDetails.name.trim(),
      phone: customerDetails.phone.trim(),
      email: customerDetails.email.trim(),
      houseFlat: customerDetails.houseFlat.trim(),
      streetArea: customerDetails.streetArea.trim(),
      landmark: customerDetails.landmark.trim(),
      address: combinedAddress,
      pincode: customerDetails.pincode.trim(),
      city: customerDetails.city.trim(),
      state: customerDetails.state.trim()
    };

    const generatedOrderId = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
    const baseMessage = whatsappService.generateOrderMessage({
      orderId: generatedOrderId,
      cartItems: submittedItems,
      customerDetails: customerToSave,
      totals: submittedTotals
    });

    try {
      // 1. Save & confirm the order record FIRST (do not clear cart if save fails)
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: generatedOrderId,
          customerDetails: {
            ...customerToSave,
            notes: customerDetails.notes.trim()
          },
          items: submittedItems,
          totals: submittedTotals,
          whatsappNumber: STORE_CONFIG.whatsappNumber,
          whatsappMessage: baseMessage,
          visitorId: getVisitorId(),
          ...(customerId ? { customerId } : {}),
          saveProfile
        })
      });

      const savedData = await response.json().catch(() => ({}));
      if (!response.ok || !savedData?.orderId) {
        throw new Error(
          savedData?.error || 'Could not save your order right now. Please try again.'
        );
      }

      const finalOrderId = savedData.orderId;
      const finalMessage = finalOrderId === generatedOrderId
        ? baseMessage
        : whatsappService.generateOrderMessage({
            orderId: finalOrderId,
            cartItems: submittedItems,
            customerDetails: customerToSave,
            totals: submittedTotals
          });
      const whatsappUrl = whatsappService.getWhatsAppUrl(finalMessage);

      // 2. Persist guest details (MongoDB + LocalStorage) ONLY if customer opted in to save profile
      if (saveProfile) {
        if (savedData.customer) {
          applyServerCustomer(savedData.customer);
        } else {
          await updateCustomer({
            ...customerToSave,
            ...(savedData.customerId ? { customerId: savedData.customerId } : {})
          });
        }
      }
      addOrder({
        orderId: finalOrderId,
        date: savedData.orderDate || new Date().toISOString().split('T')[0],
        status: savedData.status || 'Pending WhatsApp confirmation',
        total: submittedTotals.total,
        itemsCount: submittedTotals.itemCount,
        items: submittedItems.map(i => ({
          title: i.title,
          size: i.selectedSize,
          qty: i.quantity,
          price: i.price,
          isCustom: i.isCustom
        }))
      });

      // 3. Open WhatsApp handoff and mark confirmation state before clearing cart items
      const waWin = window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      setSubmittedOrder({
        orderId: finalOrderId,
        total: submittedTotals.total,
        itemCount: submittedTotals.itemCount,
        whatsappUrl,
        customerName: customerToSave.name,
        popupBlocked: !waWin
      });

      // 4. Clear ONLY the successfully ordered items from the cart immediately
      await removeOrderedItems(orderedCartItemIds);
    } catch (err) {
      setSubmitError(
        err?.message || 'Order could not be placed. Please check your connection and try again.'
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(previewMessage);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2400);
  };

  return (
    <div className="checkout-page-container">
      {/* Checkout Header */}
      <div className="checkout-header">
        <h1 className="checkout-title">Checkout</h1>
        <p className="checkout-sub">
          Enter your contact details and delivery address to send your order via WhatsApp.
        </p>
      </div>

      <div className="checkout-grid">
        {/* Order Summary Column */}
        <div className="checkout-summary-column">
          <div className="checkout-panel-card">
            <h3 className="panel-title">Order Summary ({totals.itemCount} items)</h3>

            <div className="checkout-items-list">
              {cartItems.map((item) => (
                <div key={item.cartItemId} className="checkout-item-compact">
                  <img src={item.image} alt={item.title} className="checkout-thumb" />
                  <div className="checkout-item-meta">
                    <span className="co-item-title">{item.title}</span>
                    <span className="co-item-sub">
                      Size: {item.selectedSize} &bull; Qty: {item.quantity}
                    </span>
                    {item.isCustom && item.customText && (
                      <span className="co-item-custom">"{item.customText}"</span>
                    )}
                  </div>
                  <span className="co-item-price">
                    {formatPrice(item.price * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="checkout-totals-box">
              <div className="co-total-row">
                <span>Subtotal</span>
                <span>{formatPrice(totals.subtotal)}</span>
              </div>
              <div className="co-total-row">
                <span>Delivery</span>
                <span>{totals.delivery === 0 ? 'FREE' : formatPrice(totals.delivery)}</span>
              </div>
              <div className="co-total-divider" />
              <div className="co-total-row co-grand-total">
                <span>Total</span>
                <span>{formatPrice(totals.total)}</span>
              </div>
            </div>

            {/* Live Message Preview */}
            <div className="whatsapp-preview-box">
              <div className="preview-box-header">
                <span>WhatsApp Message Preview</span>
                <button
                  type="button"
                  className="copy-btn"
                  onClick={handleCopyMessage}
                >
                  <Copy size={12} />
                  <span>{isCopied ? 'Copied!' : 'Copy'}</span>
                </button>
              </div>
              <pre className="message-pre-text">{previewMessage}</pre>
            </div>
          </div>
        </div>

        {/* Amazon-style Compact Address & Contact Form */}
        <div className="checkout-form-column">
          <form className="checkout-panel-card" onSubmit={handleSendWhatsAppOrder} noValidate>
            {submitError && (
              <div className="checkout-error-banner" role="alert">
                <AlertCircle size={18} />
                <div>
                  <strong>Order not sent</strong>
                  <p>{submitError}</p>
                </div>
              </div>
            )}

            {/* Section 1: Contact Details */}
            <div className="checkout-form-section">
              <div className="form-section-head-row">
                <h3 className="form-section-heading">Contact Details</h3>
                {customer && (
                  <Link to="/profile" className="saved-profile-hint-link">
                    Saved profile loaded · Manage
                  </Link>
                )}
              </div>

              <div className="form-fields-grid">
                <div className="form-field">
                  <label htmlFor="co-name" className="field-label">Full Name *</label>
                  <input
                    id="co-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Your full name"
                    value={customerDetails.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    className={`field-input ${errors.name ? 'error' : ''}`}
                    required
                  />
                  {errors.name && <span className="field-error-text">{errors.name}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="co-phone" className="field-label">Mobile Number *</label>
                  <input
                    id="co-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="10-digit WhatsApp number"
                    value={customerDetails.phone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    className={`field-input ${errors.phone ? 'error' : ''}`}
                    required
                  />
                  {errors.phone && <span className="field-error-text">{errors.phone}</span>}
                </div>
              </div>
            </div>

            {/* Section 2: Delivery Address */}
            <div className="checkout-form-section">
              <h3 className="form-section-heading">Delivery Address</h3>

              <div className="form-fields-grid">
                <div className="form-field full-width">
                  <label htmlFor="co-house" className="field-label">Flat / House Number *</label>
                  <input
                    id="co-house"
                    type="text"
                    autoComplete="address-line1"
                    placeholder="Flat, House no., Building, Apartment"
                    value={customerDetails.houseFlat}
                    onChange={(e) => updateField('houseFlat', e.target.value)}
                    className={`field-input ${errors.houseFlat ? 'error' : ''}`}
                    required
                  />
                  {errors.houseFlat && <span className="field-error-text">{errors.houseFlat}</span>}
                </div>

                <div className="form-field full-width">
                  <label htmlFor="co-street" className="field-label">Area / Street *</label>
                  <input
                    id="co-street"
                    type="text"
                    autoComplete="address-line2"
                    placeholder="Area, Colony, Street, Sector"
                    value={customerDetails.streetArea}
                    onChange={(e) => updateField('streetArea', e.target.value)}
                    className={`field-input ${errors.streetArea ? 'error' : ''}`}
                    required
                  />
                  {errors.streetArea && <span className="field-error-text">{errors.streetArea}</span>}
                </div>

                <div className="form-field full-width">
                  <label htmlFor="co-landmark" className="field-label">Landmark (Optional)</label>
                  <input
                    id="co-landmark"
                    type="text"
                    placeholder="Near metro, park, or temple"
                    value={customerDetails.landmark}
                    onChange={(e) => updateField('landmark', e.target.value)}
                    className="field-input"
                  />
                </div>

                <div className="form-field full-width">
                  <label htmlFor="co-pincode" className="field-label">Pincode *</label>
                  <div className="pincode-input-row">
                    <input
                      id="co-pincode"
                      type="text"
                      inputMode="numeric"
                      autoComplete="postal-code"
                      placeholder="6-digit Indian pincode (e.g. 560038)"
                      maxLength={6}
                      value={customerDetails.pincode}
                      onChange={(e) => handlePincodeChange(e.target.value)}
                      className={`field-input ${errors.pincode ? 'error' : ''}`}
                      required
                    />
                    {isLookingUpPincode && (
                      <span className="pincode-loading-pill">
                        <Loader2 size={13} className="pincode-spin" />
                        <span>Looking up...</span>
                      </span>
                    )}
                  </div>
                  {errors.pincode && <span className="field-error-text">{errors.pincode}</span>}
                  {!errors.pincode && pincodeStatus?.type === 'success' && (
                    <span className="pincode-status-success">
                      <MapPin size={12} />
                      <span>{pincodeStatus.message}</span>
                    </span>
                  )}
                  {!errors.pincode && pincodeStatus?.type === 'unavailable' && (
                    <span className="pincode-status-warn">{pincodeStatus.message}</span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="co-city" className="field-label">City *</label>
                  <input
                    id="co-city"
                    type="text"
                    autoComplete="address-level2"
                    placeholder="Auto-filled from pincode"
                    value={customerDetails.city}
                    onChange={(e) => updateField('city', e.target.value)}
                    className={`field-input ${errors.city ? 'error' : ''}`}
                    required
                  />
                  {errors.city && <span className="field-error-text">{errors.city}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="co-state" className="field-label">State *</label>
                  <input
                    id="co-state"
                    type="text"
                    autoComplete="address-level1"
                    placeholder="Auto-filled from pincode"
                    value={customerDetails.state}
                    onChange={(e) => updateField('state', e.target.value)}
                    className={`field-input ${errors.state ? 'error' : ''}`}
                    required
                  />
                  {errors.state && <span className="field-error-text">{errors.state}</span>}
                </div>
              </div>
            </div>

            {/* Optional Email / Delivery Note Toggle (keeps default form compact & uncluttered) */}
            <div className="optional-extras-wrap">
              <button
                type="button"
                className="optional-extras-toggle"
                onClick={() => setShowOptionalExtras(prev => !prev)}
                aria-expanded={showOptionalExtras}
              >
                <span>Add Email or Order Note (Optional)</span>
                {showOptionalExtras ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {showOptionalExtras && (
                <div className="form-fields-grid optional-extras-fields">
                  <div className="form-field">
                    <label htmlFor="co-email" className="field-label">Email (Optional)</label>
                    <input
                      id="co-email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={customerDetails.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      className={`field-input ${errors.email ? 'error' : ''}`}
                    />
                    {errors.email && <span className="field-error-text">{errors.email}</span>}
                  </div>

                  <div className="form-field">
                    <label htmlFor="co-notes" className="field-label">Order Note (Optional)</label>
                    <input
                      id="co-notes"
                      type="text"
                      placeholder="Gift note or delivery instruction"
                      value={customerDetails.notes}
                      onChange={(e) => updateField('notes', e.target.value)}
                      className="field-input"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Save Profile Option */}
            <label className="save-profile-checkbox-row" htmlFor="co-save-profile">
              <input
                id="co-save-profile"
                type="checkbox"
                checked={saveProfile}
                onChange={(e) => setSaveProfile(e.target.checked)}
              />
              <span>
                {customer?.customerId
                  ? 'Save & update my guest profile on this device for future orders'
                  : 'Save my profile & delivery address on this device for faster future checkouts'}
              </span>
            </label>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn btn-whatsapp btn-lg checkout-submit-btn"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={18} className="pincode-spin" />
                  <span>Saving Order...</span>
                </>
              ) : (
                <>
                  <MessageCircle size={20} />
                  <span>Send Order on WhatsApp &bull; {formatPrice(totals.total)}</span>
                </>
              )}
            </button>

            <div className="checkout-disclaimer">
              <ShieldCheck size={16} />
              <p>
                <strong>No account needed &amp; no payment charged here.</strong> Your order details are saved and sent directly to WhatsApp so our print team can confirm fulfillment.
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
