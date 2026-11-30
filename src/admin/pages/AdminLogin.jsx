import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Lock, User, Eye, EyeOff, AlertCircle, ShieldCheck, ArrowRight } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import './AdminLogin.css';

export const AdminLogin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, isLoading, login } = useAdminAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fromPath = location.state?.from?.pathname;
  const redirectTarget =
    fromPath && fromPath.startsWith('/admin') && fromPath !== '/admin/login'
      ? fromPath
      : '/admin/dashboard';

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      navigate(redirectTarget, { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate, redirectTarget]);

  const validate = () => {
    const errors = {};
    if (!identifier.trim()) {
      errors.identifier = 'Admin username or email is required.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 4) {
      errors.password = 'Password must be at least 4 characters.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');

    if (!validate()) return;

    setIsSubmitting(true);
    try {
      await login(identifier.trim(), password);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setServerError(err.message || 'Invalid admin credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="admin-login-page">
      <div className="admin-login-card">
        <div className="admin-login-brand">
          <div className="admin-login-shield">
            <ShieldCheck size={22} />
          </div>
          <div>
            <span className="admin-login-brand-name">POSTERIZED STICKERS</span>
            <span className="admin-login-badge">RESTRICTED ADMIN PORTAL</span>
          </div>
        </div>

        <div className="admin-login-intro">
          <h1 className="admin-login-title">Administrator Sign In</h1>
          <p className="admin-login-subtitle">
            Authenticate with your admin credentials to manage orders, visitor analytics, and product pricing.
          </p>
        </div>

        {serverError && (
          <div className="admin-login-alert" role="alert">
            <AlertCircle size={18} className="alert-icon" />
            <span>{serverError}</span>
          </div>
        )}

        <form className="admin-login-form" onSubmit={handleSubmit} noValidate>
          <div className="admin-form-group">
            <label htmlFor="admin-identifier" className="admin-form-label">
              Admin Username or Email
            </label>
            <div className={`admin-input-wrap ${fieldErrors.identifier ? 'has-error' : ''}`}>
              <User size={17} className="admin-input-icon" />
              <input
                id="admin-identifier"
                type="text"
                name="identifier"
                autoComplete="username"
                placeholder="Enter admin username or email"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (fieldErrors.identifier) {
                    setFieldErrors(prev => ({ ...prev, identifier: '' }));
                  }
                }}
                disabled={isSubmitting}
              />
            </div>
            {fieldErrors.identifier && (
              <span className="admin-field-error">{fieldErrors.identifier}</span>
            )}
          </div>

          <div className="admin-form-group">
            <label htmlFor="admin-password" className="admin-form-label">
              Password
            </label>
            <div className={`admin-input-wrap ${fieldErrors.password ? 'has-error' : ''}`}>
              <Lock size={17} className="admin-input-icon" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors(prev => ({ ...prev, password: '' }));
                  }
                }}
                disabled={isSubmitting}
              />
              <button
                type="button"
                className="admin-password-toggle"
                onClick={() => setShowPassword(prev => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {fieldErrors.password && (
              <span className="admin-field-error">{fieldErrors.password}</span>
            )}
          </div>

          <button
            type="submit"
            className="admin-login-submit"
            disabled={isSubmitting}
          >
            <span>{isSubmitting ? 'Signing in...' : 'Login to Admin Panel'}</span>
            {!isSubmitting && <ArrowRight size={17} />}
          </button>
        </form>

        <div className="admin-login-footer">
          <Lock size={13} />
          <span>Protected session &bull; Unauthorized access prohibited</span>
        </div>
      </div>
    </div>
  );
};
