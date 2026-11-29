// A row menu drawn on <body> with fixed position, flipping upward near the bottom edge.
import { Ellipsis } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** `children` replaces the three dots with a labelled button. */
export function RowMenu({ label, items, children, className = 'icon-btn row-btn', disabled = false }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: -999, left: -999 });
  const button = useRef(null);
  const menu = useRef(null);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const from = button.current.getBoundingClientRect();
    const size = menu.current.getBoundingClientRect();
    const below = from.bottom + 6;
    const top = below + size.height > window.innerHeight - 8 ? Math.max(8, from.top - size.height - 6) : below;
    const left = Math.min(window.innerWidth - size.width - 8, Math.max(8, from.right - size.width));
    setPlace({ top, left });
    menu.current.querySelector('button')?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (!menu.current?.contains(e.target) && !button.current?.contains(e.target)) close(false);
    };
    const keys = (e) => {
      if (e.key === 'Escape') return close();
      if (e.key === 'Tab') return close(false);
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return undefined;
      e.preventDefault();
      const all = [...menu.current.querySelectorAll('button')];
      const next = (all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
      return all[next]?.focus();
    };
    const moved = () => close(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', keys);
    window.addEventListener('resize', moved);
    window.addEventListener('scroll', moved, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', keys);
      window.removeEventListener('resize', moved);
      window.removeEventListener('scroll', moved, true);
    };
  }, [open, close]);

  return (
    <>
      <button ref={button} type="button" className={className} aria-label={label} aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((v) => !v)}>
        {children ?? <Ellipsis />}
      </button>
      {open && createPortal(
        <div ref={menu} className="menu glass" role="menu" style={place}>
          {items.filter(Boolean).map(({ text, icon: Icon, onSelect, danger }) => (
            <button key={text} type="button" role="menuitem" className={danger ? 'danger' : ''} onClick={() => {
              close();
              onSelect();
            }}>
              <Icon aria-hidden="true" />{text}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
