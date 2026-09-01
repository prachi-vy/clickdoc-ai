import { Outlet, Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Layout() {
  const { name, role, logout } = useAuth();
  const location = useLocation();
  const base = role === "doctor" ? "/doctor" : "";

  return (
    <>
      <nav className="navbar">
        <div className="logo">ClickDoc</div>
        <div className="nav-links">
          <Link to={base || "/"}>AI Assistant</Link>
          <Link to={`${base}/appointments`}>Appointments</Link>
          <Link to={`${base}/profile`}>Profile</Link>
          <span>{name}</span>
          <button onClick={logout}>Logout</button>
        </div>
      </nav>
      <main className="container">
        <Outlet key={location.pathname} />
      </main>
    </>
  );
}
