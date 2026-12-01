const VISITOR_STORAGE_KEY = 'ps_visitor_id_v1';
const SESSION_STORAGE_KEY = 'ps_session_id_v1';

let lastTrackedPath = '';
let lastTrackedAt = 0;

function generateAnonId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
}

export function getVisitorId() {
  try {
    let existing = localStorage.getItem(VISITOR_STORAGE_KEY);
    if (!existing) {
      existing = generateAnonId('vis');
      localStorage.setItem(VISITOR_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return generateAnonId('vis');
  }
}

export function getSessionId() {
  try {
    let existing = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!existing) {
      existing = generateAnonId('ses');
      sessionStorage.setItem(SESSION_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return generateAnonId('ses');
  }
}

export function detectClientDeviceType() {
  if (typeof navigator === 'undefined') return 'Desktop';
  const ua = navigator.userAgent || '';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return 'Tablet';
  }
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    return 'Mobile';
  }
  if (typeof window !== 'undefined' && window.innerWidth <= 640) {
    return 'Mobile';
  }
  if (typeof window !== 'undefined' && window.innerWidth <= 1024 && 'ontouchstart' in window) {
    return 'Tablet';
  }
  return 'Desktop';
}

export async function trackPageVisit(pathname) {
  if (!pathname || pathname.startsWith('/admin')) return;

  const now = Date.now();
  if (lastTrackedPath === pathname && now - lastTrackedAt < 3500) {
    return;
  }
  lastTrackedPath = pathname;
  lastTrackedAt = now;

  const visitorId = getVisitorId();
  const sessionId = getSessionId();
  const deviceType = detectClientDeviceType();

  try {
    await fetch('/api/visitors/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        visitorId,
        sessionId,
        path: pathname,
        deviceType
      })
    });
  } catch {
    // Non-blocking: never disrupt customer browsing if backend is temporarily unreachable
  }
}
