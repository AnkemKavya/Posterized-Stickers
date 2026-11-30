import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Search,
  Save,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Plus,
  X,
  History,
  Tag,
  Power
} from 'lucide-react';
import { formatPrice } from '../../utils/currency';
import { useProducts, broadcastCatalogUpdate } from '../../context/ProductContext';
import './AdminPrices.css';

const ADMIN_CATEGORIES = [
  'All',
  'Posters',
  'Split Posters',
  'Stickers',
  'Retro Prints',
  'Mini Pocket Photos',
  'Photobooth Strips',
  'Photo Frames',
  'Custom Products',
  'Customization & Add-ons'
];

function formatAuditDateTime(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export const AdminPrices = () => {
  const { refreshCatalog } = useProducts();

  const [products, setProducts] = useState([]);
  const [addons, setAddons] = useState([]);
  const [priceHistory, setPriceHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Draft edits keyed by product/addon ID
  const [productDrafts, setProductDrafts] = useState({});
  const [addonDrafts, setAddonDrafts] = useState({});
  const [savingId, setSavingId] = useState('');

  // Add Product modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newProduct, setNewProduct] = useState({
    title: '',
    adminCategory: 'Mini Pocket Photos',
    category: 'posters',
    subCategory: 'Mini Pocket Photos',
    theme: 'Aesthetic',
    space: 'Bedroom',
    price: '',
    originalPrice: '',
    description: ''
  });
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);

  const hydrateDrafts = (prodList, addonList) => {
    const pDrafts = {};
    for (const p of prodList) {
      pDrafts[p.id] = {
        price: String(p.price),
        originalPrice: p.originalPrice !== null && p.originalPrice !== undefined ? String(p.originalPrice) : '',
        sizes: (p.sizes || []).map(sz => ({
          id: sz.id,
          name: sz.name,
          dimensions: sz.dimensions,
          price: String(sz.price)
        }))
      };
    }
    setProductDrafts(pDrafts);

    const aDrafts = {};
    for (const a of addonList) {
      aDrafts[a.id] = String(a.price);
    }
    setAddonDrafts(aDrafts);
  };

  const fetchPricingData = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/products', {
        credentials: 'include',
        cache: 'no-store'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load products & pricing.');
      }
      const data = await res.json();
      const prodList = data.products || [];
      const addonList = data.addons || [];
      setProducts(prodList);
      setAddons(addonList);
      setPriceHistory(data.priceHistory || []);
      hydrateDrafts(prodList, addonList);
    } catch (err) {
      setError(err.message || 'Unable to load pricing data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPricingData();
  }, [fetchPricingData]);

  const handleProductDraftChange = (productId, field, value) => {
    setProductDrafts(prev => ({
      ...prev,
      [productId]: {
        ...prev[productId],
        [field]: value
      }
    }));
  };

  const handleSizeDraftChange = (productId, sizeName, value) => {
    setProductDrafts(prev => {
      const curr = prev[productId];
      if (!curr) return prev;
      return {
        ...prev,
        [productId]: {
          ...curr,
          sizes: curr.sizes.map(sz => (sz.name === sizeName ? { ...sz, price: value } : sz))
        }
      };
    });
  };

  const handleSaveProductPrice = async (product) => {
    const draft = productDrafts[product.id];
    if (!draft) return;

    const nextPrice = Number(draft.price);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      setError(`Please enter a valid price for "${product.title}".`);
      return;
    }

    const nextOrig = draft.originalPrice === '' ? null : Number(draft.originalPrice);
    if (nextOrig !== null && (!Number.isFinite(nextOrig) || nextOrig < 0)) {
      setError(`Please enter a valid original price for "${product.title}".`);
      return;
    }

    const parsedSizes = [];
    for (const sz of draft.sizes || []) {
      const val = Number(sz.price);
      if (!Number.isFinite(val) || val < 0) {
        setError(`Invalid price for ${product.title} (${sz.name}).`);
        return;
      }
      parsedSizes.push({ id: sz.id, name: sz.name, price: val });
    }

    setSavingId(product.id);
    setError('');
    setFeedback('');

    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}/price`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          price: nextPrice,
          originalPrice: nextOrig,
          sizes: parsedSizes
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save product price.');
      }

      setFeedback(`Updated pricing for "${product.title}" — live storefront synchronized.`);
      await fetchPricingData();
      await refreshCatalog();
      broadcastCatalogUpdate();
    } catch (err) {
      setError(err.message || 'Unable to update price.');
    } finally {
      setSavingId('');
    }
  };

  const handleToggleProductStatus = async (product) => {
    setSavingId(product.id);
    setError('');
    setFeedback('');

    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ isActive: !product.isActive })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update product status.');
      }

      setFeedback(
        `"${product.title}" ${data.product.isActive ? 'activated' : 'deactivated'} on customer website.`
      );
      await fetchPricingData();
      await refreshCatalog();
      broadcastCatalogUpdate();
    } catch (err) {
      setError(err.message || 'Unable to update status.');
    } finally {
      setSavingId('');
    }
  };

  const handleSaveAddon = async (addon, overrideStatus = null) => {
    const draftPrice = addonDrafts[addon.id];
    const nextPrice = Number(draftPrice);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      setError(`Please enter a valid price for "${addon.name}".`);
      return;
    }

    setSavingId(addon.id);
    setError('');
    setFeedback('');

    try {
      const payload = { price: nextPrice };
      if (overrideStatus !== null) {
        payload.isActive = overrideStatus;
      }

      const res = await fetch(`/api/admin/addons/${encodeURIComponent(addon.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update add-on pricing.');
      }

      setFeedback(`Updated "${addon.name}" — live storefront synchronized.`);
      await fetchPricingData();
      await refreshCatalog();
      broadcastCatalogUpdate();
    } catch (err) {
      setError(err.message || 'Unable to update add-on.');
    } finally {
      setSavingId('');
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    setError('');
    setFeedback('');

    const numericPrice = Number(newProduct.price);
    if (!newProduct.title.trim() || !Number.isFinite(numericPrice) || numericPrice < 0) {
      setError('Please enter a valid product title and price.');
      return;
    }

    setIsCreatingProduct(true);
    try {
      const inferredCategory = newProduct.adminCategory === 'Stickers' ? 'stickers' : 'posters';
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...newProduct,
          category: inferredCategory,
          subCategory: newProduct.subCategory || newProduct.adminCategory,
          price: numericPrice,
          originalPrice: newProduct.originalPrice === '' ? null : Number(newProduct.originalPrice)
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create product.');
      }

      setIsAddModalOpen(false);
      setNewProduct({
        title: '',
        adminCategory: 'Mini Pocket Photos',
        category: 'posters',
        subCategory: 'Mini Pocket Photos',
        theme: 'Aesthetic',
        space: 'Bedroom',
        price: '',
        originalPrice: '',
        description: ''
      });
      setFeedback(`Added "${data.product.title}" under ${data.product.adminCategory}.`);
      await fetchPricingData();
      await refreshCatalog();
      broadcastCatalogUpdate();
    } catch (err) {
      setError(err.message || 'Unable to create product.');
    } finally {
      setIsCreatingProduct(false);
    }
  };

  const qLower = searchQuery.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'Customization & Add-ons') return [];
    return products.filter(p => {
      const catMatch =
        selectedCategory === 'All' ||
        p.adminCategory?.toLowerCase() === selectedCategory.toLowerCase();
      if (!catMatch) return false;

      if (!qLower) return true;
      return (
        p.title.toLowerCase().includes(qLower) ||
        p.id.toLowerCase().includes(qLower) ||
        (p.subCategory || '').toLowerCase().includes(qLower) ||
        (p.adminCategory || '').toLowerCase().includes(qLower)
      );
    });
  }, [products, selectedCategory, qLower]);

  const filteredAddons = useMemo(() => {
    const showInCat =
      selectedCategory === 'All' ||
      selectedCategory === 'Customization & Add-ons' ||
      ['Custom Products', 'Mini Pocket Photos', 'Photobooth Strips', 'Photo Frames'].includes(
        selectedCategory
      );
    if (!showInCat) return [];

    return addons.filter(a => {
      const catMatch =
        selectedCategory === 'All' ||
        selectedCategory === 'Customization & Add-ons' ||
        a.adminCategory?.toLowerCase() === selectedCategory.toLowerCase();
      if (!catMatch) return false;

      if (!qLower) return true;
      return (
        a.name.toLowerCase().includes(qLower) ||
        a.id.toLowerCase().includes(qLower) ||
        a.category.toLowerCase().includes(qLower)
      );
    });
  }, [addons, selectedCategory, qLower]);

  return (
    <div className="admin-prices-page">
      <div className="admin-page-header">
        <div>
          <span className="admin-page-eyebrow">DYNAMIC CATALOG & PRICING</span>
          <h1 className="admin-page-title">Price Update Manager</h1>
          <p className="admin-page-subtitle">
            Edit product prices, size-specific rates, active availability, and customization add-ons. Updates apply immediately on the customer storefront.
          </p>
        </div>

        <div className="prices-header-actions">
          <button
            type="button"
            className="admin-btn admin-btn-secondary"
            onClick={fetchPricingData}
            disabled={isLoading}
          >
            <RefreshCw size={15} className={isLoading ? 'spin-icon' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="admin-btn admin-btn-primary"
            onClick={() => setIsAddModalOpen(true)}
          >
            <Plus size={16} />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="prices-category-tabs" role="tablist">
        {ADMIN_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={selectedCategory === cat}
            className={`price-cat-tab ${selectedCategory === cat ? 'active' : ''}`}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Search Bar */}
      <div className="admin-card prices-search-bar">
        <Search size={16} className="search-icon-muted" />
        <input
          type="text"
          placeholder="Search products, size options, or add-ons by name or ID..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search products and prices"
        />
        {searchQuery && (
          <button
            type="button"
            className="clear-filter-btn"
            onClick={() => setSearchQuery('')}
          >
            Clear
          </button>
        )}
      </div>

      {error && (
        <div className="admin-error-banner" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="admin-success-banner" role="status">
          <CheckCircle2 size={18} />
          <span>{feedback}</span>
        </div>
      )}

      {/* Catalog & Custom Products List */}
      {selectedCategory !== 'Customization & Add-ons' && (
        <section className="prices-section">
          <div className="prices-section-head">
            <h2>Products ({filteredProducts.length})</h2>
            <span className="section-hint">Edit base price, compare-at MRP, or variant sizes and click Save.</span>
          </div>

          {isLoading && products.length === 0 ? (
            <div className="admin-card prices-empty-box">
              <p>Loading catalog products...</p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="admin-card prices-empty-box">
              <Tag size={28} />
              <h4>No products in {selectedCategory}</h4>
              <p>
                Use &ldquo;+ Add Product&rdquo; above if you want to publish a new item in this category, or check Customization &amp; Add-ons below.
              </p>
            </div>
          ) : (
            <div className="prices-products-stack">
              {filteredProducts.map((product) => {
                const draft = productDrafts[product.id] || {
                  price: String(product.price),
                  originalPrice: product.originalPrice ?? '',
                  sizes: []
                };
                const isSaving = savingId === product.id;

                return (
                  <div
                    key={product.id}
                    className={`admin-card price-product-card ${!product.isActive ? 'inactive-card' : ''}`}
                  >
                    <div className="price-product-top">
                      <div className="price-product-identity">
                        <img src={product.image} alt={product.title} className="price-product-thumb" />
                        <div className="price-product-meta">
                          <div className="price-title-row">
                            <h3>{product.title}</h3>
                            <span className={`active-status-pill ${product.isActive ? 'is-on' : 'is-off'}`}>
                              {product.isActive ? 'Active' : 'Inactive'}
                            </span>
                            {product.isCustomOption && (
                              <span className="custom-option-pill">Custom Studio</span>
                            )}
                          </div>
                          <div className="price-sub-tags">
                            <span>Category: <strong>{product.adminCategory}</strong></span>
                            <span>&bull;</span>
                            <span>Sub-type: {product.subCategory || product.category}</span>
                            <span>&bull;</span>
                            <span>ID: <code>{product.id}</code></span>
                          </div>
                        </div>
                      </div>

                      <div className="price-product-controls">
                        <div className="price-input-group">
                          <label htmlFor={`price-${product.id}`}>Current Price (₹)</label>
                          <input
                            id={`price-${product.id}`}
                            type="number"
                            min="0"
                            step="1"
                            value={draft.price}
                            onChange={(e) => handleProductDraftChange(product.id, 'price', e.target.value)}
                          />
                        </div>

                        <div className="price-input-group">
                          <label htmlFor={`orig-${product.id}`}>MRP / Compare (₹)</label>
                          <input
                            id={`orig-${product.id}`}
                            type="number"
                            min="0"
                            step="1"
                            placeholder="Optional"
                            value={draft.originalPrice}
                            onChange={(e) => handleProductDraftChange(product.id, 'originalPrice', e.target.value)}
                          />
                        </div>

                        <div className="price-action-btns">
                          <button
                            type="button"
                            className="admin-btn admin-btn-primary"
                            onClick={() => handleSaveProductPrice(product)}
                            disabled={isSaving}
                          >
                            <Save size={14} />
                            <span>{isSaving ? 'Saving...' : 'Save Price'}</span>
                          </button>

                          <button
                            type="button"
                            className={`admin-btn ${product.isActive ? 'admin-btn-secondary' : 'admin-btn-activate'}`}
                            onClick={() => handleToggleProductStatus(product)}
                            disabled={isSaving}
                            title={product.isActive ? 'Deactivate product from storefront' : 'Activate product on storefront'}
                          >
                            <Power size={14} />
                            <span>{product.isActive ? 'Deactivate' : 'Activate'}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Product-Specific Size Pricing */}
                    {draft.sizes && draft.sizes.length > 0 && (
                      <div className="product-sizes-strip">
                        <span className="sizes-strip-label">Size / Pack Pricing:</span>
                        <div className="sizes-inputs-grid">
                          {draft.sizes.map((sz) => (
                            <div key={sz.name} className="size-price-chip">
                              <span className="size-chip-name">{sz.name}</span>
                              <div className="size-chip-input-wrap">
                                <span>₹</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  aria-label={`${product.title} ${sz.name} price`}
                                  value={sz.price}
                                  onChange={(e) =>
                                    handleSizeDraftChange(product.id, sz.name, e.target.value)
                                  }
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Customization & Add-ons Section */}
      {filteredAddons.length > 0 && (
        <section className="prices-section">
          <div className="prices-section-head">
            <h2>Customization, Add-ons &amp; Store Rates ({filteredAddons.length})</h2>
            <span className="section-hint">
              Custom studio sizes, frames, mini photo packs, photobooth strips, and delivery thresholds.
            </span>
          </div>

          <div className="admin-card addons-table-card">
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Option / Add-on</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Price (₹)</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAddons.map((addon) => {
                    const isSaving = savingId === addon.id;
                    return (
                      <tr key={addon.id}>
                        <td>
                          <div className="addon-name-cell">
                            <strong>{addon.name}</strong>
                            <span>{addon.description}</span>
                          </div>
                        </td>
                        <td><span className="addon-cat-tag">{addon.category}</span></td>
                        <td>
                          <span className={`active-status-pill ${addon.isActive ? 'is-on' : 'is-off'}`}>
                            {addon.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td>
                          <div className="addon-price-input">
                            <span>₹</span>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              aria-label={`${addon.name} price`}
                              value={addonDrafts[addon.id] ?? String(addon.price)}
                              onChange={(e) =>
                                setAddonDrafts(prev => ({ ...prev, [addon.id]: e.target.value }))
                              }
                            />
                          </div>
                        </td>
                        <td>
                          <div className="addon-actions-row">
                            <button
                              type="button"
                              className="admin-btn admin-btn-primary"
                              onClick={() => handleSaveAddon(addon)}
                              disabled={isSaving}
                            >
                              <Save size={13} />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              className="admin-btn admin-btn-secondary"
                              onClick={() => handleSaveAddon(addon, !addon.isActive)}
                              disabled={isSaving}
                            >
                              {addon.isActive ? 'Disable' : 'Enable'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Price Update History Audit Log */}
      <section className="prices-section">
        <div className="prices-section-head">
          <h2 className="history-title-wrap">
            <History size={18} />
            <span>Price Update History</span>
          </h2>
          <span className="section-hint">Immutable audit log of all price updates saved by administrators.</span>
        </div>

        <div className="admin-card">
          {priceHistory.length === 0 ? (
            <div className="prices-empty-box">
              <p>No price changes have been recorded yet. Edit and save any price above to create an audit entry.</p>
            </div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Product ID</th>
                    <th>Product / Option</th>
                    <th>Size / Target</th>
                    <th>Old Price</th>
                    <th>New Price</th>
                    <th>Updated By Admin</th>
                    <th>Updated Date &amp; Time</th>
                  </tr>
                </thead>
                <tbody>
                  {priceHistory.map((h) => (
                    <tr key={h.id}>
                      <td><code>{h.productId}</code></td>
                      <td><strong>{h.productTitle}</strong></td>
                      <td>{h.sizeName || 'Base Price'}</td>
                      <td className="old-price-cell">{formatPrice(h.oldPrice)}</td>
                      <td className="new-price-cell">{formatPrice(h.newPrice)}</td>
                      <td>{h.updatedByAdminName}</td>
                      <td>{formatAuditDateTime(h.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Add New Product Modal */}
      {isAddModalOpen && (
        <div className="admin-modal-backdrop" onClick={() => setIsAddModalOpen(false)}>
          <div className="add-product-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Add New Storefront Product</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="add-product-form">
              <div className="form-row-grid">
                <div className="modal-field full">
                  <label>Product Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Polaroid Retro Print Pack (12 pcs)"
                    value={newProduct.title}
                    onChange={(e) => setNewProduct({ ...newProduct, title: e.target.value })}
                  />
                </div>

                <div className="modal-field">
                  <label>Category *</label>
                  <select
                    value={newProduct.adminCategory}
                    onChange={(e) => setNewProduct({
                      ...newProduct,
                      adminCategory: e.target.value,
                      subCategory: e.target.value
                    })}
                  >
                    <option value="Posters">Posters</option>
                    <option value="Split Posters">Split Posters</option>
                    <option value="Stickers">Stickers</option>
                    <option value="Retro Prints">Retro Prints</option>
                    <option value="Mini Pocket Photos">Mini Pocket Photos</option>
                    <option value="Photobooth Strips">Photobooth Strips</option>
                    <option value="Photo Frames">Photo Frames</option>
                  </select>
                </div>

                <div className="modal-field">
                  <label>Theme</label>
                  <input
                    type="text"
                    placeholder="e.g. Retro, Anime, Minimal"
                    value={newProduct.theme}
                    onChange={(e) => setNewProduct({ ...newProduct, theme: e.target.value })}
                  />
                </div>

                <div className="modal-field">
                  <label>Price (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="e.g. 249"
                    value={newProduct.price}
                    onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                  />
                </div>

                <div className="modal-field">
                  <label>Original / MRP Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Optional"
                    value={newProduct.originalPrice}
                    onChange={(e) => setNewProduct({ ...newProduct, originalPrice: e.target.value })}
                  />
                </div>

                <div className="modal-field full">
                  <label>Image URL</label>
                  <input
                    type="url"
                    placeholder="https://images.unsplash.com/..."
                    value={newProduct.image || ''}
                    onChange={(e) => setNewProduct({ ...newProduct, image: e.target.value })}
                  />
                </div>

                <div className="modal-field full">
                  <label>Description</label>
                  <textarea
                    rows={2}
                    placeholder="Short product description..."
                    value={newProduct.description}
                    onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-form-footer">
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => setIsAddModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-btn admin-btn-primary"
                  disabled={isCreatingProduct}
                >
                  {isCreatingProduct ? 'Adding...' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
