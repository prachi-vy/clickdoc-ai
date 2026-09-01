import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<"patient" | "doctor">("patient");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("Delhi");
  const [specialization, setSpecialization] = useState("General Physician");
  const [error, setError] = useState("");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const data = await register({
        email,
        password,
        role,
        name,
        city,
        ...(role === "doctor" ? { specialization } : {}),
      });
      navigate(data.role === "doctor" ? "/doctor" : "/assistant");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Create account</h1>
        {error && <div className="alert error">{error}</div>}
        <form onSubmit={onSubmit}>
          <div className="form-group">
            <label>I am a</label>
            <select value={role} onChange={(e) => setRole(e.target.value as "patient" | "doctor")}>
              <option value="patient">Patient</option>
              <option value="doctor">Doctor</option>
            </select>
          </div>
          <div className="form-group">
            <label>Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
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
              minLength={6}
              required
            />
          </div>
          <div className="form-group">
            <label>City</label>
            <input value={city} onChange={(e) => setCity(e.target.value)} />
          </div>
          {role === "doctor" && (
            <div className="form-group">
              <label>Specialization</label>
              <input value={specialization} onChange={(e) => setSpecialization(e.target.value)} />
            </div>
          )}
          <button className="btn" type="submit" style={{ width: "100%" }}>
            Register
          </button>
        </form>
        <p style={{ marginTop: "1rem" }}>
          <Link to="/login">Already have an account?</Link>
        </p>
      </div>
    </div>
  );
}
