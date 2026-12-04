import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import './BackButton.css';

const NAV_BASE_IDX_KEY = 'ps_in_app_base_idx';

/**
 * Records the lowest history index visited within this app session so back
 * navigation never steps outside the storefront onto an external site.
 */
export function recordInAppNavigation() {
  if (typeof window === 'undefined') return;
  const currentIdx = Number(window.history.state?.idx ?? 0);
  try {
    const rawStored = sessionStorage.getItem(NAV_BASE_IDX_KEY);
    if (rawStored === null) {
      sessionStorage.setItem(NAV_BASE_IDX_KEY, String(currentIdx));
      return;
    }
    const storedBase = Number(rawStored);
    if (!Number.isFinite(storedBase) || currentIdx < storedBase) {
      sessionStorage.setItem(NAV_BASE_IDX_KEY, String(currentIdx));
    }
  } catch {
    // Ignore restricted sessionStorage environments
  }
}

export function canGoBackSafelyInApp() {
  if (typeof window === 'undefined') return false;
  const currentIdx = Number(window.history.state?.idx ?? 0);
  try {
    const rawStored = sessionStorage.getItem(NAV_BASE_IDX_KEY);
    const baseIdx = rawStored !== null && Number.isFinite(Number(rawStored)) ? Number(rawStored) : 0;
    return currentIdx > baseIdx;
  } catch {
    return currentIdx > 0;
  }
}

export const BackButton = ({ fallbackPath = '/', label = 'Back', className = '' }) => {
  const navigate = useNavigate();
  const location = useLocation();

  if (location.pathname === '/') {
    return null;
  }

  const handleBackClick = () => {
    if (canGoBackSafelyInApp()) {
      navigate(-1);
    } else {
      navigate(fallbackPath || '/');
    }
  };

  return (
    <div className={`amazon-back-nav-row ${className}`.trim()}>
      <button
        type="button"
        onClick={handleBackClick}
        className="amazon-back-btn"
        aria-label={label === 'Back' ? 'Go back to previous page' : label}
      >
        <ArrowLeft size={16} className="amazon-back-icon" />
        <span>{label}</span>
      </button>
    </div>
  );
};
