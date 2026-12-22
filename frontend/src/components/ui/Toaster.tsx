import { Toaster as Sonner } from "sonner";

// The global notification host, themed in CSS (.devlife-toast) to match the rest
// of DevLife: quiet dark surfaces, a thin border, no colour except a small mark.
export default function Toaster() {
  return (
    <Sonner
      theme="dark"
      position="bottom-right"
      closeButton
      visibleToasts={3}
      offset={{ right: 12, bottom: 12 }}
      mobileOffset={{ left: 12, right: 12, bottom: 12 }}
      style={{ zIndex: 1300 }}
      toastOptions={{ classNames: { toast: "devlife-toast" } }}
    />
  );
}
