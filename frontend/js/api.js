// ===== SAMS API layer =====
// Adjust API_BASE if your server runs on a different host/port.
// Same address as the page (works on the live site and on localhost:4000).
// Only when the screens are opened from a separate dev server (port 5173)
// does it talk to the API on localhost:4000.
const API_BASE = location.port === '5173' ? 'http://localhost:4000' : '';

const Api = (() => {
  // The access token lives only in memory: it is never written to storage where a script
  // could read it. After a reload the secure cookie is used to get a fresh one (restore()).
  let accessToken = null;
  let currentUser = null;
  try {
    localStorage.removeItem('sams_accessToken'); // left behind by earlier versions
    currentUser = JSON.parse(sessionStorage.getItem('sams_user') || 'null');
    localStorage.removeItem('sams_user');
  } catch { /* storage can be blocked; the person just signs in again */ }

  function setSession(token, user) {
    accessToken = token;
    currentUser = user || currentUser;
    try { if (user) sessionStorage.setItem('sams_user', JSON.stringify(user)); if (token) localStorage.setItem('sams_hint', '1'); } catch { /* ignore */ }
  }

  function clearSession() {
    accessToken = null;
    currentUser = null;
    try { sessionStorage.removeItem('sams_user'); localStorage.removeItem('sams_hint'); } catch { /* ignore */ }
  }

  function getUser() {
    return currentUser;
  }

  async function login(email, password) {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include', // needed to receive the httpOnly refresh cookie
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Sign-in failed.');
    setSession(data.accessToken, data.user);
    return data.user;
  }

  async function logout() {
    try {
      await fetch(`${API_BASE}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      /* ignore network errors on logout */
    }
    clearSession();
  }

  async function tryRefresh() {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return false;
      const data = await res.json();
      setSession(data.accessToken, data.user);
      return true;
    } catch {
      return false;
    }
  }

  // Generic authenticated request, with one automatic retry after a token refresh.
  async function request(path, options = {}) {
    const doFetch = () =>
      fetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...(options.headers || {}),
        },
        credentials: 'include',
      });

    let res = await doFetch();

    if (res.status === 401) {
      const refreshed = await tryRefresh();
      if (refreshed) {
        res = await doFetch();
      }
    }

    if (res.status === 401) {
      clearSession();
      throw new Error('SESSION_EXPIRED');
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.code = data.code;
      throw err;
    }
    return data;
  }

  // After a password change the server issues a fresh token without the
  // "must change" flag; keep it and clear the flag on the stored user.
  function applyPasswordChanged(token) {
    setSession(token, { ...currentUser, mustChangePassword: false });
  }

  // After a reload: ask the server (using the secure cookie) for a fresh token and who this is.
  async function restore() {
    if (accessToken) return true;
    let hint = null;
    try { hint = localStorage.getItem('sams_hint'); } catch { /* ignore */ }
    if (!hint) return false; // nobody was signed in here: no need to ask the server
    return tryRefresh();
  }

  // A 60-second pass for opening a printable page in a new tab; the real token never goes in a web address.
  async function printUrl(path) {
    const { token } = await request('/api/auth/print-token', { method: 'POST', body: '{}' });
    return `${API_BASE}${path}?token=${encodeURIComponent(token)}`;
  }

  return {
    restore, printUrl,
    applyPasswordChanged, login, logout, request, getUser, isAuthed: () => !!accessToken,
    getAccessToken: () => accessToken,
    apiBase: API_BASE,
  };
})();