import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Avatar from "./ui/Avatar";
import { useState } from "react";

export default function Layout() {
  const { name, role, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const base = role === "doctor" ? "/doctor" : "";

  if (role === "doctor") {
    const home = "/doctor";
    return (
      <>
        <header className="topnav">
          <div className="container topnav-inner">
            <Link to="/" className="brand" aria-label="ClickDoc Home">ClickDoc</Link>
            <nav className="topnav-links" aria-label="Main navigation">
              <Link to={home} className={location.pathname === "/doctor" ? "active" : ""}>Doctor Dashboard</Link>
              <Link to={`${base}/appointments`} className={location.pathname.endsWith("/appointments") ? "active" : ""}>Appointments</Link>
              <Link to={`${base}/profile`} className={location.pathname.endsWith("/profile") ? "active" : ""}>Profile</Link>
            </nav>
            <div className="topnav-actions">
              <span className="muted topnav-name">{name}</span>
              <Link to={`${base}/profile`} aria-label="Profile"><Avatar name={name ?? "U"} size={36} /></Link>
              <button className="mobile-toggle" aria-expanded={open} aria-controls="mobile-menu-auth" onClick={() => setOpen((v) => !v)} aria-label="Toggle menu">☰</button>
              <button className="btn secondary logout-button" onClick={() => { logout(); navigate("/"); }}>Logout</button>
            </div>
          </div>
          <div id="mobile-menu-auth" className={`mobile-menu ${open ? "open" : ""}`}>
            <div className="mobile-menu-inner">
              <Link to={home} onClick={() => setOpen(false)}>Doctor Dashboard</Link>
              <Link to={`${base}/appointments`} onClick={() => setOpen(false)}>Appointments</Link>
              <Link to={`${base}/profile`} onClick={() => setOpen(false)}>Profile</Link>
              <button className="btn" onClick={() => { logout(); navigate("/"); }}>Logout</button>
            </div>
          </div>
        </header>
        <main className="container"><Outlet key={location.pathname} /></main>
      </>
    );
  }

  return (
    <>
      <header className="topnav">
        <div className="container topnav-inner">
          <Link to="/" className="brand" aria-label="ClickDoc Home">ClickDoc</Link>
          <nav className="topnav-links" aria-label="Main navigation">
            <Link to="/find-doctors" className={location.pathname.startsWith("/find-doctors") ? "active" : ""}>Find Doctors</Link>
            <Link to="/video-consult" className={location.pathname.startsWith("/video-consult") ? "active" : ""}>Video Consult</Link>
            <Link to="/assistant" className={location.pathname.startsWith("/assistant") ? "active" : ""}>AI Assistant</Link>
            <Link to="/order-medicine" className={location.pathname.startsWith("/order-medicine") ? "active" : ""}>Medicines</Link>
          </nav>
          <div className="topnav-actions">
            <span className="muted topnav-name">{name}</span>
            <Link to="/profile" aria-label="Profile"><Avatar name={name ?? "U"} size={36} /></Link>
            <button className="mobile-toggle" aria-expanded={open} aria-controls="mobile-menu-auth" onClick={() => setOpen((v) => !v)} aria-label="Toggle menu">☰</button>
            <button className="btn secondary logout-button" onClick={() => { logout(); navigate("/"); }}>Logout</button>
          </div>
        </div>
        <div id="mobile-menu-auth" className={`mobile-menu ${open ? "open" : ""}`}>
          <div className="mobile-menu-inner">
            <Link to="/find-doctors" onClick={() => setOpen(false)}>Find Doctors</Link>
            <Link to="/video-consult" onClick={() => setOpen(false)}>Video Consult</Link>
            <Link to="/assistant" onClick={() => setOpen(false)}>AI Assistant</Link>
            <Link to="/order-medicine" onClick={() => setOpen(false)}>Medicines</Link>
            <Link to="/profile" onClick={() => setOpen(false)}>Profile</Link>
            <button className="btn" onClick={() => { logout(); navigate("/"); }}>Logout</button>
          </div>
        </div>
      </header>
      <main className={location.pathname === "/assistant" ? "assistant-page-main" : "container"}>
        <Outlet key={location.pathname} />
      </main>
    </>
  );
}
