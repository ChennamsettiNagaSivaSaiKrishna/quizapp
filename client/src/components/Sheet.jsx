// Side panels and confirmations on the native <dialog>: focus stays inside, Esc closes,
// and it sits above everything, so it is never cut off or hidden under the sidebar.
import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

export function Sheet({ title, onClose, children, wide = false, center = false, busy = false, className = '' }) {
  const ref = useRef(null);
  const heading = useId();

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const close = () => {
    if (!busy) onClose();
  };

  return (
    <dialog
      ref={ref}
      className={`sheet glass${wide ? ' wide' : ''}${center ? ' center' : ''}${className ? ` ${className}` : ''}`}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="sheet-head">
        <h2 id={heading}>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={close} disabled={busy}><X /></button>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}

export function SheetActions({ onCancel, children, busy }) {
  return (
    <div className="actions">
      <button type="button" className="btn btn-soft" onClick={onCancel} disabled={busy}>Cancel</button>
      {children}
    </div>
  );
}
