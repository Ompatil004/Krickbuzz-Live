const PREF_KEY = 'krikbuzz_wicket_alerts';

export function isNotificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getWicketAlertsEnabled() {
  try {
    return localStorage.getItem(PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setWicketAlertsEnabled(enabled) {
  try {
    localStorage.setItem(PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export async function enableWicketAlerts() {
  if (!isNotificationsSupported()) {
    setWicketAlertsEnabled(true);
    return { granted: false, fallbackOnly: true };
  }

  let permission = window.Notification.permission;
  if (permission === 'default' && typeof window.Notification.requestPermission === 'function') {
    permission = await window.Notification.requestPermission();
  }

  const granted = permission === 'granted';
  setWicketAlertsEnabled(true);
  return { granted, permission };
}

export async function notifyWicket(ball, scoreboard = {}) {
  const title = `WICKET! ${ball.batter || 'Batter'} departs (${ball.wicketType || 'out'})`;
  const body = `${ball.bowler || 'Bowler'} strikes! Score: ${scoreboard.runs ?? 0}/${
    scoreboard.wickets ?? 0
  } (${scoreboard.overs ?? '0.0'} ov)`;

  if (!isNotificationsSupported() || window.Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/images/krikbuzz-logo.png',
          tag: `wicket-${ball.seq || Date.now()}`,
        });
        return true;
      }
    }
    new window.Notification(title, {
      body,
      icon: '/images/krikbuzz-logo.png',
    });
    return true;
  } catch {
    return false;
  }
}
