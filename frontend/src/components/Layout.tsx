import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Layout() {
  const { name, role, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const base = role === "doctor" ? "/doctor" : "";
  const home = role === "doctor" ? "/doctor" : "/assistant";

  return (
    <>
      <nav className="navbar">
        <Link to="/" className="logo">
          clikdoc
        </Link>
        <div className="nav-links">
          <Link to={home}>{role === "doctor" ? "Doctor console" : "AI Assistant"}</Link>
          <Link to={`${base}/appointments`}>Appointments</Link>
          <Link to={`${base}/profile`}>Profile</Link>
          <span>{name}</span>
          <button
            onClick={() => {
              logout();
              navigate("/");
            }}
          >
            Logout
          </button>
        </div>
      </nav>
      <main className="container">
        <Outlet key={location.pathname} />
      </main>
    </>
  );
}
