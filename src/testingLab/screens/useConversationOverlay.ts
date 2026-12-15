import { useCallback, useEffect, useRef, useState, type RefObject, type PointerEvent } from 'react';

/** Motion completion only; no service events or participant state are simulated. */
export function useConversationOverlay(sheet: RefObject<HTMLElement>, onDismiss: () => void, canDismiss?:()=>boolean, exitMs=240) {
  const [closing, setClosing] = useState(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<{ y: number; scale: number; pointer: number }>();
  const dismiss = useCallback(() => {if(!canDismiss||canDismiss())setClosing(true);}, [canDismiss]);
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onDismiss, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : exitMs);
    return () => clearTimeout(timer);
  }, [closing, onDismiss, exitMs]);
  useEffect(() => {
    const composer=()=>sheet.current?.closest('.participant-shell')?.querySelector<HTMLElement>('.shared-text-composer');
    const available=()=>!sheet.current?.closest('.preparation-end')?composer():null;
    if(available())sheet.current?.setAttribute('aria-modal','false');
    const selectors='button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]';
    const focusables = () => [...(sheet.current?.querySelectorAll<HTMLElement>(selectors) ?? []),...(available()?.querySelectorAll<HTMLElement>(selectors)??[])];
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape'&&!event.defaultPrevented) { event.preventDefault(); dismiss(); }
      if (event.key !== 'Tab') return;
      const targets = focusables(); const first = targets[0], last = targets[targets.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const containFocus = (event: FocusEvent) => {
      if (!sheet.current?.contains(event.target as Node)&&!available()?.contains(event.target as Node)) sheet.current?.querySelector<HTMLButtonElement>('[data-sheet-autofocus]:not(:disabled)')?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', keydown); document.addEventListener('focusin', containFocus);
    return () => { document.removeEventListener('keydown', keydown); document.removeEventListener('focusin', containFocus); };
  }, [dismiss, sheet]);
  const release = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId) return;
    const distance = Math.max(0, (event.clientY - current.y) / current.scale);
    gesture.current = undefined; setDragging(false);
    if (!cancelled && distance >= 80) dismiss();
    else setDrag(0);
  };
  return { closing, dismiss, drag, dragging, handleProps: {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (!event.isPrimary || event.button !== 0 || closing) return;
      const node = sheet.current;
      gesture.current = { y: event.clientY, scale: node ? node.getBoundingClientRect().height / node.offsetHeight : 1, pointer: event.pointerId };
      event.currentTarget.setPointerCapture(event.pointerId); setDragging(true);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const current = gesture.current;
      if (current?.pointer === event.pointerId) setDrag(Math.max(0, (event.clientY - current.y) / current.scale));
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => release(event),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => release(event, true),
  } };
}
