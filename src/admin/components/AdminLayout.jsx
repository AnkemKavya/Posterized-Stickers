import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  Tag,
  LogOut,
  Menu,
  X,
  ShieldCheck
} from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import './AdminLayout.css';

export const AdminLayout = () => {
  const { admin, logout } = useAdminAuth();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/admin/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  const adminInitials = (admin?.name || admin?.username || 'A')
    .split(' ')
    .filter(Boolean)
    .map(part => part[0]?.toUpperCase())
    .slice(0, 2)
    .join('');

  return (
    <div className="admin-shell">
      {isMobileMenuOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={closeMobileMenu}
          aria-hidden="true"
        />
      )}

      {/* Admin Sidebar */}
      <aside
        className={`admin-sidebar ${isMobileMenuOpen ? 'open' : ''}`}
        aria-label="Admin Navigation"
      >
        <div className="admin-sidebar-top">
          <div className="admin-brand-row">
            <div className="admin-brand">
              <span className="admin-brand-title">POSTERIZED</span>
              <span className="admin-brand-pill">
                <ShieldCheck size={12} />
                <span>ADMIN CONSOLE</span>
              </span>
            </div>
            <button
              type="button"
              className="admin-mobile-close-btn"
              onClick={closeMobileMenu}
              aria-label="Close Admin Menu"
            >
              <X size={18} />
            </button>
          </div>

          {/* Admin Account Summary */}
          <div className="admin-account-card">
            <div className="admin-avatar-badge" aria-hidden="true">
              {adminInitials || 'A'}
            </div>
            <div className="admin-account-meta">
              <span className="admin-account-name">{admin?.name || 'Administrator'}</span>
              <span className="admin-account-sub">
                {admin?.email || admin?.username || 'admin'}
              </span>
            </div>
          </div>
        </div>

        {/* Strictly required Admin Navigation: Dashboard, Orders, Prices, Logout */}
        <nav className="admin-nav">
          <NavLink
            to="/admin/dashboard"
            className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
            onClick={closeMobileMenu}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </NavLink>

          <NavLink
            to="/admin/orders"
            className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
            onClick={closeMobileMenu}
          >
            <ShoppingBag size={18} />
            <span>Orders</span>
          </NavLink>

          <NavLink
            to="/admin/prices"
            className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
            onClick={closeMobileMenu}
          >
            <Tag size={18} />
            <span>Prices</span>
          </NavLink>
        </nav>

        <div className="admin-sidebar-footer">
          <button
            type="button"
            className="admin-logout-btn"
            onClick={handleLogout}
            disabled={isLoggingOut}
          >
            <LogOut size={18} />
            <span>{isLoggingOut ? 'Signing out...' : 'Logout'}</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="admin-main-viewport">
        {/* Mobile Top Bar */}
        <header className="admin-mobile-topbar">
          <button
            type="button"
            className="admin-mobile-menu-btn"
            onClick={() => setIsMobileMenuOpen(prev => !prev)}
            aria-label="Open Admin Navigation"
          >
            <Menu size={20} />
          </button>
          <div className="admin-mobile-title-wrap">
            <span className="admin-mobile-title">POSTERIZED ADMIN</span>
          </div>
          <div className="admin-mobile-account-chip" title={admin?.email || admin?.username}>
            {adminInitials || 'A'}
          </div>
        </header>

        <main className="admin-content-area">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
