// Only a lock flag is shared between tabs. No PIN or trip data goes into it.
const KEY = 'itinera-device-locked';
const EVENT = 'itinera-device-lock';
const UNLOCK_EVENT = 'itinera-device-unlock';
export function isDeviceLocked() {
  try { return window.localStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function lockDevice() {
  try { window.localStorage.setItem(KEY, '1'); } catch { /* The current tab still locks. */ }
  window.ItineraOfflineStore?.lock();
  window.dispatchEvent(new Event(EVENT));
}
export function unlockDevice() {
  try { window.localStorage.removeItem(KEY); } catch { /* Server login still verifies the PIN. */ }
  window.dispatchEvent(new Event(UNLOCK_EVENT));
}
export function watchDeviceLock(listener) {
  const current = () => listener(isDeviceLocked());
  const storage = event => { if (event.key === KEY || event.key === null) current(); };
  const page = () => { if (isDeviceLocked()) listener(true); };
  // lockDevice must also hide this tab when persistent storage is unavailable.
  const local = () => listener(true);
  const unlocked = () => listener(false);
  window.addEventListener(EVENT, local);
  window.addEventListener(UNLOCK_EVENT, unlocked);
  window.addEventListener('storage', storage);
  window.addEventListener('pageshow', page);
  return () => {
    window.removeEventListener(EVENT, local);
    window.removeEventListener(UNLOCK_EVENT, unlocked);
    window.removeEventListener('storage', storage);
    window.removeEventListener('pageshow', page);
  };
}
