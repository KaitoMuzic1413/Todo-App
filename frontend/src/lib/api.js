import axios from 'axios';
import { API_BASE_URL } from './apiConfig.js';
import { clearStoredSession, storeSession } from './authSession.js';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  withCredentials: true,
});

const AUTH_PATHS_WITHOUT_REFRESH = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/verify-reset-otp',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/resend-verification',
  '/auth/restore-account',
]);

const getFallbackOrigin = () => (typeof window === 'undefined' ? 'http://localhost' : window.location.origin);

const getApiBasePath = () => {
  try {
    return new URL(API_BASE_URL, getFallbackOrigin()).pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
};

const API_BASE_PATH = getApiBasePath();

const getRequestPathname = (url = '') => {
  try {
    const pathname = new URL(url, getFallbackOrigin()).pathname.replace(/\/+$/, '') || '/';
    if (API_BASE_PATH && (pathname === API_BASE_PATH || pathname.startsWith(`${API_BASE_PATH}/`))) {
      return pathname.slice(API_BASE_PATH.length) || '/';
    }
    return pathname;
  } catch {
    return String(url).split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  }
};

const isAuthEndpoint = (url) => AUTH_PATHS_WITHOUT_REFRESH.has(getRequestPathname(url));

const redirectToSignIn = () => {
  if (typeof window === 'undefined' || window.location.pathname === '/signin') return;
  window.location.href = '/signin';
};

const endSession = (reason) => {
  clearStoredSession({ reason });
  redirectToSignIn();
};

const applyRefreshedSession = (data) => {
  if (!data?.token && !data?.user) return;
  storeSession({
    ...(data?.token ? { token: data.token } : {}),
    ...(data?.user ? { user: data.user } : {}),
  });
};

const isDefinitiveAuthFailure = (error) => error?.response?.status === 401;

const getTokenExpiryMs = (token) => {
  try {
    const payload = token.split('.')[1];
    if (!payload) return 0;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(window.atob(normalized));
    if (decoded?.exp === undefined || decoded?.exp === null || decoded?.exp === '') return 0;
    const expiry = Number(decoded.exp) * 1000;
    return Number.isFinite(expiry) && expiry > 0 ? expiry : 0;
  } catch {
    return 0;
  }
};

const isTokenExpiringSoon = (token) => {
  if (!token) return false;
  const expiry = getTokenExpiryMs(token);
  if (!expiry) return false;
  return expiry - Date.now() <= 60 * 1000;
};

let refreshRequest = null;

const refreshAccessToken = async () => {
  if (!refreshRequest) {
    refreshRequest = axios.post(
      `${API_BASE_URL}/auth/refresh`,
      {},
      {
        timeout: 20000,
        withCredentials: true,
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      }
    ).finally(() => {
      refreshRequest = null;
    });
  }
  return refreshRequest;
};

api.interceptors.request.use(async (config) => {
  const requestUrl = config.url || '';
  let token = localStorage.getItem('token');
  const hasStoredUser = Boolean(localStorage.getItem('todo-user'));

  if (!isAuthEndpoint(requestUrl) && ((token && isTokenExpiringSoon(token)) || (!token && hasStoredUser))) {
    try {
      const { data } = await refreshAccessToken();
      applyRefreshedSession(data);
      if (data?.token) token = data.token;
    } catch {
      // Keep the existing token; the response interceptor handles rejected refreshes.
    }
  }

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers['X-Requested-With'] = 'XMLHttpRequest';
  return config;
});

api.interceptors.response.use(
  (response) => {
    const refreshedToken = response.headers?.['x-auth-token'];
    if (refreshedToken) storeSession({ token: refreshedToken });
    return response;
  },
  async (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';

    if (error.response?.data?.code === 'ACCOUNT_DEACTIVATED') {
      endSession('deactivated');
      return Promise.reject(error);
    }

    if (status === 401 && !isAuthEndpoint(requestUrl)) {
      const retried = Boolean(error.config?.__retriedAfterRefresh);
      if (!retried) {
        try {
          const { data } = await refreshAccessToken();
          applyRefreshedSession(data);
          return api({ ...error.config, __retriedAfterRefresh: true });
        } catch (refreshError) {
          // Only end the session when the refresh token itself was rejected.
          // Transient network/timeout/server errors must not sign the user out.
          if (isDefinitiveAuthFailure(refreshError)) endSession('session-expired');
          return Promise.reject(error);
        }
      }

      endSession('session-expired');
      return Promise.reject(error);
    }

    return Promise.reject(error);
  }
);

export const loginWithEmail = (email, password) => api.post('/auth/login', { email, password });

export const registerWithEmail = (email, password, name) => api.post('/auth/register', { email, password, ...(name ? { name } : {}) });

export const forgotPassword = (email) => api.post('/auth/forgot-password', { email });

export const verifyResetOtp = (email, otp) => api.post('/auth/verify-reset-otp', { email, otp });

export const resetPassword = (email, otp, newPassword, name) => api.post('/auth/reset-password', { email, otp, newPassword, ...(name ? { name } : {}) });

export const logoutUser = () => api.post('/auth/logout');
export const restoreAccount = (email, password) => api.post('/auth/restore-account', { email, password });
export const deactivateAccount = () => api.delete('/users/account');

export const verifyEmail = (token, email) => api.get('/auth/verify-email', { params: { token, email } });

export const resendVerificationEmail = (email) => api.post('/auth/resend-verification', { email });

export const fetchUserPreferences = () => api.get('/users/preferences');

export const saveUserPreferences = (preferences) => api.patch('/users/preferences', preferences);
export const updateUserProfile = (name) => api.patch('/users/profile', { name });
export const updateUserAvatar = (avatarUrl) => api.patch('/users/profile/avatar', { avatarUrl });
export const fetchCurrentUser = () => api.get('/users/current');

export const fetchNotifications = (filter = 'all') => api.get('/notifications', { params: { filter } });
export const translateNotificationTexts = (texts, targetLanguage) => api.post('/notifications/translate', { texts, targetLanguage });
export const fetchUnreadNotificationCount = () => api.get('/notifications/unread-count');
export const fetchNotification = (notificationId) => api.get(`/notifications/${notificationId}`);
export const markNotificationRead = (notificationId) => api.patch(`/notifications/${notificationId}/read`);
export const markAllNotificationsRead = () => api.patch('/notifications/read-all');
export const fetchAdminNotifications = () => api.get('/notifications/admin');
export const deleteAdminNotification = (notificationId) => api.delete(`/notifications/admin/${notificationId}`);
export const sendAdminNotification = (payload, requestId) => api.post('/notifications/admin', payload, {
  headers: { 'Idempotency-Key': requestId },
});

export const fetchActiveFocusSession = () => api.get('/focus/active');
export const fetchFocusSummary = () => api.get('/focus/summary');
export const startFocusSession = (payload) => api.post('/focus', payload);
export const updateFocusSession = (sessionId, action) => api.patch(`/focus/${sessionId}/${action}`);

export const fetchProductivityAnalytics = (range, timeZone) =>
  api.get('/analytics', { params: { range, timeZone } });

export const fetchGamificationSummary = (timeZone) =>
  api.get('/gamification', { params: { timeZone } });

export const fetchTasks = (userId, contentType) => api.get('/tasks', { params: { userId, ...(contentType ? { contentType } : {}) } });

export const fetchCalendarTasks = ({ start, endExclusive }) =>
  api.get('/tasks/calendar', { params: { start, endExclusive } });

export const fetchCalendarNotes = (dates) =>
  api.get('/calendar-notes', { params: { dates: dates.join(',') } });

export const saveCalendarNote = (dateKey, content, merges) =>
  api.put(`/calendar-notes/${encodeURIComponent(dateKey)}`, {
    ...(content !== undefined ? { content } : {}),
    ...(merges !== undefined ? { merges } : {}),
  });

export const fetchTimetable = () => api.get('/timetable');

export const saveTimetableSettings = (settings) => api.put('/timetable/settings', settings);

export const createTimetableSubject = (payload) => api.post('/timetable/subjects', payload);

export const updateTimetableSubject = (subjectId, payload) => api.put(`/timetable/subjects/${subjectId}`, payload);

export const deleteTimetableSubject = (subjectId) => api.delete(`/timetable/subjects/${subjectId}`);

export const copyTimetableDay = (fromDayOfWeek, toDayOfWeek) =>
  api.post('/timetable/subjects/copy-day', { fromDayOfWeek, toDayOfWeek });

export const createTask = ({ userId, title, contentType, content, items, important, parentTaskId, startAt, dueAt, estimatedMinutes, timeZone, createdFromCalendar }) => api.post('/tasks', {
  userId,
  title,
  contentType,
  content,
  items,
  important,
  parentTaskId,
  startAt,
  dueAt,
  estimatedMinutes,
  timeZone,
  createdFromCalendar,
});

export const createRecurringTask = ({
  userId,
  title,
  content,
  important,
  startAt,
  dueAt,
  estimatedMinutes,
  timeZone,
  createdFromCalendar = true,
  recurrence,
}) => api.post('/tasks/recurring', {
  userId,
  title,
  content,
  important,
  startAt,
  dueAt,
  estimatedMinutes,
  timeZone,
  createdFromCalendar,
  recurrence,
});

export const updateRecurringTask = (taskId, userId, payload) =>
  api.put(`/tasks/${taskId}/recurring`, { userId, ...payload });

export const deleteRecurringTask = (taskId, userId, payload) =>
  api.delete(`/tasks/${taskId}/recurring`, { data: { userId, ...payload } });

export const updateTask = (taskId, userId, payload) => api.put(`/tasks/${taskId}`, { userId, ...payload });

export const toggleTaskStatus = (taskId, userId) => api.patch(`/tasks/${taskId}/toggle`, {
  userId,
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
});

export const deleteTask = (taskId, userId) => api.delete(`/tasks/${taskId}`, { data: { userId } });

export const fetchTrashTasks = (userId, filters = {}) =>
  api.get('/tasks/trash/all', {
    params: {
      userId,
      status: filters.status || 'all',
      period: filters.period || 'all',
      ...(filters.start ? { start: filters.start } : {}),
      ...(filters.endExclusive ? { endExclusive: filters.endExclusive } : {}),
    },
  });

export const restoreTask = (taskId, userId) => api.patch(`/tasks/${taskId}/restore`, { userId });

export const deleteTaskPermanently = (taskId, userId) => api.delete(`/tasks/${taskId}/permanent`, { data: { userId } });

export const clearTrash = (userId) => api.delete('/tasks/trash/clear', { data: { userId } });

export const getUserQuota = (userId) => api.get(`/tasks/quota/${userId}`);

export const fetchPremiumStatus = () => api.get('/premium/me');

export const redeemPremiumInvite = (code) => api.post('/premium/redeem', { code });

export const fetchPremiumInvites = () => api.get('/premium/invite/list');

export const createPremiumInvite = (payload) => api.post('/premium/invite/create', payload);

export const deletePremiumInvite = (inviteId) => api.delete(`/premium/invite/${inviteId}`);

export const fetchPushConfig = () => api.get('/push/public-key');

export const savePushSubscription = (subscription) => api.post('/push/subscribe', subscription);

export const removePushSubscription = (endpoint) => api.delete('/push/subscribe', { data: { endpoint } });

export const uploadAttachment = (file, { taskId = null, title, description = '', onUploadProgress } = {}) => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('title', title);
  formData.append('description', description);
  if (taskId) formData.append('taskId', taskId);
  return api.post('/attachments/upload', formData, {
    timeout: 120000,
    onUploadProgress: (event) => {
      if (event.total) onUploadProgress?.(Math.round((event.loaded / event.total) * 100));
    },
  });
};
export const fetchAttachments = () => api.get('/attachments');
export const updateAttachment = (attachmentId, payload) => api.patch(`/attachments/${attachmentId}`, payload);
export const deleteAttachment = (attachmentId) => api.delete(`/attachments/${attachmentId}`);
export const fetchTrashAttachments = () => api.get('/attachments/trash/all');
export const restoreAttachment = (attachmentId) => api.patch(`/attachments/${attachmentId}/restore`);
export const deleteAttachmentPermanently = (attachmentId) => api.delete(`/attachments/${attachmentId}/permanent`);
export const clearTrashAttachments = () => api.delete('/attachments/trash/clear');
export const downloadAttachment = (attachmentId, preview = false) => api.get(`/attachments/${attachmentId}/download`, {
  params: preview ? { preview: 'true' } : undefined,
  responseType: 'blob',
});

export default api;

export const updateNotificationState = (notificationId, action) => api.patch(`/notifications/${notificationId}/state`, { action });
