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
  const home = role === "doctor" ? "/doctor" : "/ai-assistant";

  return (
    <>
      <header className={`topnav${location.pathname === "/ai-assistant" ? " ai-assistant-topnav" : ""}`}>
        <div className="container" style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <Link to="/" className="brand">ClickDoc</Link>
          <nav style={{ display: "flex", gap: 18, alignItems: "center", flex: 1 }}>
            <Link to={home}>{role === "doctor" ? "Doctor" : "AI Assistant"}</Link>
            <Link to={`${base}/appointments`}>Appointments</Link>
            {role === "patient" && <Link to="/health">My Health</Link>}
            {role === "patient" && <Link to="/reminders">Medicine Reminders</Link>}
            <Link to={`${base}/profile`}>Profile</Link>
          </nav>

          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <span className="muted">{name}</span>
            <Link to={`${base}/profile`} style={{ display: "inline-flex", alignItems: "center" }}>
              <Avatar name={name ?? "U"} />
            </Link>
            <button
              className="btn secondary mobile-toggle"
              aria-expanded={open}
              aria-controls="mobile-menu-auth"
              onClick={() => setOpen((v) => !v)}
            >
              ☰
            </button>
            <button
              className="btn secondary"
              onClick={() => {
                logout();
                navigate("/");
              }}
            >
              Logout
            </button>
          </div>
        </div>

        <div id="mobile-menu-auth" className={`mobile-menu ${open ? "open" : ""}`}>
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            <Link to={home} onClick={() => setOpen(false)}>{role === "doctor" ? "Doctor" : "AI Assistant"}</Link>
            <Link to={`${base}/appointments`} onClick={() => setOpen(false)}>Appointments</Link>
            {role === "patient" && <Link to="/health" onClick={() => setOpen(false)}>My Health</Link>}
            {role === "patient" && <Link to="/reminders" onClick={() => setOpen(false)}>Medicine Reminders</Link>}
            <Link to={`${base}/profile`} onClick={() => setOpen(false)}>Profile</Link>
            <button className="btn" onClick={() => { logout(); navigate("/"); }}>{"Logout"}</button>
          </div>
        </div>
      </header>

      <main className="container">
        <Outlet key={location.pathname} />
      </main>
    </>
  );
}
