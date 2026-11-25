import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_CHANGED_EVENT,
  clearStoredSession,
  getStoredEmail,
  readStoredUser,
  storeSession,
} from '../src/lib/authSession.js';

describe('authSession', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('stores a sanitized session and notifies the app', () => {
    const listener = vi.fn();
    window.addEventListener(AUTH_CHANGED_EVENT, listener);
    window.sessionStorage.setItem('todo-auth-email', 'draft@example.com');

    storeSession({
      token: 'access-token',
      user: {
        _id: 'user-1',
        email: 'user@example.com',
        password: 'super-secret',
        resetToken: 'reset-secret',
        preferences: { theme: 'dark', apiKey: 'key-secret' },
      },
    });

    expect(window.localStorage.getItem('token')).toBe('access-token');
    expect(window.localStorage.getItem('todo-user-email')).toBe('user@example.com');
    expect(window.sessionStorage.getItem('todo-auth-email')).toBeNull();
    expect(readStoredUser()).toEqual({
      _id: 'user-1',
      email: 'user@example.com',
      preferences: { theme: 'dark' },
    });
    expect(listener).toHaveBeenCalledOnce();
  });

  it('clears session data and offline cache while preserving unrelated storage', () => {
    const listener = vi.fn();
    window.addEventListener(AUTH_CHANGED_EVENT, listener);
    window.localStorage.setItem('todo-user', '{}');
    window.localStorage.setItem('token', 'token');
    window.localStorage.setItem('todo-legal-accepted-version', '2026-10-26');
    window.localStorage.setItem('kaito-offline-tasks-user-1', 'queue');
    window.localStorage.setItem('kaito-offline-outbox-user-1', 'queue');
    window.localStorage.setItem('unrelated', 'keep');
    window.sessionStorage.setItem('todo-auth-email', 'user@example.com');

    clearStoredSession({ reason: 'sign-out' });

    expect(window.localStorage.getItem('todo-user')).toBeNull();
    expect(window.localStorage.getItem('token')).toBeNull();
    expect(window.localStorage.getItem('todo-legal-accepted-version')).toBeNull();
    expect(window.localStorage.getItem('kaito-offline-tasks-user-1')).toBeNull();
    expect(window.localStorage.getItem('kaito-offline-outbox-user-1')).toBeNull();
    expect(window.localStorage.getItem('unrelated')).toBe('keep');
    expect(window.sessionStorage.getItem('todo-auth-email')).toBeNull();
    expect(listener.mock.calls[0][0].detail).toEqual({ reason: 'sign-out' });
  });

  it('can keep legal consent during logout', () => {
    window.localStorage.setItem('todo-legal-accepted-version', '2026-10-26');

    clearStoredSession({ keepLegalConsent: true, silent: true });

    expect(window.localStorage.getItem('todo-legal-accepted-version')).toBe('2026-10-26');
  });

  it('falls back from the stored email to the sanitized user record', () => {
    window.localStorage.setItem('todo-user', JSON.stringify({
      email: 'user@example.com',
      password: 'secret',
    }));

    expect(getStoredEmail()).toBe('user@example.com');
    expect(readStoredUser()).toEqual({ email: 'user@example.com' });
  });
});
