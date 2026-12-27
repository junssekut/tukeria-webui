import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './TooltipLayer.module.scss';

// Replaces the browser's native `title` tooltips app-wide with a styled one.
// A MutationObserver moves every `title` attribute into `data-tooltip` as soon as
// it appears, so the native tooltip never shows; hover or keyboard focus then
// shows the text in a single floating layer.

const SHOW_DELAY_MS = 400;
// Moving straight from one tooltip target to the next shows the next one at once.
const SKIP_DELAY_MS = 300;
const GAP = 8;
const EDGE = 8;

type ActiveTooltip = { el: HTMLElement; text: string };

const convertTitle = (el: Element) => {
  if (!(el instanceof HTMLElement)) return;
  const title = el.getAttribute('title');
  if (title === null) return;
  el.removeAttribute('title');
  const text = title.trim();
  if (!text) {
    delete el.dataset.tooltip;
    return;
  }
  el.dataset.tooltip = text;
  // Icon-only controls relied on `title` for their accessible name.
  const hasName =
    el.hasAttribute('aria-label') ||
    el.hasAttribute('aria-labelledby') ||
    Boolean(el.textContent?.trim());
  if (!hasName) el.setAttribute('aria-label', text);
};

const convertTree = (root: Element) => {
  convertTitle(root);
  root.querySelectorAll('[title]').forEach(convertTitle);
};

const findTarget = (node: EventTarget | null): HTMLElement | null => {
  if (!(node instanceof Element)) return null;
  const el = node.closest('[data-tooltip]');
  return el instanceof HTMLElement ? el : null;
};

export function TooltipLayer() {
  const [active, setActive] = useState<ActiveTooltip | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let showTimer: number | undefined;
    let current: HTMLElement | null = null;
    let visible = false;
    let hiddenAt = 0;

    const hide = () => {
      window.clearTimeout(showTimer);
      if (visible) hiddenAt = Date.now();
      current = null;
      visible = false;
      setActive(null);
    };

    const show = (el: HTMLElement, immediate: boolean) => {
      window.clearTimeout(showTimer);
      const text = el.dataset.tooltip ?? '';
      if (!text) {
        hide();
        return;
      }
      current = el;
      const open = () => {
        if (current !== el || !el.isConnected) return;
        visible = true;
        setActive({ el, text: el.dataset.tooltip ?? text });
      };
      if (immediate || visible || Date.now() - hiddenAt < SKIP_DELAY_MS) open();
      else showTimer = window.setTimeout(open, SHOW_DELAY_MS);
    };

    convertTree(document.body);
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          convertTitle(mutation.target as Element);
          // Text changed while showing (e.g. a countdown): update in place.
          if (mutation.target === current && visible) {
            setActive({ el: current, text: current.dataset.tooltip ?? '' });
          }
        } else {
          mutation.addedNodes.forEach((node) => {
            if (node instanceof Element) convertTree(node);
          });
        }
      }
      if (current && !current.isConnected) hide();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['title'],
    });

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const el = findTarget(event.target);
      if (el && el === current) return;
      if (el) show(el, false);
      else if (current) hide();
    };
    const onPointerOut = (event: PointerEvent) => {
      if (!event.relatedTarget && current) hide();
    };
    const onFocusIn = (event: FocusEvent) => {
      const el = findTarget(event.target);
      if (el && event.target instanceof Element && event.target.matches(':focus-visible')) {
        show(el, true);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && current) hide();
    };
    const onDismiss = () => {
      if (current) hide();
    };

    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onDismiss);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onDismiss, true);
    window.addEventListener('scroll', onDismiss, true);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('blur', onDismiss);
    return () => {
      window.clearTimeout(showTimer);
      observer.disconnect();
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerout', onPointerOut);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onDismiss);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onDismiss, true);
      window.removeEventListener('scroll', onDismiss, true);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('blur', onDismiss);
    };
  }, []);

  // Position before paint: above the target, flipped below when there is no room.
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!active || !tip) return;
    const target = active.el.getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    let top = target.top - size.height - GAP;
    let placement = 'top';
    if (top < EDGE) {
      top = target.bottom + GAP;
      placement = 'bottom';
    }
    const centered = target.left + target.width / 2 - size.width / 2;
    const left = Math.max(EDGE, Math.min(centered, window.innerWidth - size.width - EDGE));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.dataset.placement = placement;
  }, [active]);

  if (!active || typeof document === 'undefined') return null;
  return createPortal(
    <div ref={tipRef} role="tooltip" className={styles.tooltip}>
      {active.text}
    </div>,
    document.body
  );
}
