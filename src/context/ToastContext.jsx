import React, { createContext, useContext, useRef, useState } from 'react';
import { ToastNotification } from '../components/ui';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);

  const showToast = (title, subtitle = '', type = 'success') => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ title, subtitle, type });
    timerRef.current = setTimeout(() => setToast(null), 3200);
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div className="smh-toast-viewport" aria-live="polite">
          <ToastNotification
            type={toast.type}
            title={toast.title}
            message={toast.subtitle}
            onClose={() => {
              if (timerRef.current) clearTimeout(timerRef.current);
              setToast(null);
            }}
          />
        </div>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
