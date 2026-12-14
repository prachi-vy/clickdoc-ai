import { FormEvent, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";

export default function ProfilePage() {
  const { token, role } = useAuth();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [age, setAge] = useState("");
  const [condition, setCondition] = useState("");
  const [slots, setSlots] = useState("10:00 AM, 02:00 PM");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    api.me(token).then((user: unknown) => {
      const profile = user as { name: string; city?: string };
      setName(profile.name);
      setCity(profile.city || "");
    });
  }, [token]);

  const savePatient = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError("");
    try {
      await api.updateProfile(token, {
        name,
        city,
        age: age ? Number(age) : undefined,
        condition,
      });
      setMessage("Profile updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    }
  };

  const saveDoctor = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError("");
    try {
      await api.updateDoctorSlots(
        token,
        slots.split(",").map((s) => s.trim()).filter(Boolean)
      );
      setMessage("Availability updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    }
  };

  return (
    <div className="card">
      <h1>Profile</h1>
      {message && <div className="alert info">{message}</div>}
      {error && <div className="alert error">{error}</div>}

      {role === "patient" ? (
        <form onSubmit={savePatient}>
          <div className="grid-2">
            <div className="form-group">
              <label>Name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="form-group">
              <label>City</label>
              <input value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Age</label>
              <input value={age} onChange={(e) => setAge(e.target.value)} type="number" />
            </div>
            <div className="form-group">
              <label>Condition</label>
              <input value={condition} onChange={(e) => setCondition(e.target.value)} />
            </div>
          </div>
          <button className="btn" type="submit">
            Save profile
          </button>
        </form>
      ) : (
        <form onSubmit={saveDoctor}>
          <div className="form-group">
            <label>Available slots (comma-separated)</label>
            <input value={slots} onChange={(e) => setSlots(e.target.value)} />
          </div>
          <button className="btn" type="submit">
            Update slots
          </button>
        </form>
      )}
    </div>
  );
}
