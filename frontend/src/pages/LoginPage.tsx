import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Button from "../components/ui/Button";
import Input from "../components/ui/Input";
import Card from "../components/ui/Card";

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
      <div className="auth-split">
        <aside className="brand-panel">
          <h1>ClickDoc AI</h1>
          <p className="muted">
            Modern AI-powered healthcare: triage, specialist matching, and seamless booking.
          </p>
          <div style={{ marginTop: 12 }}>
            <p style={{ margin: 0, fontWeight: 700 }}>Secure · Fast · Clinical</p>
          </div>
        </aside>

        <Card className="auth-card">
          <h2 style={{ marginTop: 0 }}>{asDoctor ? "Doctor sign in" : "Welcome back"}</h2>
          <p className="muted">Sign in to continue to ClickDoc AI</p>
          {error && <div className="alert error">{error}</div>}
          <form onSubmit={onSubmit} style={{ marginTop: 12 }}>
            <Input label="Email" value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
            <Input label="Password" value={password} onChange={(e) => setPassword(e.target.value)} type="password" required />
            <div style={{ marginTop: 12 }}>
              <Button type="submit" style={{ width: "100%" }}>Sign in</Button>
            </div>
          </form>

          <p className="auth-footer">
            Demo: patient@clickdoc.demo or doctor@clickdoc.demo — password demo1234
          </p>

          <p style={{ marginTop: 8 }}>
            <Link to="/register">Create an account</Link>
            {" · "}
            <Link to="/">Back to home</Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
