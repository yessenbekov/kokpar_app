// PWA detection helpers + global beforeinstallprompt capture

export function isInPwa() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.navigator.standalone === true
  );
}

export function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.MSStream;
}

export function isAndroid() {
  return /Android/.test(navigator.userAgent);
}

/** Browsers inside other apps can't add a site to the home screen */
export function isInAppBrowser() {
  return /Instagram|FBAN|FBAV|TikTok|musical_ly|Telegram/i.test(navigator.userAgent);
}

let _deferredPrompt = null;
const _listeners = new Set();

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  _deferredPrompt = e;
  for (const fn of _listeners) fn(e);
});

export function getInstallPrompt() {
  return _deferredPrompt;
}

/** Shows the browser's install window; true if the player agreed. An offer works once, so it is forgotten right away. */
export async function showInstallPrompt() {
  const prompt = _deferredPrompt;
  if (!prompt) return false;
  _deferredPrompt = null;
  for (const fn of _listeners) fn(null);
  prompt.prompt();
  const { outcome } = await prompt.userChoice;
  return outcome === "accepted";
}

export function onInstallPromptAvailable(fn) {
  _listeners.add(fn);
  if (_deferredPrompt) fn(_deferredPrompt);
  return () => _listeners.delete(fn);
}
