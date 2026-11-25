const alarmTimers = new Map();

const hasNotificationSupport = () => typeof window !== 'undefined' && 'Notification' in window;

export const requestFocusNotificationPermission = async () => {
  try {
    if (!hasNotificationSupport()) return false;
    if (window.Notification.permission === 'default') {
      return (await window.Notification.requestPermission()) === 'granted';
    }
    return window.Notification.permission === 'granted';
  } catch (error) {
    console.error('Could not request focus notification permission:', error);
    return false;
  }
};

export const checkFocusNotificationPermission = async () => {
  try {
    return hasNotificationSupport() && window.Notification.permission === 'granted';
  } catch (error) {
    console.error('Could not check focus notification permission:', error);
    return false;
  }
};

export const scheduleFocusAlarm = (session, title, body) => {
  if (!session?._id || !session.endsAt || typeof window === 'undefined') return null;

  const endsAt = new Date(session.endsAt).getTime();
  if (!Number.isFinite(endsAt) || endsAt <= Date.now()) return null;

  cancelFocusAlarm(session._id);
  const timer = window.setTimeout(() => {
    alarmTimers.delete(session._id);
    notifyFocusSessionCompleted(title, body);
  }, endsAt - Date.now());
  alarmTimers.set(session._id, timer);
  return { scheduled: true };
};

export const cancelFocusAlarm = (sessionId) => {
  if (typeof window === 'undefined' || !sessionId) return;
  const timer = alarmTimers.get(sessionId);
  if (timer === undefined) return;
  window.clearTimeout(timer);
  alarmTimers.delete(sessionId);
};

export const notifyFocusSessionCompleted = (title, body) => {
  if (hasNotificationSupport() && window.Notification.permission === 'granted') {
    new window.Notification(title, { body });
  }
};
