import React, { useEffect, useState } from 'react';
import { isIosDevice, isStandaloneDisplayMode } from '../../pwa/displayMode';
import './preview-status-bar.css';

function localTime(now: Date) {
  return `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`;
}
/** Original 87:4725 artwork; only its outlined sample clock is covered by live local text. */
export function PreviewStatusBar({ artwork = '/assets/signing-home/status-bar.svg', figmaNode = '87:4725', width = 416, separateAssets=false }: { artwork?: string; figmaNode?: string; width?: number; separateAssets?:boolean } = {}) {
  const [desktopPreview] = useState(() => !isIosDevice() && !/Android|Mobile/i.test(navigator.userAgent) && !isStandaloneDisplayMode());
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!desktopPreview) return;
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 1000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh); };
  }, [desktopPreview]);
  if (!desktopPreview) return <div className="preview-native-safe-area" aria-hidden="true" />;
  return <div className={'preview-status-bar'+(separateAssets?' preview-status-bar--parts':'')} style={width === 416 ? undefined : {width}} data-figma-node={figmaNode} role="group" aria-label="Desktop preview status bar. Signal, Wi-Fi and battery are simulated artwork.">
    {separateAssets?<span className="preview-status-bar__parts" aria-hidden="true">{['cutout','wifi','signal','battery'].map(name=><img key={name} className={'preview-status-bar__'+name} src={`/assets/connection/${name}.svg`} alt=""/>)}</span>:<img src={artwork} width={width} height="52" style={width === 416 ? undefined : {width}} alt="" aria-hidden="true" />}
    <time className="preview-status-bar__time" dateTime={now.toISOString()} aria-label={`Current local time ${localTime(now)}`} aria-live="off">{localTime(now)}</time>
  </div>;
}
