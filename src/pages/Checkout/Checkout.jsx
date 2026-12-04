import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageCircle,
  ShieldCheck,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useProfile } from '../../context/ProfileContext';
import { whatsappService } from '../../services/whatsappService';
import { getVisitorId } from '../../services/visitorService';
import { formatPrice } from '../../utils/currency';
import { STORE_CONFIG } from '../../config/storeConfig';
import './Checkout.css';

export const Checkout = () => {
  const { cartItems, totals } = useCart();
  const { customer, updateCustomer, addresses, addOrder } = useProfile();

  // Only use details previously saved by THIS guest/user (never defaults for new guests)
  const defaultAddr = addresses.find(a => a.isDefault) || addresses[0] || null;

  const [customerDetails, setCustomerDetails] = useState(() => ({
    name: customer?.name || defaultAddr?.fullName || '',
    phone: customer?.phone || defaultAddr?.phone || '',
    email: customer?.email || '',
    houseFlat: customer?.houseFlat || defaultAddr?.houseFlat || '',
    streetArea: customer?.streetArea || defaultAddr?.streetArea || customer?.address || defaultAddr?.addressLine || '',
    landmark: customer?.landmark || defaultAddr?.landmark || '',
    pincode: customer?.pincode || defaultAddr?.pincode || '',
    city: customer?.city || defaultAddr?.city || '',
    state: customer?.state || defaultAddr?.state || '',
    notes: ''
  }));

  const [errors, setErrors] = useState({});
  const [isCopied, setIsCopied] = useState(false);
  const [orderSentNotice, setOrderSentNotice] = useState(false);

  // Pincode autofill state
  const [isLookingUpPincode, setIsLookingUpPincode] = useState(false);
  const [pincodeStatus, setPincodeStatus] = useState(null); // { type: 'success' | 'error' | 'unavailable', message: string }
  const lookupAbortRef = useRef(null);
  const hasUserEditedRef = useRef(false);

  // Sync returning guest's hydrated profile once if user hasn't typed yet
  useEffect(() => {
    if (hasUserEditedRef.current) return;
    if (!customer && !defaultAddr) return;

    setCustomerDetails(prev => ({
      ...prev,
      name: prev.name || customer?.name || defaultAddr?.fullName || '',
      phone: prev.phone || customer?.phone || defaultAddr?.phone || '',
      email: prev.email || customer?.email || '',
      houseFlat: prev.houseFlat || customer?.houseFlat || defaultAddr?.houseFlat || '',
      streetArea: prev.streetArea || customer?.streetArea || defaultAddr?.streetArea || customer?.address || defaultAddr?.addressLine || '',
      landmark: prev.landmark || customer?.landmark || defaultAddr?.landmark || '',
      pincode: prev.pincode || customer?.pincode || defaultAddr?.pincode || '',
      city: prev.city || customer?.city || defaultAddr?.city || '',
      state: prev.state || customer?.state || defaultAddr?.state || ''
    }));
  }, [customer, defaultAddr]);

  // Cleanup any in-flight pincode request on unmount
  useEffect(() => {
    return () => {
      if (lookupAbortRef.current) {
        lookupAbortRef.current.abort();
      }
    };
  }, []);

  if (cartItems.length === 0) {
    return (
      <div className="empty-checkout-notice">
        <h2>Your cart has no items.</h2>
        <p>Please add products before checking out.</p>
        <Link to="/posters" className="btn btn-primary">Browse Posters</Link>
      </div>
    );
  }

  const updateField = (field, value) => {
    hasUserEditedRef.current = true;
    setCustomerDetails(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const lookupPincode = async (pin) => {
    if (lookupAbortRef.current) {
      lookupAbortRef.current.abort();
    }

    if (!/^[1-9][0-9]{5}$/.test(pin)) {
      const msg = 'Please enter a valid 6-digit Indian PIN code (cannot start with 0).';
      setPincodeStatus({ type: 'error', message: msg });
      setErrors(prev => ({ ...prev, pincode: msg }));
      return;
    }

    const controller = new AbortController();
    lookupAbortRef.current = controller;
    setIsLookingUpPincode(true);
    setPincodeStatus(null);

    try {
      const res = await fetch(`/api/pincode/${pin}`, {
        signal: controller.signal
      });
      const data = await res.json().catch(() => ({}));

      if (controller.signal.aborted) return;

      if (!res.ok) {
        const msg = data.error || 'PIN code not found or unavailable.';
        setPincodeStatus({
          type: res.status === 404 || res.status === 400 ? 'error' : 'unavailable',
          message: msg
        });
        if (res.status === 404 || res.status === 400) {
          setErrors(prev => ({ ...prev, pincode: msg }));
        }
        return;
      }

      setCustomerDetails(prev => ({
        ...prev,
        city: data.city || prev.city,
        state: data.state || prev.state
      }));
      setErrors(prev => ({
        ...prev,
        pincode: '',
        city: '',
        state: ''
      }));
      setPincodeStatus({
        type: 'success',
        message: `Auto-filled: ${data.city}, ${data.state} (editable)`
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      setPincodeStatus({
        type: 'unavailable',
        message: 'Unable to fetch PIN code details right now. Please enter City and State manually.'
      });
    } finally {
      if (!controller.signal.aborted) {
        setIsLookingUpPincode(false);
      }
    }
  };

  const handlePincodeChange = (rawVal) => {
    hasUserEditedRef.current = true;
    const digitsOnly = rawVal.replace(/\D/g, '').slice(0, 6);
    setCustomerDetails(prev => ({ ...prev, pincode: digitsOnly }));

    if (errors.pincode) {
      setErrors(prev => ({ ...prev, pincode: '' }));
    }

    if (digitsOnly.length < 6) {
      if (lookupAbortRef.current) lookupAbortRef.current.abort();
      setIsLookingUpPincode(false);
      setPincodeStatus(null);
      return;
    }

    lookupPincode(digitsOnly);
  };

  const validateForm = () => {
    const errs = {};
    const cleanPhone = customerDetails.phone.replace(/[^0-9]/g, '');

    if (!customerDetails.name.trim()) {
      errs.name = 'Full name is required';
    }
    if (!cleanPhone || cleanPhone.length < 10) {
      errs.phone = 'Valid 10-digit mobile number is required';
    }
    if (customerDetails.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerDetails.email.trim())) {
      errs.email = 'Please enter a valid email address';
    }
    if (!customerDetails.houseFlat.trim()) {
      errs.houseFlat = 'House / Flat number is required';
    }
    if (!customerDetails.streetArea.trim()) {
      errs.streetArea = 'Street / Area is required';
    }
    if (!/^[1-9][0-9]{5}$/.test(customerDetails.pincode.trim())) {
      errs.pincode = 'Valid 6-digit Indian PIN code is required';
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

  const handleSendWhatsAppOrder = (e) => {
    e.preventDefault();
    if (!validateForm()) return;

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

    // Persist customer details for this guest session & MongoDB only after explicit submission
    updateCustomer(customerToSave);

    const orderId = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
    addOrder({
      orderId,
      date: new Date().toISOString().split('T')[0],
      status: 'Pending WhatsApp confirmation',
      total: totals.total,
      itemsCount: totals.itemCount,
      items: cartItems.map(i => ({
        title: i.title,
        size: i.selectedSize,
        qty: i.quantity,
        price: i.price,
        isCustom: i.isCustom
      }))
    });

    // Open WhatsApp synchronously within user submit gesture so popups are never blocked
    whatsappService.openWhatsApp(previewMessage);
    setOrderSentNotice(true);

    // Record order in backend MongoDB database for Admin Orders workflow
    try {
      fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          orderId,
          customerDetails: {
            ...customerToSave,
            notes: customerDetails.notes.trim()
          },
          items: cartItems,
          totals,
          whatsappNumber: STORE_CONFIG.whatsappNumber,
          whatsappMessage: previewMessage,
          visitorId: getVisitorId()
        })
      }).catch(() => {});
    } catch {
      // Do not interrupt WhatsApp customer ordering flow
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
        <Link to="/cart" className="back-to-cart-link">
          <ArrowLeft size={16} />
          <span>Return to Cart</span>
        </Link>
        <h1 className="checkout-title">Order on WhatsApp</h1>
        <p className="checkout-sub">
          Verify your order &amp; delivery details below. We'll generate your pre-formatted order message and open WhatsApp for instant fulfillment.
        </p>
      </div>

      {orderSentNotice && (
        <div className="order-sent-banner">
          <CheckCircle2 size={20} color="#16a34a" />
          <div>
            <h4>WhatsApp Link Generated!</h4>
            <p>
              Please press <strong>Send</strong> inside your WhatsApp chat window to deliver your order to our print team. The seller will verify stock and share payment options directly.
            </p>
          </div>
        </div>
      )}

      <div className="checkout-grid">
        {/* Left Column: Order Summary Details */}
        <div className="checkout-summary-column">
          <div className="checkout-panel-card">
            <h3 className="panel-title">Order Review ({totals.itemCount} items)</h3>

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
                <span>Estimated Delivery</span>
                <span>{totals.delivery === 0 ? 'FREE' : formatPrice(totals.delivery)}</span>
              </div>
              <div className="co-total-divider" />
              <div className="co-total-row co-grand-total">
                <span>Grand Total</span>
                <span>{formatPrice(totals.total)}</span>
              </div>
            </div>

            {/* Live Message Preview Accordion */}
            <div className="whatsapp-preview-box">
              <div className="preview-box-header">
                <span>Pre-filled WhatsApp Message Preview</span>
                <button
                  type="button"
                  className="copy-btn"
                  onClick={handleCopyMessage}
                >
                  <Copy size={12} />
                  <span>{isCopied ? 'Copied!' : 'Copy Text'}</span>
                </button>
              </div>
              <pre className="message-pre-text">{previewMessage}</pre>
            </div>
          </div>
        </div>

        {/* Right Column: Customer Details Form */}
        <div className="checkout-form-column">
          <form className="checkout-panel-card" onSubmit={handleSendWhatsAppOrder} noValidate>
            <h3 className="panel-title">Delivery &amp; Customer Details</h3>

            <div className="form-fields-grid">
              <div className="form-field">
                <label htmlFor="co-name" className="field-label">Full Name *</label>
                <input
                  id="co-name"
                  type="text"
                  placeholder="Enter your full name"
                  value={customerDetails.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  className={`field-input ${errors.name ? 'error' : ''}`}
                />
                {errors.name && <span className="field-error-text">{errors.name}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="co-phone" className="field-label">Mobile Number *</label>
                <input
                  id="co-phone"
                  type="tel"
                  placeholder="10-digit WhatsApp number"
                  value={customerDetails.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  className={`field-input ${errors.phone ? 'error' : ''}`}
                />
                {errors.phone && <span className="field-error-text">{errors.phone}</span>}
              </div>

              <div className="form-field full-width">
                <label htmlFor="co-email" className="field-label">Email (Optional)</label>
                <input
                  id="co-email"
                  type="email"
                  placeholder="Enter email address (optional)"
                  value={customerDetails.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  className={`field-input ${errors.email ? 'error' : ''}`}
                />
                {errors.email && <span className="field-error-text">{errors.email}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="co-house" className="field-label">House / Flat Number *</label>
                <input
                  id="co-house"
                  type="text"
                  placeholder="e.g. Flat 402, Sai Residency"
                  value={customerDetails.houseFlat}
                  onChange={(e) => updateField('houseFlat', e.target.value)}
                  className={`field-input ${errors.houseFlat ? 'error' : ''}`}
                />
                {errors.houseFlat && <span className="field-error-text">{errors.houseFlat}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="co-street" className="field-label">Street / Area *</label>
                <input
                  id="co-street"
                  type="text"
                  placeholder="e.g. 100 Feet Road, Indiranagar"
                  value={customerDetails.streetArea}
                  onChange={(e) => updateField('streetArea', e.target.value)}
                  className={`field-input ${errors.streetArea ? 'error' : ''}`}
                />
                {errors.streetArea && <span className="field-error-text">{errors.streetArea}</span>}
              </div>

              <div className="form-field full-width">
                <label htmlFor="co-landmark" className="field-label">Landmark (Optional)</label>
                <input
                  id="co-landmark"
                  type="text"
                  placeholder="Near metro station, park, or school (optional)"
                  value={customerDetails.landmark}
                  onChange={(e) => updateField('landmark', e.target.value)}
                  className="field-input"
                />
              </div>

              {/* PIN Code MUST be placed BEFORE City and State for auto-fill */}
              <div className="form-field full-width">
                <label htmlFor="co-pincode" className="field-label">PIN Code *</label>
                <div className="pincode-input-row">
                  <input
                    id="co-pincode"
                    type="text"
                    inputMode="numeric"
                    placeholder="Enter 6-digit Indian PIN code (e.g. 560038)"
                    maxLength={6}
                    value={customerDetails.pincode}
                    onChange={(e) => handlePincodeChange(e.target.value)}
                    className={`field-input ${errors.pincode ? 'error' : ''}`}
                  />
                  {isLookingUpPincode && (
                    <span className="pincode-loading-pill">
                      <Loader2 size={13} className="pincode-spin" />
                      <span>Fetching location...</span>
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
                  placeholder="Auto-filled from PIN code"
                  value={customerDetails.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  className={`field-input ${errors.city ? 'error' : ''}`}
                />
                {errors.city && <span className="field-error-text">{errors.city}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="co-state" className="field-label">State *</label>
                <input
                  id="co-state"
                  type="text"
                  placeholder="Auto-filled from PIN code"
                  value={customerDetails.state}
                  onChange={(e) => updateField('state', e.target.value)}
                  className={`field-input ${errors.state ? 'error' : ''}`}
                />
                {errors.state && <span className="field-error-text">{errors.state}</span>}
              </div>

              <div className="form-field full-width">
                <label htmlFor="co-notes" className="field-label">Order Notes (Optional)</label>
                <input
                  id="co-notes"
                  type="text"
                  placeholder="Special instructions or gift note..."
                  value={customerDetails.notes}
                  onChange={(e) => updateField('notes', e.target.value)}
                  className="field-input"
                />
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              className="btn btn-whatsapp btn-lg checkout-submit-btn"
            >
              <MessageCircle size={20} />
              <span>Send Order via WhatsApp &bull; {formatPrice(totals.total)}</span>
            </button>

            <div className="checkout-disclaimer">
              <ShieldCheck size={16} />
              <p>
                <strong>No payment is taken on this website.</strong> Your order message will open directly in WhatsApp to chat with our verified print desk. You confirm payment &amp; final delivery arrangements with the seller.
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
