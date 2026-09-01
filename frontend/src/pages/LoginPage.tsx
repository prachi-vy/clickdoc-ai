import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asDoctor = params.get("role") === "doctor";
  const [email, setEmail] = useState(
    asDoctor ? "doctor@clickdoc.demo" : "patient@clickdoc.demo"
  );
  const [password, setPassword] = useState("demo1234");
  const [error, setError] = useState("");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const data = await login(email, password);
      const next = params.get("next");
      if (next && next.startsWith("/")) {
        navigate(next);
        return;
      }
      navigate(data.role === "doctor" ? "/doctor" : "/assistant");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>clikdoc</h1>
        <p className="muted">
          {asDoctor ? "Doctor sign in" : "AI-powered healthcare for patients and doctors"}
        </p>
        {error && <div className="alert error">{error}</div>}
        <form onSubmit={onSubmit}>
          <div className="form-group">
            <label>Email</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
          </div>
          <div className="form-group">
            <label>Password</label>
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              required
            />
          </div>
          <button className="btn" type="submit" style={{ width: "100%" }}>
            Sign in
          </button>
        </form>
        <p className="muted" style={{ marginTop: "1rem" }}>
          Demo: patient@clickdoc.demo or doctor@clickdoc.demo — password demo1234
        </p>
        <p style={{ marginTop: "0.5rem" }}>
          <Link to="/register">Create an account</Link>
          {" · "}
          <Link to="/">Back to home</Link>
        </p>
      </div>
    </div>
  );
}
