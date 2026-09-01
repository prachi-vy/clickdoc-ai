import { Link } from "react-router-dom";
import PublicHeader from "../components/PublicHeader";

export default function VideoConsultPage() {
  return (
    <div className="landing">
      <PublicHeader />
      <main className="container">
        <div className="card" style={{ marginTop: "2rem" }}>
          <h1>Video Consult</h1>
          <p className="muted">
            Talk to a doctor from home. Describe your symptoms in the AI Assistant, pick a
            specialist in your city, and book a slot.
          </p>
          <Link className="btn" to="/login?next=/assistant">
            Start with AI Assistant
          </Link>
        </div>
      </main>
    </div>
  );
}
