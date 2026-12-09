import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import PublicHeader from "../components/PublicHeader";
import { useAuth } from "../context/AuthContext";
import { api, type Doctor } from "../lib/api";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Input from "../components/ui/Input";

const CITIES = [
  "Delhi",
  "Mumbai",
  "Bangalore",
  "Chennai",
  "Hyderabad",
  "Pune",
  "Kolkata",
  "Ahmedabad",
  "Jaipur",
  "Lucknow",
];

function nextClinicDate(): string {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  while (day.getDay() === 0 || day.getDay() === 6) {
    day.setDate(day.getDate() + 1);
  }
  return day.toISOString().slice(0, 10);
}

export default function FindDoctorsPage() {
  const { token, role } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [city, setCity] = useState(params.get("city") || "Delhi");
  const [query, setQuery] = useState(params.get("q") || "");
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Doctor | null>(null);
  const [date, setDate] = useState(nextClinicDate());
  const [slot, setSlot] = useState("");
  const [booking, setBooking] = useState(false);
  const [note, setNote] = useState("");

  const load = async (cityValue: string, q: string) => {
    setLoading(true);
    setError("");
    setSelected(null);
    setSlot("");
    try {
      const list = await api.doctors(undefined, { city: cityValue });
      const needle = q.trim().toLowerCase();
      const filtered = needle
        ? list.filter(
            (d) =>
              d.name.toLowerCase().includes(needle) ||
              d.specialization.toLowerCase().includes(needle)
          )
        : list;
      setDoctors(filtered);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load doctors");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(params.get("city") || city, params.get("q") || query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams({ city });
    if (query.trim()) next.set("q", query.trim());
    setParams(next);
  };

  const slots = useMemo(
    () => selected?.available_slots?.filter(Boolean) || ["10:00 AM", "12:00 PM", "03:00 PM"],
    [selected]
  );

  const book = async () => {
    if (!selected || !slot) return;
    if (!token || role !== "patient") {
      navigate(
        `/login?next=${encodeURIComponent(
          `/find-doctors?city=${encodeURIComponent(city)}&q=${encodeURIComponent(query)}`
        )}`
      );
      return;
    }
    setBooking(true);
    setError("");
    try {
      const appt = await api.createAppointment(token, {
        doctor_id: selected.id,
        date,
        time: slot,
        reason: selected.specialization,
      });
      setNote(`Booked with ${selected.name} on ${appt.date} at ${appt.time}.`);
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book");
    } finally {
      setBooking(false);
    }
  };

  return (
    <div className="landing">
      <PublicHeader />
      <main className="container landing-find">
        <h1>Find Doctors</h1>
        <p className="muted">Search by city and specialist, then pick a time slot.</p>

        <Card>
          <form style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }} onSubmit={onSearch}>
            <div style={{ minWidth: 180 }}>
              <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>City</label>
              <select value={city} onChange={(e) => setCity(e.target.value)} className="form-control">
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ flex: 1 }}>
              <Input label="Search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Doctor name or specialist" />
            </div>

            <div>
              <Button type="submit">Search</Button>
            </div>
          </form>
        </Card>

        {error && <div className="alert error">{error}</div>}
        {note && (
          <div className="alert info">
            {note}{" "}
            <Link to="/appointments">
              <strong>Open Appointments</strong>
            </Link>
          </div>
        )}

        {loading ? (
          <p className="muted">Loading doctors…</p>
        ) : doctors.length === 0 ? (
          <p className="muted">No doctors matched that search. Try another city or specialist.</p>
        ) : (
          <p className="muted">{doctors.length} doctors available</p>
        )}

        <div className="doctor-grid">
          {doctors.map((doc) => (
            <button
              type="button"
              key={doc.id}
              className={`doctor-card ${selected?.id === doc.id ? "selected" : ""}`}
              onClick={() => {
                setSelected(doc);
                setSlot("");
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong>{doc.name}</strong>
                  <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>{doc.specialization} · {doc.city}</div>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>{doc.experience_years} yrs</div>
              </div>
            </button>
          ))}
        </div>

        {selected && (
          <div className="card">
            <h2>Book {selected.name}</h2>
            <div className="form-group" style={{ maxWidth: 240 }}>
              <label>Date</label>
              <input type="date" value={date} min={nextClinicDate()} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="slot-row">
              {slots.map((s) => (
                <button
                  type="button"
                  key={s}
                  className={`slot-btn ${slot === s ? "selected" : ""}`}
                  onClick={() => setSlot(s)}
                >
                  {s}
                </button>
              ))}
            </div>
            <button className="btn" type="button" disabled={!slot || booking} onClick={book}>
              {booking ? "Booking…" : token && role === "patient" ? "Confirm appointment" : "Login to book"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
