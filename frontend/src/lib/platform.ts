// Which kind of phone this is, for the few things iPhone and Android do differently: how pages move,
// how a press looks, and the Back button. The iPhone app says so itself (lib/appBridge.ts).

export const isAndroid = typeof navigator !== "undefined" && /Android/.test(navigator.userAgent);

// Opened from the home screen, not in a browser tab
export const isInstalled =
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);

// globals.css styles these with the android: and installed: variants
if (isAndroid) document.documentElement.classList.add("android");
if (isInstalled) document.documentElement.classList.add("installed");

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Android's keyboard makes the page shorter, so what sits at the bottom of it (a sheet's buttons) moves
// up above the keyboard. On an iPhone sheets do this themselves (fitKeyboard in phone/sheet.ts).
if (isAndroid) {
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport) viewport.content += ", interactive-widget=resizes-content";
}
