import { useLayoutEffect, useRef, useState } from 'react';
export const DEVICE_VIEWPORT = { width: 440, height: 956, dpr: 3 } as const;
export const DEVICE_FRAME = { width: 456, height: 972 } as const;
/** Scale the entire frame, including its fixed logical viewport, to the available group bounds. */
export function useDeviceScale() {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setScale(Math.max(0.01, Math.min((width - 28) / (2 * DEVICE_FRAME.width), (height - 52) / DEVICE_FRAME.height)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, scale };
}
