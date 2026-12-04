import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Search, Heart, ShoppingBag, Menu, ArrowRight, User, Mic, MicOff } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { useProducts } from '../../context/ProductContext';
import { useProfile } from '../../context/ProfileContext';
import { useVoiceSearch } from '../../hooks/useVoiceSearch';
import { formatPrice } from '../../utils/currency';
import './Navbar.css';

export const Navbar = ({ onToggleSidebar }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { cartItems } = useCart();
  const { wishlistCount } = useWishlist();
  const { customer } = useProfile();
  const { products, collections } = useProducts();

  const uniqueCartCount = cartItems.length;

  const [searchQuery, setSearchQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);

  const searchContainerRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const mobileInputRef = useRef(null);
  const desktopInputRef = useRef(null);
  const hasCompletedSearchRef = useRef(false);

  const filterProductsByQuery = useCallback((rawText) => {
    const q = String(rawText || '').trim().toLowerCase();
    if (!q) return [];
    return products.filter(p =>
      p.title?.toLowerCase().includes(q) ||
      p.theme?.toLowerCase().includes(q) ||
      p.category?.toLowerCase().includes(q) ||
      p.subCategory?.toLowerCase().includes(q) ||
      p.tags?.some(t => t.toLowerCase().includes(q)) ||
      p.description?.toLowerCase().includes(q)
    );
  }, [products]);

  const filterCollectionsByQuery = useCallback((rawText) => {
    const q = String(rawText || '').trim().toLowerCase();
    if (!q) return [];
    return collections.filter(c =>
      c.title?.toLowerCase().includes(q) ||
      c.description?.toLowerCase().includes(q)
    );
  }, [collections]);

  const {
    isListening,
    voiceError,
    clearVoiceError,
    stopListening,
    toggleListening
  } = useVoiceSearch({
    onTranscript: (spokenText) => {
      hasCompletedSearchRef.current = false;
      // Voice search replaces any previous query completely
      setSearchQuery(spokenText);
      setIsDropdownOpen(true);
    }
  });

  // Reset Navbar search session cleanly when navigating to a new route
  useEffect(() => {
    stopListening();
    clearVoiceError();
    setIsDropdownOpen(false);
    setIsMobileSearchOpen(false);
    setSearchQuery('');
    hasCompletedSearchRef.current = false;
  }, [location.pathname, location.search, stopListening, clearVoiceError]);

  // Close search dropdown / mobile search overlay when clicking or tapping outside
  useEffect(() => {
    const handlePointerOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
      if (
        isMobileSearchOpen &&
        mobileSearchRef.current &&
        !mobileSearchRef.current.contains(e.target) &&
        !e.target.closest('.mobile-search-toggle-btn')
      ) {
        stopListening();
        clearVoiceError();
        setIsMobileSearchOpen(false);
        setSearchQuery('');
      }
    };

    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        stopListening();
        clearVoiceError();
        setIsDropdownOpen(false);
        if (isMobileSearchOpen) {
          setIsMobileSearchOpen(false);
          setSearchQuery('');
        }
      }
    };

    document.addEventListener('mousedown', handlePointerOutside);
    document.addEventListener('touchstart', handlePointerOutside, { passive: true });
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerOutside);
      document.removeEventListener('touchstart', handlePointerOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isMobileSearchOpen, stopListening, clearVoiceError]);

  // Auto focus mobile search input when opened for a fresh search
  useEffect(() => {
    if (isMobileSearchOpen && mobileInputRef.current) {
      mobileInputRef.current.focus();
    }
  }, [isMobileSearchOpen]);

  const trimmedQuery = searchQuery.trim();
  const matchingProducts = filterProductsByQuery(trimmedQuery).slice(0, 6);
  const matchingCollections = filterCollectionsByQuery(trimmedQuery).slice(0, 3);
  const hasAnyMatches = matchingProducts.length > 0 || matchingCollections.length > 0;

  const handleToggleMobileSearch = () => {
    clearVoiceError();
    if (isMobileSearchOpen) {
      stopListening();
      setIsMobileSearchOpen(false);
      setSearchQuery('');
    } else {
      hasCompletedSearchRef.current = false;
      setSearchQuery('');
      setIsMobileSearchOpen(true);
    }
  };

  const handleDesktopInputFocus = () => {
    if (hasCompletedSearchRef.current) {
      setSearchQuery('');
      hasCompletedSearchRef.current = false;
    }
    setIsDropdownOpen(true);
  };

  const handleInputChange = (e) => {
    hasCompletedSearchRef.current = false;
    clearVoiceError();
    setSearchQuery(e.target.value);
    setIsDropdownOpen(true);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!trimmedQuery) return;
    stopListening();

    // Only navigate to /search when matching results exist; if none exist, keep the
    // single compact empty message visible directly below the existing search bar.
    if (!hasAnyMatches) {
      setIsDropdownOpen(true);
      return;
    }

    hasCompletedSearchRef.current = true;
    setIsDropdownOpen(false);
    setIsMobileSearchOpen(false);
    navigate(`/search?q=${encodeURIComponent(trimmedQuery)}`);
  };

  const handleSelectProduct = (productId) => {
    stopListening();
    hasCompletedSearchRef.current = true;
    setIsDropdownOpen(false);
    setIsMobileSearchOpen(false);
    setSearchQuery('');
    navigate(`/product/${productId}`);
  };

  const handleSelectCollection = (slug) => {
    stopListening();
    hasCompletedSearchRef.current = true;
    setIsDropdownOpen(false);
    setIsMobileSearchOpen(false);
    setSearchQuery('');
    navigate(`/collection/${slug}`);
  };

  const showDesktopPopover = isDropdownOpen && (trimmedQuery.length > 0 || isListening || Boolean(voiceError));
  const showMobilePopover = trimmedQuery.length > 0 || isListening || Boolean(voiceError);

  const renderSearchResultsBody = () => (
    <>
      {isListening && (
        <div className="voice-status-bar listening" role="status" aria-live="polite">
          <span className="voice-pulse-dot" />
          <span>Listening... Speak to search (tap mic to stop)</span>
        </div>
      )}

      {voiceError && (
        <div className="voice-status-bar error" role="alert">
          <span>{voiceError}</span>
        </div>
      )}

      {trimmedQuery.length > 0 && (
        !hasAnyMatches ? (
          <div className="search-empty">
            No posters or stickers matching '{trimmedQuery}'.
          </div>
        ) : (
          <>
            {matchingCollections.length > 0 && (
              <div className="search-section">
                <span className="search-section-label">Collections</span>
                {matchingCollections.map(col => (
                  <div
                    key={col.id}
                    className="search-collection-row"
                    onClick={() => handleSelectCollection(col.slug)}
                  >
                    <img src={col.image} alt={col.title} className="search-thumb" />
                    <div className="search-item-info">
                      <span className="search-item-title">{col.title} Collection</span>
                      <span className="search-item-meta">{col.itemCount}</span>
                    </div>
                    <ArrowRight size={14} className="search-item-arrow" />
                  </div>
                ))}
              </div>
            )}

            {matchingProducts.length > 0 && (
              <div className="search-section">
                <span className="search-section-label">Products</span>
                {matchingProducts.map(prod => (
                  <div
                    key={prod.id}
                    className="search-product-row"
                    onClick={() => handleSelectProduct(prod.id)}
                  >
                    <img src={prod.image} alt={prod.title} className="search-thumb" />
                    <div className="search-item-info">
                      <span className="search-item-title">{prod.title}</span>
                      <span className="search-item-price">{formatPrice(prod.price)}</span>
                    </div>
                    <span className="search-item-category">{prod.category}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="search-view-all-row" onClick={handleSearchSubmit}>
              <span>View all matching results for "{trimmedQuery}"</span>
              <ArrowRight size={14} />
            </div>
          </>
        )
      )}
    </>
  );

  return (
    <header className="app-navbar">
      {/* LEFT: Mobile Hamburger & Brand or Desktop Search */}
      <div className="navbar-left">
        <button
          className="mobile-nav-toggle"
          onClick={onToggleSidebar}
          aria-label="Toggle Navigation Menu"
        >
          <Menu size={20} />
        </button>

        <Link to="/" className="mobile-navbar-brand" aria-label="Posterized Home">
          <span className="mobile-brand-title">POSTERIZED</span>
        </Link>

        {/* Desktop Search Bar (Hidden on Mobile) */}
        <div className="search-wrapper desktop-search-bar" ref={searchContainerRef}>
          <form className="search-form" onSubmit={handleSearchSubmit}>
            <Search size={16} className="search-icon" />
            <input
              ref={desktopInputRef}
              type="text"
              placeholder={isListening ? 'Listening...' : 'Search for posters, stickers, or collections...'}
              value={searchQuery}
              onChange={handleInputChange}
              onFocus={handleDesktopInputFocus}
              className="search-input"
              aria-label="Search"
            />
            <button
              type="button"
              className={`voice-search-btn ${isListening ? 'listening' : ''}`}
              onClick={() => {
                setIsDropdownOpen(true);
                toggleListening();
              }}
              aria-label={isListening ? 'Stop voice search' : 'Search by voice'}
              aria-pressed={isListening}
              title={isListening ? 'Stop listening' : 'Voice search'}
            >
              {isListening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
          </form>

          {showDesktopPopover && (
            <div className="search-results-dropdown">
              {renderSearchResultsBody()}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT: Search icon (mobile), Wishlist, Cart, Profile */}
      <div className="navbar-right">
        <button
          type="button"
          className={`navbar-action-btn mobile-search-toggle-btn ${isMobileSearchOpen ? 'active' : ''}`}
          onClick={handleToggleMobileSearch}
          aria-label={isMobileSearchOpen ? 'Close search' : 'Search'}
          aria-expanded={isMobileSearchOpen}
        >
          <Search size={20} className="action-icon" />
        </button>

        <Link
          to="/profile/wishlist"
          className="navbar-action-btn"
          aria-label={`Wishlist (${wishlistCount} items)`}
        >
          <Heart size={20} className="action-icon" />
          {wishlistCount > 0 && (
            <span className="badge-red navbar-badge">{wishlistCount}</span>
          )}
        </Link>

        <Link
          to="/cart"
          className="navbar-action-btn"
          aria-label={`Cart (${uniqueCartCount} unique items)`}
        >
          <ShoppingBag size={20} className="action-icon" />
          {uniqueCartCount > 0 && (
            <span className="badge-red navbar-badge">{uniqueCartCount}</span>
          )}
        </Link>

        <Link
          to="/profile"
          className={customer?.avatar ? 'profile-avatar-link' : 'navbar-action-btn'}
          aria-label="Profile"
        >
          {customer?.avatar ? (
            <img
              src={customer.avatar}
              alt={customer.name || 'Profile'}
              className="navbar-avatar-img"
            />
          ) : (
            <User size={20} className="action-icon" />
          )}
        </Link>
      </div>

      {/* EXPANDABLE MOBILE SEARCH BAR OVERLAY (No duplicate X buttons; single Mic icon) */}
      {isMobileSearchOpen && (
        <div className="mobile-search-overlay-bar" ref={mobileSearchRef}>
          <form className="mobile-search-form" onSubmit={handleSearchSubmit}>
            <Search size={18} className="search-icon" />
            <input
              ref={mobileInputRef}
              type="text"
              placeholder={isListening ? 'Listening...' : 'Search posters, stickers, collections...'}
              value={searchQuery}
              onChange={handleInputChange}
              className="mobile-search-input"
              aria-label="Mobile Search"
            />
            <button
              type="button"
              className={`voice-search-btn ${isListening ? 'listening' : ''}`}
              onClick={toggleListening}
              aria-label={isListening ? 'Stop voice search' : 'Search by voice'}
              aria-pressed={isListening}
              title={isListening ? 'Stop listening' : 'Voice search'}
            >
              {isListening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
          </form>

          {showMobilePopover && (
            <div className="mobile-search-results-dropdown">
              {renderSearchResultsBody()}
            </div>
          )}
        </div>
      )}
    </header>
  );
};
