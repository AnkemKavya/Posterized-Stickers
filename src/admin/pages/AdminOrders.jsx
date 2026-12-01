import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  Filter,
  RefreshCw,
  MessageCircle,
  MapPin,
  Phone,
  Calendar,
  Clock,
  Image as ImageIcon,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  X,
  ShoppingBag,
  Download
} from 'lucide-react';
import { formatPrice } from '../../utils/currency';
import './AdminOrders.css';

const ORDER_STATUSES = ['New', 'Confirmed', 'Processing', 'Ready', 'Completed', 'Cancelled'];

export const AdminOrders = () => {
  const [orders, setOrders] = useState([]);
  const [statusCounts, setStatusCounts] = useState({
    All: 0,
    New: 0,
    Confirmed: 0,
    Processing: 0,
    Ready: 0,
    Completed: 0,
    Cancelled: 0
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');

  const [updatingOrderId, setUpdatingOrderId] = useState('');
  const [expandedMessages, setExpandedMessages] = useState({});
  const [previewImageModal, setPreviewImageModal] = useState(null);

  const fetchOrders = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (statusFilter && statusFilter !== 'All') params.set('status', statusFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (sortOrder) params.set('sort', sortOrder);

      const res = await fetch(`/api/admin/orders?${params.toString()}`, {
        credentials: 'include',
        cache: 'no-store'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load orders.');
      }
      const data = await res.json();
      setOrders(data.orders || []);
      if (data.statusCounts) {
        setStatusCounts(data.statusCounts);
      }
    } catch (err) {
      setError(err.message || 'Unable to fetch orders.');
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, statusFilter, dateFrom, dateTo, sortOrder]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchOrders();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchOrders]);

  const handleStatusChange = async (orderId, nextStatus) => {
    setUpdatingOrderId(orderId);
    setError('');
    setFeedback('');

    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update status.');
      }

      setOrders(prev => prev.map(o => (o.orderId === orderId ? data.order : o)));
      setFeedback(`Order ${orderId} updated to "${nextStatus}".`);
      fetchOrders();
    } catch (err) {
      setError(err.message || 'Unable to update order status.');
    } finally {
      setUpdatingOrderId('');
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('All');
    setDateFrom('');
    setDateTo('');
    setSortOrder('newest');
  };

  const toggleWaMessage = (orderId) => {
    setExpandedMessages(prev => ({
      ...prev,
      [orderId]: !prev[orderId]
    }));
  };

  const buildCustomerWhatsAppLink = (order) => {
    const cleanPhone = String(order.phone || '').replace(/[^0-9]/g, '');
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const text = encodeURIComponent(
      `Hi ${order.customerName}, regarding your Posterized Stickers order ${order.orderId} (Status: ${order.status}) totaling ${formatPrice(order.totalAmount)}.`
    );
    return formattedPhone ? `https://wa.me/${formattedPhone}?text=${text}` : null;
  };

  return (
    <div className="admin-orders-page">
      <div className="admin-page-header">
        <div>
          <span className="admin-page-eyebrow">WHATSAPP ORDER MANAGEMENT</span>
          <h1 className="admin-page-title">Customer Orders</h1>
          <p className="admin-page-subtitle">
            View, search, filter, and manage fulfillment statuses for all WhatsApp orders.
          </p>
        </div>

        <button
          type="button"
          className="admin-btn admin-btn-secondary"
          onClick={fetchOrders}
          disabled={isLoading}
        >
          <RefreshCw size={15} className={isLoading ? 'spin-icon' : ''} />
          <span>Refresh Orders</span>
        </button>
      </div>

      {/* Status Summary Pills */}
      <div className="orders-status-pills">
        {['All', ...ORDER_STATUSES].map((st) => (
          <button
            key={st}
            type="button"
            className={`status-filter-pill ${statusFilter === st ? 'active' : ''}`}
            onClick={() => setStatusFilter(st)}
          >
            <span>{st}</span>
            <span className="pill-count">{statusCounts[st] ?? 0}</span>
          </button>
        ))}
      </div>

      {/* Search & Filters Toolbar */}
      <div className="admin-card orders-toolbar">
        <div className="orders-search-wrap">
          <Search size={16} className="toolbar-icon" />
          <input
            type="text"
            placeholder="Search by Order ID, Customer Name, Phone, or Ref..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search orders"
          />
        </div>

        <div className="orders-filters-group">
          <div className="filter-control">
            <Filter size={14} />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="All">All Statuses</option>
              {ORDER_STATUSES.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>

          <div className="filter-control">
            <Calendar size={14} />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Filter from date"
              title="From date"
            />
          </div>

          <div className="filter-control">
            <span className="date-sep">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Filter to date"
              title="To date"
            />
          </div>

          <div className="filter-control">
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              aria-label="Sort orders"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>

          {(searchQuery || statusFilter !== 'All' || dateFrom || dateTo || sortOrder !== 'newest') && (
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={resetFilters}
            >
              Reset
            </button>
          )}
        </div>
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

      {/* Orders List */}
      {isLoading && orders.length === 0 ? (
        <div className="admin-card orders-empty-state">
          <p>Loading customer orders...</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="admin-card orders-empty-state">
          <ShoppingBag size={36} />
          <h3>No orders found</h3>
          <p>
            {statusCounts.All === 0
              ? 'Customer orders placed through the WhatsApp checkout workflow will appear here.'
              : 'No orders match your current search or filter criteria.'}
          </p>
        </div>
      ) : (
        <div className="admin-orders-list">
          {orders.map((order) => {
            const waCustomerHref = buildCustomerWhatsAppLink(order);
            const isExpanded = Boolean(expandedMessages[order.orderId]);

            return (
              <article key={order.orderId} className="admin-card admin-order-card">
                {/* Order Card Header */}
                <div className="order-card-top">
                  <div className="order-identity">
                    <div className="order-id-row">
                      <span className="order-id-badge">{order.orderId}</span>
                      <span className="wa-ref-badge">
                        <MessageCircle size={12} />
                        <span>Ref: {order.whatsappReference}</span>
                      </span>
                      <span className={`order-pill status-${order.status.toLowerCase()}`}>
                        {order.status}
                      </span>
                    </div>
                    <div className="order-timestamp-row">
                      <span><Calendar size={13} /> {order.orderDate}</span>
                      <span><Clock size={13} /> {order.orderTime}</span>
                    </div>
                  </div>

                  <div className="order-status-controls">
                    <div className="order-amount-box">
                      <span className="amount-label">Total Amount</span>
                      <span className="amount-val">{formatPrice(order.totalAmount)}</span>
                    </div>

                    <div className="status-select-group">
                      <label htmlFor={`status-${order.orderId}`} className="sr-only">
                        Order Status
                      </label>
                      <select
                        id={`status-${order.orderId}`}
                        className={`status-dropdown status-${order.status.toLowerCase()}`}
                        value={order.status}
                        disabled={updatingOrderId === order.orderId}
                        onChange={(e) => handleStatusChange(order.orderId, e.target.value)}
                      >
                        {ORDER_STATUSES.map(st => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Customer Info + Ordered Items Grid */}
                <div className="order-card-body">
                  {/* Customer Details Column */}
                  <div className="order-customer-col">
                    <h4 className="order-col-heading">Customer Details</h4>
                    <div className="customer-info-block">
                      <div className="customer-name-line">{order.customerName}</div>
                      <div className="customer-detail-line">
                        <Phone size={13} />
                        <span>{order.phone}</span>
                      </div>
                      <div className="customer-detail-line">
                        <MapPin size={13} />
                        <span>
                          {order.address}, {order.city}, {order.state} — {order.pincode}
                        </span>
                      </div>
                      {order.email && (
                        <div className="customer-detail-line muted">Email: {order.email}</div>
                      )}
                      {order.notes && (
                        <div className="order-notes-box">
                          <strong>Notes:</strong> {order.notes}
                        </div>
                      )}
                    </div>

                    <div className="order-cost-breakdown">
                      <div><span>Subtotal:</span> <span>{formatPrice(order.subtotal)}</span></div>
                      <div>
                        <span>Delivery:</span>
                        <span>{order.deliveryFee === 0 ? 'FREE' : formatPrice(order.deliveryFee)}</span>
                      </div>
                    </div>

                    {waCustomerHref && (
                      <a
                        href={waCustomerHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="admin-wa-reply-btn"
                      >
                        <MessageCircle size={15} />
                        <span>Message Customer on WhatsApp</span>
                      </a>
                    )}
                  </div>

                  {/* Ordered Products Column */}
                  <div className="order-items-col">
                    <h4 className="order-col-heading">
                      Ordered Products ({order.items?.length || 0})
                    </h4>

                    <div className="ordered-items-stack">
                      {(order.items || []).map((item) => (
                        <div key={item.id || `${order.orderId}-${item.productId}`} className="ordered-item-box">
                          <div className="ordered-item-main">
                            {item.imageRef ? (
                              <button
                                type="button"
                                className="item-img-preview-btn"
                                onClick={() => setPreviewImageModal({
                                  src: item.imageRef,
                                  title: item.title,
                                  fileName: item.uploadedFileName
                                })}
                                title="View product / uploaded image"
                              >
                                <img src={item.imageRef} alt={item.title} />
                              </button>
                            ) : (
                              <div className="item-img-placeholder">
                                <ImageIcon size={18} />
                              </div>
                            )}

                            <div className="ordered-item-info">
                              <div className="ordered-item-title-row">
                                <span className="ordered-item-title">{item.title}</span>
                                <span className="ordered-item-line-total">
                                  {formatPrice(item.lineTotal)}
                                </span>
                              </div>

                              <div className="ordered-item-tags">
                                <span className="item-meta-tag">
                                  Type: {item.productType || item.category}
                                </span>
                                {item.selectedSize && (
                                  <span className="item-meta-tag">
                                    Size: {item.selectedSize}
                                  </span>
                                )}
                                <span className="item-meta-tag">
                                  Qty: {item.quantity} &times; {formatPrice(item.unitPrice)}
                                </span>
                                {item.isCustom && (
                                  <span className="item-meta-tag custom-tag">Custom Product</span>
                                )}
                              </div>

                              {/* Customization Details & Image Reference */}
                              {(item.isCustom || item.customText || item.customDesign || item.customInstructions || item.uploadedFileName) && (
                                <div className="custom-details-box">
                                  {item.customText && (
                                    <div><strong>Custom Text:</strong> "{item.customText}"</div>
                                  )}
                                  {item.customDesign && (
                                    <div><strong>Layout / Style:</strong> {item.customDesign}</div>
                                  )}
                                  {item.customInstructions && (
                                    <div><strong>Instructions:</strong> {item.customInstructions}</div>
                                  )}
                                  {item.imageRef && (
                                    <div className="upload-ref-line">
                                      <strong>Image Ref:</strong>{' '}
                                      <button
                                        type="button"
                                        className="ref-preview-link"
                                        onClick={() => setPreviewImageModal({
                                          src: item.imageRef,
                                          title: item.title,
                                          fileName: item.uploadedFileName,
                                          sizeBytes: item.imageSizeBytes
                                        })}
                                      >
                                        {item.uploadedFileName || item.imageRef}
                                      </button>
                                      {item.imageSizeBytes > 0 && (
                                        <span className="img-size-note">
                                          {' '}({Math.max(1, Math.round(item.imageSizeBytes / 1024))} KB)
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* WhatsApp Message Preview Accordion */}
                {order.whatsappMessage && (
                  <div className="order-wa-footer">
                    <button
                      type="button"
                      className="wa-toggle-btn"
                      onClick={() => toggleWaMessage(order.orderId)}
                    >
                      <span>WhatsApp Order Message ({order.whatsappReference})</span>
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>

                    {isExpanded && (
                      <pre className="wa-message-pre">{order.whatsappMessage}</pre>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Image Preview Modal */}
      {previewImageModal && (
        <div className="admin-modal-backdrop" onClick={() => setPreviewImageModal(null)}>
          <div className="admin-image-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <h3>{previewImageModal.title}</h3>
                {previewImageModal.fileName && (
                  <p className="modal-ref-sub">
                    Uploaded File: {previewImageModal.fileName}
                    {previewImageModal.sizeBytes > 0
                      ? ` (${Math.max(1, Math.round(previewImageModal.sizeBytes / 1024))} KB)`
                      : ''}
                  </p>
                )}
              </div>
              <div className="modal-header-actions">
                <a
                  href={previewImageModal.src}
                  download={previewImageModal.fileName || 'customer-artwork'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="admin-btn admin-btn-secondary modal-download-btn"
                >
                  <Download size={14} />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setPreviewImageModal(null)}
                  aria-label="Close image preview"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="admin-modal-img-wrap">
              <img src={previewImageModal.src} alt={previewImageModal.title} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
