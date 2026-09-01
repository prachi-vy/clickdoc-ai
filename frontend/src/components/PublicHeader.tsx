import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function PublicHeader() {
  const { token, role } = useAuth();
  const { pathname } = useLocation();
  const assistantTo = token && role === "patient" ? "/assistant" : "/login?next=/assistant";
  const doctorsTo = token && role === "doctor" ? "/doctor" : "/for-doctors";

  return (
    <header className="landing-header">
      <div className="landing-header-inner">
        <Link to="/" className="landing-logo">
          clikdoc
        </Link>
        <nav className="landing-nav">
          <Link className={pathname.startsWith("/find-doctors") ? "active" : ""} to="/find-doctors">
            Find Doctors
          </Link>
          <Link className={pathname.startsWith("/video-consult") ? "active" : ""} to="/video-consult">
            Video Consult
          </Link>
          <Link className={pathname.startsWith("/assistant") ? "active" : ""} to={assistantTo}>
            AI Assistant
          </Link>
        </nav>
        <Link to={doctorsTo} className="landing-doctors-link">
          For Doctors
        </Link>
      </div>
    </header>
  );
}
