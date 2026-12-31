// One tooltip outside the scrollable toolbars, shared by pointer and keyboard navigation.
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

export function Tooltips(): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = ref.current!;
    let target: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let last = -1000;
    function hide() {
      clearTimeout(timer);
      if (!tip.hidden) last = performance.now();
      tip.hidden = true;
      target?.removeAttribute('aria-describedby');
      target = null;
    }
    function show(el: HTMLElement) {
      if (!el.isConnected || !el.dataset.tip) return;
      const text = el.dataset.tip;
      const visible = el.innerText.trim().toLowerCase();
      const repeats =
        visible === text.toLowerCase() ||
        (el.closest('.t-pseg') && visible.endsWith(text.toLowerCase()));
      if (repeats && !el.dataset.key) return;
      tip.replaceChildren(repeats ? '' : text);
      if (el.dataset.key) {
        const key = document.createElement('kbd');
        key.textContent = el.dataset.key;
        tip.append(key);
      }
      el.setAttribute('aria-describedby', tip.id);
      tip.hidden = false;
      const r = el.getBoundingClientRect();
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      let x = r.left + (r.width - w) / 2;
      let y = r.bottom + 8;
      if (el.closest('.t-tools') && r.bottom + h < innerHeight) {
        x = r.right + 12 + w < innerWidth ? r.right + 12 : r.left - w - 12;
        y = r.top + (r.height - h) / 2;
      } else if (y + h > innerHeight - 8) y = r.top - h - 8;
      tip.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
      tip.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
    }
    function enter(event: Event) {
      const el =
        event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null;
      if (!el || el === target) return;
      const focus = event.type === 'focusin';
      if (focus && !el.matches(':focus-visible')) return;
      if (event instanceof PointerEvent && (event.pointerType === 'touch' || event.buttons)) return;
      hide();
      target = el;
      timer = setTimeout(() => show(el), focus || performance.now() - last < 350 ? 100 : 550);
    }
    function leave(event: Event) {
      const next = (event as MouseEvent).relatedTarget;
      if (target && !(next instanceof Node && target.contains(next))) hide();
    }
    const events = {
      pointerover: enter,
      focusin: enter,
      pointerout: leave,
      focusout: leave,
      pointerdown: hide,
      keydown: hide,
      scroll: hide,
    };
    for (const [name, fn] of Object.entries(events)) document.addEventListener(name, fn, true);
    window.addEventListener('blur', hide);
    window.addEventListener('resize', hide);
    return () => {
      hide();
      for (const [name, fn] of Object.entries(events)) document.removeEventListener(name, fn, true);
      window.removeEventListener('blur', hide);
      window.removeEventListener('resize', hide);
    };
  }, []);
  return <div hidden role="tooltip" id="tool-tip" class="t-tool-tip" ref={ref} />;
}
