export const AUTH_CHANGED_EVENT = 'todo-auth-changed';

export const LEGAL_VERSION = '2026-10-26';
export const LEGAL_ACCEPTANCE_VERSION = LEGAL_VERSION;

const OFFLINE_STORAGE_PREFIX = 'kaito-offline-';

const LOCAL_STORAGE_KEYS = [
  'todo-user',
  'todo-user-email',
  'token',
  'accessToken',
  'user',
  'todo-legal-accepted-version',
];

const SESSION_STORAGE_KEYS = ['todo-auth-email'];

export const SESSION_KEYS = Object.assign(
  [...LOCAL_STORAGE_KEYS, ...SESSION_STORAGE_KEYS],
  {
    localStorage: LOCAL_STORAGE_KEYS,
    sessionStorage: SESSION_STORAGE_KEYS,
    local: LOCAL_STORAGE_KEYS,
    session: SESSION_STORAGE_KEYS,
  }
);

const SENSITIVE_FIELDS = new Set([
  'password',
  'passwordhash',
  'hashedpassword',
  'passwordconfirm',
  'confirmpassword',
  'currentpassword',
  'newpassword',
  'oldpassword',
  'refreshtoken',
  'accesstoken',
  'token',
  'tokens',
  'sessiontoken',
  'verificationtoken',
  'resettoken',
  'resetpasswordtoken',
  'otp',
  'secret',
  'apikey',
  'privatekey',
  'csrftoken',
  'salt',
]);

const sanitize = (value, depth = 0) => {
  if (Array.isArray(value)) {
    return depth > 6 ? [] : value.map((item) => sanitize(item, depth + 1));
  }

  if (value && typeof value === 'object') {
    if (depth > 6) return {};
    return Object.entries(value).reduce((safe, [key, item]) => {
      if (SENSITIVE_FIELDS.has(key.toLowerCase())) return safe;
      safe[key] = sanitize(item, depth + 1);
      return safe;
    }, {});
  }

  return value;
};

const dispatchAuthChanged = (reason) => {
  if (typeof window === 'undefined') return;
  const detail = { reason };
  const event = typeof CustomEvent === 'function'
    ? new CustomEvent(AUTH_CHANGED_EVENT, { detail })
    : Object.assign(new Event(AUTH_CHANGED_EVENT), { detail });
  window.dispatchEvent(event);
};

export const storeSession = ({ token, user } = {}) => {
  if (typeof window === 'undefined') return;

  try {
    if (token !== undefined && token !== null && String(token).trim()) {
      window.localStorage.setItem('token', String(token));
    }

    if (user !== undefined && user !== null) {
      const safeUser = sanitize(user);
      window.localStorage.setItem('todo-user', JSON.stringify(safeUser));
      if (safeUser?.email) {
        window.localStorage.setItem('todo-user-email', safeUser.email);
      }
    }

    window.sessionStorage.removeItem('todo-auth-email');
  } catch {
    // Storage can be unavailable (private mode / blocked cookies); keep the in-memory flow alive.
  }

  dispatchAuthChanged('session-stored');
};

export const clearStoredSession = (options = {}) => {
  const {
    keepLegalConsent = false,
    reason,
    silent = false,
    dispatch = true,
  } = typeof options === 'string' ? { reason: options } : options;

  if (typeof window === 'undefined') return;

  try {
    LOCAL_STORAGE_KEYS.forEach((key) => {
      if (keepLegalConsent && key === 'todo-legal-accepted-version') return;
      window.localStorage.removeItem(key);
    });

    const storage = window.localStorage;
    const offlineKeys = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(OFFLINE_STORAGE_PREFIX)) offlineKeys.push(key);
    }
    offlineKeys.forEach((key) => storage.removeItem(key));

    SESSION_STORAGE_KEYS.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // Storage can be unavailable; the event still notifies the rest of the app.
  }

  if (!silent && dispatch) dispatchAuthChanged(reason);
};

export const readStoredUser = () => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem('todo-user');
    if (!raw) return null;
    const user = JSON.parse(raw);
    return user && typeof user === 'object' ? sanitize(user) : null;
  } catch {
    return null;
  }
};

export const getStoredEmail = () => {
  if (typeof window === 'undefined') return '';
  try {
    const storedEmail = window.localStorage.getItem('todo-user-email');
    if (storedEmail) return storedEmail;
  } catch {
    return '';
  }
  return readStoredUser()?.email || '';
};

// Shared check for a usable signed-in session (token, cached user and accepted policies).
export const hasActiveAuthenticatedSession = () => {
  if (typeof window === 'undefined') return false;

  let token;
  let acceptedVersion;
  try {
    token = window.localStorage.getItem('token') || '';
    acceptedVersion = window.localStorage.getItem('todo-legal-accepted-version') || '';
  } catch {
    return false;
  }

  return Boolean(
    readStoredUser()?._id &&
      token.trim() &&
      acceptedVersion === LEGAL_ACCEPTANCE_VERSION
  );
};
