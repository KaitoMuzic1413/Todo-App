export const LEGAL_ACCEPTANCE_VERSION = '2026-10-26';

// Shared check for a usable signed-in session (token, cached user and accepted policies).
export const hasActiveAuthenticatedSession = () => {
  const storedUser = localStorage.getItem('todo-user');
  let user;
  try {
    user = storedUser ? JSON.parse(storedUser) : null;
  } catch {
    return false;
  }

  const token = localStorage.getItem('token');
  return Boolean(
    user?._id &&
      token?.trim() &&
      localStorage.getItem('todo-legal-accepted-version') === LEGAL_ACCEPTANCE_VERSION
  );
};
