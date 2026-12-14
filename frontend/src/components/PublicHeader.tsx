import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Avatar from "./ui/Avatar";
import { useEffect, useState } from "react";

export default function PublicHeader() {
  const { token, role, name } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const assistantTo = token && role === "patient" ? "/ai-assistant" : "/login?next=/ai-assistant";
  const doctorsTo = token && role === "doctor" ? "/doctor" : "/for-doctors";

  useEffect(() => {
    const refreshCart = () => {
      try {
        const cart = JSON.parse(localStorage.getItem("clickdoc_medicine_cart") || "{}") as Record<string, number>;
        setCartCount(Object.values(cart).reduce((sum, quantity) => sum + quantity, 0));
      } catch {
        setCartCount(0);
      }
    };
    refreshCart();
    window.addEventListener("storage", refreshCart);
    window.addEventListener("clickdoc-cart-updated", refreshCart);
    return () => {
      window.removeEventListener("storage", refreshCart);
      window.removeEventListener("clickdoc-cart-updated", refreshCart);
    };
  }, []);

  return (
    <header className="topnav" role="banner">
      <div className="container" style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <Link to="/" className="brand" aria-label="ClickDoc Home" style={{ fontWeight: 800, color: "var(--brand-500)" }}>
          ClickDoc
        </Link>

        <nav style={{ display: "flex", gap: 18, alignItems: "center", flex: 1 }} aria-label="Main navigation">
          <Link to="/find-doctors" className={pathname.startsWith("/find-doctors") ? "active" : ""}>Find Doctors</Link>
          <Link to="/video-consult" className={pathname.startsWith("/video-consult") ? "active" : ""}>Video Consult</Link>
          <Link to="/order-medicine" className={pathname.startsWith("/order-medicine") ? "active" : ""}>Order Medicines</Link>
          <Link to={assistantTo} className={pathname.startsWith("/ai-assistant") ? "active" : ""}>AI Assistant</Link>
          <button type="button" className="public-cart-link" onClick={() => window.dispatchEvent(new CustomEvent("clickdoc-open-cart"))}>
            Cart {cartCount > 0 && <span>{cartCount}</span>}
          </button>
        </nav>

        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Link to={doctorsTo} style={{ color: "var(--color-muted)", fontWeight: 700 }}>For Providers</Link>
          {token ? (
            <Link to={role === "doctor" ? "/doctor/profile" : "/profile"} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Avatar name={name ?? "U"} />
            </Link>
          ) : (
            <Link to="/login" className="btn secondary">Login</Link>
          )}

          <button
            className="mobile-toggle"
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            ☰
          </button>
        </div>
      </div>

      <div id="mobile-menu" className={`mobile-menu ${open ? "open" : ""}`}>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <Link to="/find-doctors" onClick={() => setOpen(false)}>Find Doctors</Link>
          <Link to="/video-consult" onClick={() => setOpen(false)}>Video Consult</Link>
          <Link to={assistantTo} onClick={() => setOpen(false)}>AI Assistant</Link>
          <Link to="/order-medicine" onClick={() => setOpen(false)}>Medicines</Link>
          <Link to={doctorsTo} onClick={() => setOpen(false)}>For Providers</Link>
          {token ? (
            <Link to={role === "doctor" ? "/doctor/profile" : "/profile"} onClick={() => setOpen(false)}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <Avatar name={name ?? "U"} /> <span>{name}</span>
              </div>
            </Link>
          ) : (
            <Link to="/login" onClick={() => setOpen(false)}>Login</Link>
          )}
        </div>
      </div>
    </header>
  );
}
