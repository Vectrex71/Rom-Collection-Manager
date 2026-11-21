const DEFAULT_MONITOR_URL =
  'https://ais-pre-f2nkxh4jwzzwsvw3iinwko-159566478505.europe-west3.run.app';
const SERVICE_ID = 'rom-manager';
const SESSION_STORAGE_KEY = `synlabs_wake_sent_${SERVICE_ID}`;

let inMemorySent = false;

function getMonitorEndpoint(): string {
  const configured = (import.meta.env.VITE_MONITOR_URL || '').trim();
  const baseUrl = (configured || DEFAULT_MONITOR_URL).replace(/\/+$/, '');
  return baseUrl.endsWith('/api/hit') ? baseUrl : `${baseUrl}/api/hit`;
}

/**
 * Sends a passive, non-blocking wake beacon to the Syn-Labs TV-Dashboard
 * once per browser session (throttled via sessionStorage).
 */
export function sendWakeBeacon(): void {
  if (typeof window === 'undefined' || inMemorySent) {
    return;
  }

  try {
    if (window.sessionStorage.getItem(SESSION_STORAGE_KEY) === '1') {
      inMemorySent = true;
      return;
    }
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, '1');
  } catch {
    // Ignore storage access errors in restricted iframe/privacy contexts
  }

  inMemorySent = true;

  const endpointUrl = getMonitorEndpoint();
  const payload = JSON.stringify({ id: SERVICE_ID, event: 'wake' });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
      const queued = navigator.sendBeacon(endpointUrl, blob);
      if (queued) {
        return;
      }
    }

    if (typeof fetch === 'function') {
      fetch(endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Never interrupt app execution for passive telemetry
  }
}
