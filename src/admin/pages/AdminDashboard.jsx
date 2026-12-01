import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Eye,
  CalendarDays,
  UserCheck,
  Activity,
  ShoppingBag,
  Clock,
  CheckCircle2,
  RefreshCw,
  Monitor,
  Smartphone,
  Tablet,
  ArrowRight,
  AlertCircle,
  Shield
} from 'lucide-react';
import { formatPrice } from '../../utils/currency';
import './AdminDashboard.css';

function formatDateTimeParts(isoStr) {
  if (!isoStr) return { date: '—', time: '—' };
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '—' };
  return {
    date: d.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' }),
    time: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  };
}

export const AdminDashboard = () => {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [activityTab, setActivityTab] = useState('customers');

  const fetchDashboard = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/dashboard', {
        credentials: 'include',
        cache: 'no-store'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load dashboard statistics.');
      }
      const payload = await res.json();
      setData(payload);
    } catch (err) {
      setError(err.message || 'Unable to load dashboard data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const stats = data?.stats || {
    totalVisitors: 0,
    totalVisits: 0,
    totalPageViews: 0,
    todayVisitors: 0,
    weekVisitors: 0,
    monthVisitors: 0,
    registeredUsers: 0,
    savedCustomerProfiles: 0,
    totalWishlists: 0,
    totalWishlistedItems: 0,
    activeUsers: 0,
    activeVisitors: 0,
    activeCustomerUsers: 0,
    totalOrders: 0,
    pendingOrders: 0,
    completedOrders: 0,
    cancelledOrders: 0,
    totalRevenue: 0
  };

  const statCards = [
    {
      label: 'Total Website Visitors',
      value: stats.totalVisitors,
      sub: `${stats.totalVisits} visits · ${stats.totalPageViews} page views`,
      icon: Eye,
      tone: 'neutral'
    },
    {
      label: "Today's Visitors",
      value: stats.todayVisitors,
      sub: 'Unique visitors today',
      icon: CalendarDays,
      tone: 'blue'
    },
    {
      label: 'Visitors This Week',
      value: stats.weekVisitors,
      sub: 'Unique visitors this week',
      icon: Users,
      tone: 'indigo'
    },
    {
      label: 'Visitors This Month',
      value: stats.monthVisitors,
      sub: 'Unique visitors this month',
      icon: CalendarDays,
      tone: 'teal'
    },
    {
      label: 'Registered / Logged-in Users',
      value: stats.registeredUsers,
      sub: `${stats.savedCustomerProfiles || 0} saved profiles · ${stats.totalWishlistedItems || 0} wishlisted items`,
      icon: UserCheck,
      tone: 'slate'
    },
    {
      label: 'Active Users (15m)',
      value: stats.activeUsers,
      sub: `${stats.activeVisitors} active anonymous visitors`,
      icon: Activity,
      tone: 'emerald'
    },
    {
      label: 'Total Orders',
      value: stats.totalOrders,
      sub: `${formatPrice(stats.totalRevenue)} total order value`,
      icon: ShoppingBag,
      tone: 'dark'
    },
    {
      label: 'Pending Orders',
      value: stats.pendingOrders,
      sub: 'New, Confirmed, Processing, Ready',
      icon: Clock,
      tone: 'amber'
    },
    {
      label: 'Completed Orders',
      value: stats.completedOrders,
      sub: `${stats.cancelledOrders} cancelled`,
      icon: CheckCircle2,
      tone: 'green'
    }
  ];

  const userActivity = data?.userActivity || [];
  const savedCustomers = data?.savedCustomers || [];
  const anonymousVisitors = data?.anonymousVisitors || [];
  const adminLogins = data?.adminLogins || [];
  const adminActivities = data?.adminActivities || [];
  const deviceBreakdown = data?.deviceBreakdown || [];
  const recentOrders = data?.recentOrders || [];
  const recentPriceChanges = data?.recentPriceChanges || [];

  const totalDeviceVisitors = deviceBreakdown.reduce((acc, d) => acc + d.count, 0) || 1;

  const getDeviceIcon = (type) => {
    if (type === 'Mobile') return Smartphone;
    if (type === 'Tablet') return Tablet;
    return Monitor;
  };

  return (
    <div className="admin-dashboard-page">
      <div className="admin-page-header">
        <div>
          <span className="admin-page-eyebrow">OVERVIEW & TELEMETRY</span>
          <h1 className="admin-page-title">Admin Dashboard</h1>
          <p className="admin-page-subtitle">
            Real-time storefront traffic, WhatsApp orders, and pricing activity from the database.
          </p>
        </div>

        <button
          type="button"
          className="admin-btn admin-btn-secondary"
          onClick={fetchDashboard}
          disabled={isLoading}
        >
          <RefreshCw size={15} className={isLoading ? 'spin-icon' : ''} />
          <span>{isLoading ? 'Refreshing...' : 'Refresh Data'}</span>
        </button>
      </div>

      {error && (
        <div className="admin-error-banner" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Website Statistics Grid */}
      <section aria-labelledby="stats-heading" className="dashboard-section">
        <h2 id="stats-heading" className="dashboard-section-title">Website Statistics</h2>
        <div className="stats-cards-grid">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className={`admin-card stat-card tone-${card.tone}`}>
                <div className="stat-card-top">
                  <span className="stat-label">{card.label}</span>
                  <div className="stat-icon-box">
                    <Icon size={17} />
                  </div>
                </div>
                <div className="stat-value">
                  {isLoading && !data ? '—' : card.value}
                </div>
                <div className="stat-sub">{card.sub}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Insights Row: Devices, Recent Orders, Recent Price Updates */}
      <div className="dashboard-mid-grid">
        {/* Device Breakdown */}
        <div className="admin-card dashboard-panel">
          <div className="panel-head">
            <h3>Visitor Devices</h3>
            <span className="panel-meta">{stats.totalVisitors} unique</span>
          </div>
          {deviceBreakdown.length === 0 ? (
            <p className="panel-empty-note">No visitor device data recorded yet.</p>
          ) : (
            <div className="device-bars-list">
              {deviceBreakdown.map((item) => {
                const DevIcon = getDeviceIcon(item.deviceType);
                const pct = Math.round((item.count / totalDeviceVisitors) * 100);
                return (
                  <div key={item.deviceType} className="device-bar-row">
                    <div className="device-bar-label">
                      <span className="device-name-wrap">
                        <DevIcon size={15} />
                        <span>{item.deviceType}</span>
                      </span>
                      <span>{item.count} ({pct}%)</span>
                    </div>
                    <div className="device-progress-track">
                      <div className="device-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent WhatsApp Orders */}
        <div className="admin-card dashboard-panel">
          <div className="panel-head">
            <h3>Recent WhatsApp Orders</h3>
            <Link to="/admin/orders" className="panel-link">
              <span>View all</span>
              <ArrowRight size={14} />
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="panel-empty-note">
              No WhatsApp orders received yet. Orders placed via checkout will appear here immediately.
            </p>
          ) : (
            <div className="mini-list">
              {recentOrders.map(ord => (
                <div key={ord.orderId} className="mini-list-row">
                  <div className="mini-row-main">
                    <span className="mini-title">{ord.orderId} &bull; {ord.customerName}</span>
                    <span className="mini-sub">{ord.orderDate} at {ord.orderTime}</span>
                  </div>
                  <div className="mini-row-right">
                    <span className="mini-price">{formatPrice(ord.totalAmount)}</span>
                    <span className={`order-pill status-${ord.status.toLowerCase()}`}>{ord.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Price Updates */}
        <div className="admin-card dashboard-panel">
          <div className="panel-head">
            <h3>Recent Price Changes</h3>
            <Link to="/admin/prices" className="panel-link">
              <span>Manage prices</span>
              <ArrowRight size={14} />
            </Link>
          </div>
          {recentPriceChanges.length === 0 ? (
            <p className="panel-empty-note">
              No price changes recorded yet. Updates saved in Price Manager are logged here.
            </p>
          ) : (
            <div className="mini-list">
              {recentPriceChanges.map(item => (
                <div key={item.id} className="mini-list-row">
                  <div className="mini-row-main">
                    <span className="mini-title">{item.productTitle}</span>
                    <span className="mini-sub">
                      {item.sizeName ? `${item.sizeName} · ` : ''}by {item.updatedByAdminName}
                    </span>
                  </div>
                  <div className="mini-row-right">
                    <span className="price-diff-text">
                      {formatPrice(item.oldPrice)} &rarr; <strong>{formatPrice(item.newPrice)}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* User Activity Section */}
      <section aria-labelledby="activity-heading" className="dashboard-section">
        <div className="admin-card activity-card">
          <div className="activity-header">
            <div>
              <h2 id="activity-heading" className="dashboard-section-title" style={{ marginBottom: 4 }}>
                User & Visitor Activity
              </h2>
              <p className="activity-subtitle">
                Customers browse without forced login. Authenticated accounts and anonymous visitors are tracked separately.
              </p>
            </div>

            <div className="activity-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activityTab === 'customers'}
                className={`activity-tab-btn ${activityTab === 'customers' ? 'active' : ''}`}
                onClick={() => setActivityTab('customers')}
              >
                Customer Logins ({userActivity.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activityTab === 'profiles'}
                className={`activity-tab-btn ${activityTab === 'profiles' ? 'active' : ''}`}
                onClick={() => setActivityTab('profiles')}
              >
                User Details ({savedCustomers.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activityTab === 'visitors'}
                className={`activity-tab-btn ${activityTab === 'visitors' ? 'active' : ''}`}
                onClick={() => setActivityTab('visitors')}
              >
                Anonymous Visitors ({anonymousVisitors.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activityTab === 'adminActivities'}
                className={`activity-tab-btn ${activityTab === 'adminActivities' ? 'active' : ''}`}
                onClick={() => setActivityTab('adminActivities')}
              >
                Admin Activities ({adminActivities.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activityTab === 'admins'}
                className={`activity-tab-btn ${activityTab === 'admins' ? 'active' : ''}`}
                onClick={() => setActivityTab('admins')}
              >
                Admin Logins ({adminLogins.length})
              </button>
            </div>
          </div>

          {activityTab === 'customers' && (
            userActivity.length === 0 ? (
              <div className="honest-empty-state">
                <UserCheck size={28} />
                <h4>No Authenticated Customer Accounts Logged In</h4>
                <p>
                  Guest storefront access is enabled — normal shoppers are never forced to sign in. Real customer login activity will appear here if optional customer authentication is used.
                </p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>User Name</th>
                      <th>Email / Phone</th>
                      <th>Login Date</th>
                      <th>Login Time</th>
                      <th>Last Active</th>
                      <th>Visits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {userActivity.map(row => {
                      const loginDt = formatDateTimeParts(row.loginAt);
                      const activeDt = formatDateTimeParts(row.lastActiveAt);
                      return (
                        <tr key={row.id}>
                          <td><strong>{row.userName}</strong></td>
                          <td>{[row.email, row.phone].filter(Boolean).join(' · ') || '—'}</td>
                          <td>{loginDt.date}</td>
                          <td>{loginDt.time}</td>
                          <td>{activeDt.date}, {activeDt.time}</td>
                          <td>{row.visitCount}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}

          {activityTab === 'profiles' && (
            savedCustomers.length === 0 ? (
              <div className="honest-empty-state">
                <Users size={28} />
                <h4>No Saved Customer Details Yet</h4>
                <p>
                  When shoppers save their name, phone, delivery addresses, or custom designs in Profile or Checkout, their details are stored in MongoDB and displayed here.
                </p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Customer Name</th>
                      <th>Phone / Email</th>
                      <th>Location</th>
                      <th>Addresses</th>
                      <th>Custom Designs</th>
                      <th>Last Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {savedCustomers.map(cust => {
                      const dt = formatDateTimeParts(cust.updatedAt || cust.lastActiveAt);
                      return (
                        <tr key={cust.id}>
                          <td><strong>{cust.name || 'Guest Customer'}</strong></td>
                          <td>{[cust.phone, cust.email].filter(Boolean).join(' · ') || '—'}</td>
                          <td>{[cust.city, cust.state].filter(Boolean).join(', ') || '—'}</td>
                          <td>{cust.addressesCount}</td>
                          <td>{cust.customDesignsCount}</td>
                          <td>{dt.date}, {dt.time}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}

          {activityTab === 'visitors' && (
            anonymousVisitors.length === 0 ? (
              <div className="honest-empty-state">
                <Eye size={28} />
                <h4>No Storefront Visits Tracked Yet</h4>
                <p>
                  When shoppers browse the customer storefront, anonymous session identifiers and device types are recorded here without storing sensitive personal data.
                </p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Visitor ID</th>
                      <th>Device</th>
                      <th>First Visit</th>
                      <th>Last Active</th>
                      <th>Total Visits</th>
                      <th>Page Views</th>
                      <th>Last Page</th>
                    </tr>
                  </thead>
                  <tbody>
                    {anonymousVisitors.map(v => {
                      const firstDt = formatDateTimeParts(v.firstVisitAt);
                      const lastDt = formatDateTimeParts(v.lastVisitAt);
                      return (
                        <tr key={v.visitorId}>
                          <td><code className="visitor-id-code">{v.visitorId}</code></td>
                          <td>{v.deviceType}</td>
                          <td>{firstDt.date}, {firstDt.time}</td>
                          <td>{lastDt.date}, {lastDt.time}</td>
                          <td><strong>{v.totalVisits}</strong></td>
                          <td>{v.pageViews}</td>
                          <td><span className="path-chip">{v.lastPath || '/'}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}

          {activityTab === 'adminActivities' && (
            adminActivities.length === 0 ? (
              <div className="honest-empty-state">
                <Activity size={28} />
                <h4>No Admin Activities Recorded Yet</h4>
                <p>
                  Admin logins, order status updates, product price edits, and catalog changes are logged directly in MongoDB.
                </p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Admin</th>
                      <th>Action</th>
                      <th>Summary</th>
                      <th>Target ID</th>
                      <th>Date &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminActivities.map(act => {
                      const dt = formatDateTimeParts(act.createdAt);
                      return (
                        <tr key={act.id}>
                          <td><strong>{act.adminName}</strong></td>
                          <td><span className="action-badge">{act.action}</span></td>
                          <td>{act.summary}</td>
                          <td>{act.targetId ? <code className="visitor-id-code">{act.targetId}</code> : '—'}</td>
                          <td>{dt.date}, {dt.time}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}

          {activityTab === 'admins' && (
            adminLogins.length === 0 ? (
              <div className="honest-empty-state">
                <Shield size={28} />
                <h4>No Admin Logins Recorded</h4>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Admin Name</th>
                      <th>Email</th>
                      <th>Login Date</th>
                      <th>Login Time</th>
                      <th>Last Active</th>
                      <th>Sign-In #</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminLogins.map(row => {
                      const loginDt = formatDateTimeParts(row.loginAt);
                      const activeDt = formatDateTimeParts(row.lastActiveAt);
                      return (
                        <tr key={row.id}>
                          <td><strong>{row.userName}</strong></td>
                          <td>{row.email || '—'}</td>
                          <td>{loginDt.date}</td>
                          <td>{loginDt.time}</td>
                          <td>{activeDt.date}, {activeDt.time}</td>
                          <td>{row.visitCount}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </section>
    </div>
  );
};
