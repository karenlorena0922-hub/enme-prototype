export function isStandaloneDisplayMode(): boolean {
  const iosNavigator = navigator as Navigator & { standalone?: boolean };
  const standaloneReferrer = document.referrer.startsWith('ios-app://') || document.referrer.startsWith('webapp://');
  return window.matchMedia('(display-mode: standalone)').matches || iosNavigator.standalone === true || standaloneReferrer;
}

export function isIosDevice(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isIosStandaloneDisplayMode(): boolean {
  return isIosDevice() && isStandaloneDisplayMode();
}
