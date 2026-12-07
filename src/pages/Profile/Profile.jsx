import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Heart,
  MapPin,
  Clock,
  Palette,
  Settings as SettingsIcon,
  ChevronRight,
  User,
  Edit2,
  Check,
  Phone,
  Mail,
  Trash2,
  Loader2
} from 'lucide-react';
import { useProfile } from '../../context/ProfileContext';
import { useWishlist } from '../../context/WishlistContext';
import { useCart } from '../../context/CartContext';
import { isValidIndianPincode, lookupIndianPincode } from '../../services/pincodeService';
import './Profile.css';

function toEditableForm(customer) {
  return {
    name: customer?.name || '',
    phone: customer?.phone || '',
    houseFlat: customer?.houseFlat || '',
    streetArea: customer?.streetArea || customer?.address || '',
    landmark: customer?.landmark || '',
    pincode: customer?.pincode || '',
    city: customer?.city || '',
    state: customer?.state || '',
    email: customer?.email || ''
  };
}

function formatShortDate(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const Profile = () => {
  const { customer, updateCustomer, clearCustomer, profileSyncStatus, orders, addresses, customDesigns } = useProfile();
  const { wishlistCount } = useWishlist();
  const { showToast } = useCart();

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [formData, setFormData] = useState(() => toEditableForm(customer));
  const [errors, setErrors] = useState({});
  const [isLookingUpPincode, setIsLookingUpPincode] = useState(false);
  const [pincodeStatus, setPincodeStatus] = useState(null);
  const lookupAbortRef = useRef(null);
  const lastFetchedPinRef = useRef('');

  // Keep form synchronized when saved customer changes
  useEffect(() => {
    setFormData(toEditableForm(customer));
  }, [customer]);

  useEffect(() => {
    return () => {
      if (lookupAbortRef.current) {
        lookupAbortRef.current.abort();
      }
    };
  }, []);

  const updateFormField = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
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

    if (lastFetchedPinRef.current === pin) return;

    const controller = new AbortController();
    lookupAbortRef.current = controller;
    setIsLookingUpPincode(true);
    setPincodeStatus(null);

    try {
      const locationData = await lookupIndianPincode(pin, { signal: controller.signal });
      if (controller.signal.aborted) return;

      lastFetchedPinRef.current = pin;
      setFormData(prev => ({
        ...prev,
        city: locationData.city || prev.city,
        state: locationData.state || prev.state
      }));
      setErrors(prev => ({ ...prev, pincode: '', city: '', state: '' }));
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
    const digitsOnly = rawVal.replace(/\D/g, '').slice(0, 6);
    updateFormField('pincode', digitsOnly);
    if (digitsOnly.length < 6) {
      if (lookupAbortRef.current) lookupAbortRef.current.abort();
      lastFetchedPinRef.current = '';
      setIsLookingUpPincode(false);
      setPincodeStatus(null);
      return;
    }
    runPincodeLookup(digitsOnly);
  };

  const validateProfileForm = () => {
    const errs = {};
    const digitsPhone = formData.phone.replace(/\D/g, '');
    const normalizedPhone =
      digitsPhone.length === 12 && digitsPhone.startsWith('91') ? digitsPhone.slice(2) : digitsPhone;

    if (!formData.name.trim()) {
      errs.name = 'Full name is required';
    }
    if (!normalizedPhone || normalizedPhone.length !== 10) {
      errs.phone = 'Enter a valid 10-digit mobile number';
    }
    if (formData.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errs.email = 'Enter a valid email address';
    }
    if (!formData.houseFlat.trim()) {
      errs.houseFlat = 'Flat / House number is required';
    }
    if (!formData.streetArea.trim()) {
      errs.streetArea = 'Area / Street is required';
    }
    if (!isValidIndianPincode(formData.pincode)) {
      errs.pincode = 'Enter a valid 6-digit Indian pincode';
    } else if (pincodeStatus?.type === 'error') {
      errs.pincode = pincodeStatus.message;
    }
    if (!formData.city.trim()) {
      errs.city = 'City is required';
    }
    if (!formData.state.trim()) {
      errs.state = 'State is required';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!validateProfileForm()) {
      showToast('Please check the highlighted profile fields');
      return;
    }

    setIsSaving(true);
    const combinedAddress = [
      formData.houseFlat.trim(),
      formData.streetArea.trim(),
      formData.landmark.trim() ? `Near ${formData.landmark.trim()}` : ''
    ]
      .filter(Boolean)
      .join(', ');

    try {
      const result = await updateCustomer({
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        houseFlat: formData.houseFlat.trim(),
        streetArea: formData.streetArea.trim(),
        landmark: formData.landmark.trim(),
        address: combinedAddress,
        pincode: formData.pincode.trim(),
        city: formData.city.trim(),
        state: formData.state.trim()
      });
      if (result?.saved) {
        setIsEditing(false);
        showToast(
          result.syncedToDb
            ? 'Profile information saved & synced'
            : 'Profile saved on this device (offline mode)'
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearDetails = async () => {
    await clearCustomer();
    setFormData(toEditableForm(null));
    setErrors({});
    setPincodeStatus(null);
    setIsConfirmingClear(false);
    setIsEditing(false);
    showToast('Saved profile details cleared');
  };

  const menuItems = [
    {
      id: 'orders',
      title: 'My Orders',
      subtitle: `${orders.length} orders recorded`,
      path: '/profile/orders',
      icon: Package
    },
    {
      id: 'wishlist',
      title: 'Wishlist',
      subtitle: `${wishlistCount} saved products`,
      path: '/profile/wishlist',
      icon: Heart
    },
    {
      id: 'addresses',
      title: 'Saved Addresses',
      subtitle: `${addresses.length} saved addresses`,
      path: '/profile/addresses',
      icon: MapPin
    },
    {
      id: 'recently-viewed',
      title: 'Recently Viewed',
      subtitle: 'Browsing history',
      path: '/profile/recently-viewed',
      icon: Clock
    },
    {
      id: 'designs',
      title: 'Custom Designs',
      subtitle: `${customDesigns.length} saved creations`,
      path: '/profile/designs',
      icon: Palette
    },
    {
      id: 'settings',
      title: 'Settings & Appearance',
      subtitle: 'Theme, notifications, data reset',
      path: '/settings',
      icon: SettingsIcon
    }
  ];

  const formattedAddress = customer
    ? [
        [customer.houseFlat, customer.streetArea, customer.landmark ? `Near ${customer.landmark}` : '']
          .filter(Boolean)
          .join(', ') || customer.address,
        customer.city,
        customer.state,
        customer.pincode
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <div className="profile-page-container">
      {/* Hero Profile Card */}
      <div className="profile-hero-card">
        {/* Neutral Person Icon */}
        <div className="profile-avatar-wrap">
          <div className="profile-avatar-circle">
            <User size={38} className="profile-avatar-icon" />
          </div>
        </div>

        <div className="profile-hero-info">
          {/* EDIT FORM STATE */}
          {isEditing ? (
            <form onSubmit={handleSaveProfile} className="profile-edit-form">
              <h3 className="edit-form-title">
                {customer ? 'Edit Profile Details' : 'Save Profile Details'}
              </h3>
              <p className="edit-form-subtitle">
                Saved for this device and synced with MongoDB for faster WhatsApp checkouts.
              </p>

              <div className="edit-form-grid">
                <div className="edit-form-group">
                  <label htmlFor="prof-name" className="edit-label">Full Name *</label>
                  <input
                    id="prof-name"
                    type="text"
                    value={formData.name}
                    onChange={(e) => updateFormField('name', e.target.value)}
                    className={`edit-inline-input ${errors.name ? 'error' : ''}`}
                    placeholder="e.g. Kavya Sharma"
                    required
                  />
                  {errors.name && <span className="profile-field-error">{errors.name}</span>}
                </div>

                <div className="edit-form-group">
                  <label htmlFor="prof-phone" className="edit-label">Mobile Number *</label>
                  <input
                    id="prof-phone"
                    type="tel"
                    inputMode="numeric"
                    value={formData.phone}
                    onChange={(e) => updateFormField('phone', e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 14))}
                    className={`edit-inline-input ${errors.phone ? 'error' : ''}`}
                    placeholder="10-digit WhatsApp number"
                    required
                  />
                  {errors.phone && <span className="profile-field-error">{errors.phone}</span>}
                </div>

                <div className="edit-form-group full-span">
                  <label htmlFor="prof-house" className="edit-label">House / Flat Number *</label>
                  <input
                    id="prof-house"
                    type="text"
                    value={formData.houseFlat}
                    onChange={(e) => updateFormField('houseFlat', e.target.value)}
                    className={`edit-inline-input ${errors.houseFlat ? 'error' : ''}`}
                    placeholder="Flat, House no., Building"
                    required
                  />
                  {errors.houseFlat && <span className="profile-field-error">{errors.houseFlat}</span>}
                </div>

                <div className="edit-form-group full-span">
                  <label htmlFor="prof-street" className="edit-label">Area / Street *</label>
                  <input
                    id="prof-street"
                    type="text"
                    value={formData.streetArea}
                    onChange={(e) => updateFormField('streetArea', e.target.value)}
                    className={`edit-inline-input ${errors.streetArea ? 'error' : ''}`}
                    placeholder="Area, Colony, Street, Sector"
                    required
                  />
                  {errors.streetArea && <span className="profile-field-error">{errors.streetArea}</span>}
                </div>

                <div className="edit-form-group full-span">
                  <label htmlFor="prof-landmark" className="edit-label">Landmark (Optional)</label>
                  <input
                    id="prof-landmark"
                    type="text"
                    value={formData.landmark}
                    onChange={(e) => updateFormField('landmark', e.target.value)}
                    className="edit-inline-input"
                    placeholder="Near metro, park, or temple"
                  />
                </div>

                <div className="edit-form-group full-span">
                  <label htmlFor="prof-pincode" className="edit-label">Pincode *</label>
                  <div className="profile-pincode-row">
                    <input
                      id="prof-pincode"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={formData.pincode}
                      onChange={(e) => handlePincodeChange(e.target.value)}
                      className={`edit-inline-input ${errors.pincode ? 'error' : ''}`}
                      placeholder="6-digit Indian pincode"
                      required
                    />
                    {isLookingUpPincode && (
                      <span className="profile-pincode-loading">
                        <Loader2 size={13} className="profile-spin" />
                        <span>Looking up...</span>
                      </span>
                    )}
                  </div>
                  {errors.pincode && <span className="profile-field-error">{errors.pincode}</span>}
                  {!errors.pincode && pincodeStatus?.type === 'success' && (
                    <span className="profile-pincode-success">
                      <MapPin size={12} />
                      <span>{pincodeStatus.message}</span>
                    </span>
                  )}
                  {!errors.pincode && pincodeStatus?.type === 'unavailable' && (
                    <span className="profile-pincode-warn">{pincodeStatus.message}</span>
                  )}
                </div>

                <div className="edit-form-group">
                  <label htmlFor="prof-city" className="edit-label">City *</label>
                  <input
                    id="prof-city"
                    type="text"
                    value={formData.city}
                    onChange={(e) => updateFormField('city', e.target.value)}
                    className={`edit-inline-input ${errors.city ? 'error' : ''}`}
                    placeholder="Auto-filled from pincode"
                    required
                  />
                  {errors.city && <span className="profile-field-error">{errors.city}</span>}
                </div>

                <div className="edit-form-group">
                  <label htmlFor="prof-state" className="edit-label">State *</label>
                  <input
                    id="prof-state"
                    type="text"
                    value={formData.state}
                    onChange={(e) => updateFormField('state', e.target.value)}
                    className={`edit-inline-input ${errors.state ? 'error' : ''}`}
                    placeholder="Auto-filled from pincode"
                    required
                  />
                  {errors.state && <span className="profile-field-error">{errors.state}</span>}
                </div>

                <div className="edit-form-group full-span">
                  <label htmlFor="prof-email" className="edit-label">Email (Optional)</label>
                  <input
                    id="prof-email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => updateFormField('email', e.target.value)}
                    className={`edit-inline-input ${errors.email ? 'error' : ''}`}
                    placeholder="email@example.com"
                  />
                  {errors.email && <span className="profile-field-error">{errors.email}</span>}
                </div>
              </div>

              <div className="edit-form-btns">
                <button type="submit" disabled={isSaving} className="btn btn-primary btn-sm">
                  <Check size={14} />
                  <span>{isSaving ? 'Saving...' : 'Save Details'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setFormData(toEditableForm(customer));
                    setErrors({});
                    setPincodeStatus(null);
                    setIsEditing(false);
                  }}
                >
                  Cancel
                </button>
                {customer && (
                  isConfirmingClear ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm btn-danger-subtle"
                        onClick={handleClearDetails}
                      >
                        <Check size={13} />
                        <span>Confirm Clear</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setIsConfirmingClear(false)}
                      >
                        Keep Profile
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm btn-danger-subtle"
                      onClick={() => setIsConfirmingClear(true)}
                      title="Remove saved customer details"
                    >
                      <Trash2 size={13} />
                      <span>Clear Saved</span>
                    </button>
                  )
                )}
              </div>
            </form>
          ) : customer ? (
            /* SAVED CUSTOMER DETAILS DISPLAY */
            <div className="profile-details-view">
              <div className="profile-name-row">
                <h1 className="profile-user-name">{customer.name || 'Valued Customer'}</h1>
                <div className="profile-inline-actions">
                  <button
                    type="button"
                    className="edit-profile-btn"
                    onClick={() => {
                      setFormData(toEditableForm(customer));
                      setErrors({});
                      setIsConfirmingClear(false);
                      setIsEditing(true);
                    }}
                    aria-label="Edit Profile"
                  >
                    <Edit2 size={14} />
                    <span>Edit Profile</span>
                  </button>
                  {isConfirmingClear ? (
                    <>
                      <button
                        type="button"
                        className="edit-profile-btn btn-danger-subtle"
                        onClick={handleClearDetails}
                        aria-label="Confirm Clear Saved Profile"
                      >
                        <Check size={14} />
                        <span>Confirm Clear</span>
                      </button>
                      <button
                        type="button"
                        className="edit-profile-btn"
                        onClick={() => setIsConfirmingClear(false)}
                      >
                        <span>Cancel</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="edit-profile-btn btn-danger-subtle"
                      onClick={() => setIsConfirmingClear(true)}
                      aria-label="Clear Saved Profile"
                    >
                      <Trash2 size={14} />
                      <span>Clear Saved</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="profile-contact-row">
                {customer.phone && (
                  <span className="profile-contact-pill">
                    <Phone size={13} />
                    <span>{customer.phone}</span>
                  </span>
                )}
                {customer.email && (
                  <span className="profile-contact-pill">
                    <Mail size={13} />
                    <span>{customer.email}</span>
                  </span>
                )}
              </div>

              {formattedAddress && (
                <div className="profile-address-row">
                  <MapPin size={14} className="profile-pin-icon" />
                  <span className="profile-address-text">{formattedAddress}</span>
                </div>
              )}

              {(customer.customerId || customer.updatedAt || customer.lastOrderAt) && (
                <div className="profile-meta-row">
                  {customer.customerId && (
                    <span className="profile-status-tag">
                      Guest ID: {customer.customerId}
                    </span>
                  )}
                  {customer.lastOrderAt && (
                    <span className="profile-meta-text">
                      Last order: {formatShortDate(customer.lastOrderAt)}
                    </span>
                  )}
                  {customer.updatedAt && (
                    <span className="profile-meta-text">
                      Updated: {formatShortDate(customer.updatedAt)}
                    </span>
                  )}
                  {profileSyncStatus === 'offline' && (
                    <span className="profile-meta-text">Offline device copy</span>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* FIRST-TIME GUEST / EMPTY PROFILE VIEW (NO LOGIN REQUIRED) */
            <div className="profile-empty-view">
              <div className="profile-name-row">
                <h1 className="profile-user-name">Guest Profile</h1>
                <span className="profile-status-tag">No Login Required</span>
              </div>
              <p className="profile-empty-desc">
                Welcome to POSTERIZED! You can browse posters and stickers, manage your wishlist, and place orders directly without creating an account.
              </p>
              <p className="profile-empty-sub-desc">
                Save your name, mobile number, and delivery address when placing an order or below for faster future checkouts.
              </p>
              <div className="profile-guest-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setIsEditing(true)}
                >
                  <Edit2 size={13} />
                  <span>Add Details Now</span>
                </button>
                <Link to="/posters" className="btn btn-primary btn-sm">
                  Explore Posters
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Account Sections Grid */}
      <div className="profile-menu-section">
        <h2 className="section-title">Account Sections</h2>
        <div className="profile-menu-grid">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link to={item.path} key={item.id} className="profile-menu-card">
                <div className="menu-icon-circle">
                  <Icon size={18} />
                </div>
                <div className="menu-text-wrap">
                  <h3 className="menu-card-title">{item.title}</h3>
                  <p className="menu-card-sub">{item.subtitle}</p>
                </div>
                <ChevronRight size={16} className="menu-arrow" />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
};
