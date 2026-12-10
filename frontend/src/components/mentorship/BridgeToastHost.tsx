import { CalendarCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BRIDGE_TOAST_MS, dismissBridgeToast, subscribeToBridgeToast, type BridgeToast } from "./bridgeToast";

// The floating confirmation of "Levar para 1:1". The live region stays mounted so screen readers announce
// the text when it appears; the toast removes itself after four seconds.
export default function BridgeToastHost() {
  const [toast, setToast] = useState<BridgeToast | null>(null);

  useEffect(() => subscribeToBridgeToast(setToast), []);

  useEffect(() => {
    if (!toast) return undefined;

    const timer = window.setTimeout(() => dismissBridgeToast(toast.id), BRIDGE_TOAST_MS);

    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <div className="bridge-toast-region" role="status" aria-live="polite" aria-atomic="true">
      {toast ? (
        <div className="bridge-toast" key={toast.id}>
          <CalendarCheck size={18} aria-hidden="true" />
          <span className="bridge-toast__text">{toast.message}</span>
          <Link className="bridge-toast__link" to={toast.linkTo} onClick={() => dismissBridgeToast(toast.id)}>
            {toast.linkLabel}
          </Link>
          <button type="button" className="bridge-toast__close" onClick={() => dismissBridgeToast(toast.id)} aria-label="Fechar aviso">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
