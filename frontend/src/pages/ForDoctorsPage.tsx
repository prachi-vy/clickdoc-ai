import { Link } from "react-router-dom";
import PublicHeader from "../components/PublicHeader";

export default function ForDoctorsPage() {
  return (
    <div className="landing">
      <PublicHeader />
      <main className="container">
        <div className="card" style={{ marginTop: "2rem", maxWidth: 560 }}>
          <h1>For Doctors</h1>
          <p className="muted">
            Join clikdoc to manage appointments, view patient briefings, and use clinic AI tools.
          </p>
          <Link className="btn" to="/login?role=doctor&next=/doctor">
            Doctor login
          </Link>
          <p className="muted" style={{ marginTop: "1rem" }}>
            Demo: doctor@clickdoc.demo / demo1234
          </p>
        </div>
      </main>
    </div>
  );
}
