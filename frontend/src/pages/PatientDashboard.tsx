import { FormEvent, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, type Doctor } from "../lib/api";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

function nextClinicDate(): string {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  while (day.getDay() === 0 || day.getDay() === 6) {
    day.setDate(day.getDate() + 1);
  }
  const y = day.getFullYear();
  const m = String(day.getMonth() + 1).padStart(2, "0");
  const d = String(day.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function PatientDashboard() {
  const { token } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [city, setCity] = useState("Delhi");
  const [sessionId, setSessionId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialization, setSpecialization] = useState("");
  const [reason, setReason] = useState("Consultation");
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [selectedDate, setSelectedDate] = useState(nextClinicDate());
  const [selectedSlot, setSelectedSlot] = useState("");
  const [booking, setBooking] = useState(false);
  const [bookedNote, setBookedNote] = useState("");

  const slots = useMemo(
    () => selectedDoctor?.available_slots?.filter(Boolean) || [],
    [selectedDoctor]
  );

  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !input.trim()) return;

    const userText = input.trim();
    setInput("");
    setMessages((m) => [...m, { role: "user", text: userText }]);
    setLoading(true);
    setError("");
    setBookedNote("");
    setSelectedDoctor(null);
    setSelectedSlot("");
    setDoctors([]);

    try {
      for await (const event of api.streamPatientAgent(token, userText, sessionId, city)) {
        if (event.type === "thinking") continue;
        if (event.type === "done") {
          setSessionId(event.result.session_id);
          const summary = event.result.final_summary || {};
          const listed = Array.isArray(summary.available_doctors)
            ? (summary.available_doctors as Doctor[])
            : [];
          setUrgent(Boolean(summary.urgent));
          setSpecialization(
            typeof summary.recommended_specialization === "string"
              ? summary.recommended_specialization
              : ""
          );
          const symptoms = Array.isArray(summary.identified_symptoms)
            ? summary.identified_symptoms.join(", ")
            : userText;
          setReason(symptoms || "Consultation");
          setDoctors(listed);
          setMessages((m) => [
            ...m,
            {
              role: "assistant",
              text: event.result.assistant_message || "I have noted that. How else can I help?",
            },
          ]);
        }
        if (event.type === "error") {
          setError(event.message);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const bookVisit = async () => {
    if (!token || !selectedDoctor || !selectedSlot) return;
    setBooking(true);
    setError("");
    try {
      const appt = await api.createAppointment(token, {
        doctor_id: selectedDoctor.id,
        date: selectedDate,
        time: selectedSlot,
        reason,
      });
      setBookedNote(
        `Booked with ${selectedDoctor.name} on ${appt.date} at ${appt.time}. It is now in Appointments → Active.`
      );
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          text: `Your appointment with ${selectedDoctor.name} is confirmed for ${appt.date} at ${appt.time}. You can find it under Appointments in the Active section.`,
        },
      ]);
      setDoctors([]);
      setSelectedDoctor(null);
      setSelectedSlot("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book that slot.");
    } finally {
      setBooking(false);
    }
  };

  return (
    <>
      <div className="card">
        <h1>AI Health Assistant</h1>
        <p className="muted">
          Tell me how you feel. I will suggest a specialist and list doctors in your city. You
          pick the doctor and a time slot.
        </p>
        <div className="form-group" style={{ maxWidth: 240 }}>
          <label>Your city</label>
          <select value={city} onChange={(e) => setCity(e.target.value)}>
            {[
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
            ].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="card">
        <div className="chat-box">
          {messages.length === 0 && (
            <p className="muted">Try: &quot;I have had fever and sore throat for 2 days&quot;</p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`message ${m.role}`}>
              {m.text}
            </div>
          ))}
          {loading && <p className="muted">Typing…</p>}
        </div>

        {error && <div className="alert error">{error}</div>}
        {urgent && <div className="alert error">Please seek emergency care now, or call 108.</div>}
        {bookedNote && (
          <div className="alert info">
            {bookedNote}{" "}
            <Link to="/appointments">
              <strong>Open Appointments</strong>
            </Link>
          </div>
        )}

        <form onSubmit={sendMessage}>
          <div className="form-group">
            <textarea
              rows={3}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Describe your symptoms..."
              disabled={loading}
            />
          </div>
          <button className="btn" type="submit" disabled={loading}>
            {loading ? "Sending…" : "Send"}
          </button>
        </form>
      </div>

      {!urgent && doctors.length > 0 && (
        <div className="card">
          <h2>{specialization ? `${specialization}s in ${city}` : `Doctors in ${city}`}</h2>
          <p className="muted">Select a doctor, then pick a date and time slot.</p>
          <div className="doctor-grid">
            {doctors.map((doc) => (
              <button
                type="button"
                key={doc.id}
                className={`doctor-card ${selectedDoctor?.id === doc.id ? "selected" : ""}`}
                onClick={() => {
                  setSelectedDoctor(doc);
                  setSelectedSlot("");
                }}
              >
                <strong>{doc.name}</strong>
                <span>
                  {doc.specialization} · {doc.city}
                </span>
                <span>
                  {doc.experience_years} years · {doc.rating}★
                </span>
              </button>
            ))}
          </div>

          {selectedDoctor && (
            <div className="slot-picker">
              <div className="form-group" style={{ maxWidth: 240 }}>
                <label>Date</label>
                <input
                  type="date"
                  value={selectedDate}
                  min={nextClinicDate()}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
              </div>
              <p className="muted">Available time slots for {selectedDoctor.name}</p>
              <div className="slot-row">
                {(slots.length ? slots : ["10:00 AM", "12:00 PM", "03:00 PM"]).map((slot) => (
                  <button
                    type="button"
                    key={slot}
                    className={`slot-btn ${selectedSlot === slot ? "selected" : ""}`}
                    onClick={() => setSelectedSlot(slot)}
                  >
                    {slot}
                  </button>
                ))}
              </div>
              <button
                className="btn"
                type="button"
                disabled={!selectedSlot || booking}
                onClick={bookVisit}
              >
                {booking ? "Booking…" : "Confirm appointment"}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
