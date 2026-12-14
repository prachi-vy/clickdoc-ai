import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PublicHeader from "../components/PublicHeader";
import { useAuth } from "../context/AuthContext";
import { api, type Doctor } from "../lib/api";
import "./video-consult.css";

const CITIES = ["Delhi", "Mumbai", "Bangalore", "Chennai", "Hyderabad", "Pune", "Kolkata", "Ahmedabad", "Jaipur", "Lucknow"];

function nextClinicDate(): string {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  while (day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

export default function VideoConsultPage() {
  const { token, role } = useAuth();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [city, setCity] = useState("Delhi");
  const [specialty, setSpecialty] = useState("All specialties");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selected, setSelected] = useState<Doctor | null>(null);
  const [date, setDate] = useState(nextClinicDate());
  const [slot, setSlot] = useState("");
  const [booking, setBooking] = useState(false);

  const loadDoctors = async () => {
    setLoading(true);
    setError("");
    try {
      const list = await api.doctors(undefined, {
        city,
        specialization: specialty === "All specialties" ? undefined : specialty,
      });
      setDoctors(list);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load available doctors.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadDoctors(); }, []);

  const specialties = useMemo(() => {
    const values = Array.from(new Set(doctors.map((doctor) => doctor.specialization).filter(Boolean))).sort();
    return ["All specialties", ...values];
  }, [doctors]);

  const slots = useMemo(() => {
    if (!selected) return [];
    return selected.available_slots?.filter(Boolean).length
      ? selected.available_slots.filter(Boolean)
      : ["09:00", "10:30", "12:00", "15:00", "17:30"];
  }, [selected]);

  const search = (event: FormEvent) => {
    event.preventDefault();
    void loadDoctors();
  };

  const bookConsultation = async () => {
    if (!selected || !slot) return;
    if (!token || role !== "patient") {
      navigate(`/login?next=${encodeURIComponent("/video-consult")}`);
      return;
    }
    setBooking(true);
    setError("");
    setSuccess("");
    try {
      const appointment = await api.createAppointment(token, {
        doctor_id: selected.id,
        date,
        time: slot,
        reason: `Video Consultation · ${selected.specialization}`,
        consultation_type: "Video",
      });
      setSuccess(`Video consultation booked with ${selected.name} on ${appointment.date} at ${appointment.time}.`);
      setSelected(null);
      setSlot("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not book the video consultation.");
    } finally {
      setBooking(false);
    }
  };

  return (
    <div className="landing video-consult-page">
      <PublicHeader />
      <main className="video-consult-main">
        <section className="video-consult-hero">
          <div>
            <span>ONLINE CARE</span>
            <h1>Connect with a doctor from anywhere</h1>
            <p>Choose a specialist, select an available time, and book a secure video consultation.</p>
          </div>
          <div className="video-consult-hero-card" aria-label="Video consultation benefits">
            <div className="video-consult-avatar"><span>Dr</span></div>
            <div><strong>Private consultation</strong><p>Doctor-reviewed care, wherever you are</p></div>
          </div>
        </section>

        <section className="video-consult-content">
          {success && <div className="video-consult-alert success" role="status"><span>{success}</span><Link to="/appointments">View appointments</Link></div>}
          {error && <div className="video-consult-alert error" role="alert">{error}</div>}

          <form className="video-consult-search" onSubmit={search}>
            <label>City<select value={city} onChange={(event) => setCity(event.target.value)}>{CITIES.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>Specialist<select value={specialty} onChange={(event) => setSpecialty(event.target.value)}>{specialties.map((item) => <option key={item}>{item}</option>)}</select></label>
            <button type="submit" disabled={loading}>{loading ? "Searching…" : "Find doctors"}</button>
          </form>

          <div className="video-consult-results">
            <div className="video-consult-results-heading"><div><span>AVAILABLE DOCTORS</span><h2>Choose a video consultation</h2></div>{!loading && <p>{doctors.length} {doctors.length === 1 ? "doctor" : "doctors"} available</p>}</div>
            {loading ? (
              <div className="video-consult-loading" aria-label="Loading doctors"><span /><span /><span /></div>
            ) : doctors.length === 0 ? (
              <div className="video-consult-empty"><strong>No doctors found</strong><p>Try another city or specialist.</p></div>
            ) : (
              <div className="video-consult-doctor-grid">
                {doctors.map((doctor) => {
                  const isSelected = selected?.id === doctor.id;
                  return (
                    <article className={`video-consult-doctor ${isSelected ? "selected" : ""}`} key={doctor.id}>
                      <div className="video-consult-doctor-header">
                        <div className="video-consult-doctor-avatar" aria-hidden="true">{doctor.name.split(" ").slice(-1)[0]?.charAt(0) || "D"}</div>
                        <div><h3>{doctor.name}</h3><p>{doctor.specialization}</p></div>
                        <span className="video-consult-rating">★ {doctor.rating}</span>
                      </div>
                      <div className="video-consult-doctor-meta"><span>{doctor.experience_years} yrs experience</span><span>{doctor.city}</span></div>
                      <button type="button" onClick={() => { setSelected(doctor); setSlot(""); setSuccess(""); }}>{isSelected ? "Selected" : "Select doctor"}</button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {selected && (
            <aside className="video-consult-booking" aria-label="Video consultation booking">
              <div className="video-consult-booking-heading"><div><span>APPOINTMENT DETAILS</span><h2>Book with {selected.name}</h2></div><button type="button" aria-label="Close booking" onClick={() => setSelected(null)}>×</button></div>
              <div className="video-consult-booking-fields">
                <label>Consultation date<input type="date" value={date} min={nextClinicDate()} onChange={(event) => setDate(event.target.value)} /></label>
                <fieldset><legend>Available time</legend><div className="video-consult-slots">{slots.map((item) => <button type="button" key={item} className={slot === item ? "selected" : ""} aria-pressed={slot === item} onClick={() => setSlot(item)}>{item}</button>)}</div></fieldset>
              </div>
              <button className="video-consult-book-button" type="button" disabled={!slot || booking} onClick={() => void bookConsultation()}>{booking ? "Booking…" : "Confirm video consultation"}</button>
            </aside>
          )}
        </section>
      </main>
    </div>
  );
}
