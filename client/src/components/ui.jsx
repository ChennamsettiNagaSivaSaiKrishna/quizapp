import { CircleAlert, CircleCheck } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export function Field({ label, icon: Icon, children, invalid }) {
  return (
    <label className="field">
      {label}
      <span className={`input-wrap neu-in${invalid ? ' invalid' : ''}`}>
        {Icon && <Icon aria-hidden="true" />}
        {children}
      </span>
    </label>
  );
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return <p className="alert" role="alert"><CircleAlert aria-hidden="true" />{children}</p>;
}

const ToastContext = createContext(() => {});

/** A short confirmation at the top of the screen. */
export function ToastProvider({ children }) {
  const [message, setMessage] = useState('');
  const timer = useRef(null);
  const show = useCallback((text) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(''), 4500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-slot" role="status" aria-live="polite">
        {message && <p className="toast glass"><CircleCheck aria-hidden="true" />{message}</p>}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

export function useDebounced(value, ms = 300) {
  const [late, setLate] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setLate(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return late;
}

export const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
