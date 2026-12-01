import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageVisit } from '../services/visitorService';

/**
 * Tracks anonymous visitor navigation across public customer routes.
 * Excludes /admin/* routes so admin checks do not skew storefront statistics.
 */
export const VisitorTracker = () => {
  const location = useLocation();

  useEffect(() => {
    if (!location.pathname.startsWith('/admin')) {
      trackPageVisit(location.pathname);
    }
  }, [location.pathname]);

  return null;
};
