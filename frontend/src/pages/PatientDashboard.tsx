import { FormEvent, useMemo, useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, type Doctor } from "../lib/api";
import Card from "../components/ui/Card";
import StatCard from "../components/ui/StatCard";
import Button from "../components/ui/Button";
import ChatMessage from "../components/chat/ChatMessage";
import TypingIndicator from "../components/chat/TypingIndicator";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  time?: string;
}

function now() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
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
  const { name } = useAuth();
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

  const chatRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (endRef.current) {
      try { endRef.current.scrollIntoView({ behavior: "smooth", block: "end" }); } catch (e) {}
    }
  }, [messages, loading]);

  const sendMessage = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!token || !input.trim()) return;

    const userText = input.trim();
    setInput("");
    setMessages((m) => [...m, { role: "user", text: userText, time: now() }]);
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
          setDoctors(listed);
          continue;
        }

        if (event.type === "chunk") {
          setMessages((m) => {
            const last = m[m.length - 1];
            if (last && last.role === "assistant") {
              const copy = [...m];
              copy[copy.length - 1] = { role: "assistant", text: last.text + event.data, time: last.time ?? now() };
              return copy;
            }
            return [...m, { role: "assistant", text: event.data, time: now() }];
          });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const bookVisit = async () => {
    if (!token || !selectedDoctor || !selectedSlot) return;
    setBooking(true);
    setError("");
    setBookedNote("");
    try {
      const appointment = await api.createAppointment(token, {
        doctor_id: selectedDoctor.id,
        date: selectedDate,
        time: selectedSlot,
        reason: specialization || reason,
      });
      setBookedNote(
        `Appointment booked with ${selectedDoctor.name} on ${appointment.date} at ${appointment.time}.`
      );
      setSelectedDoctor(null);
      setSelectedSlot("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book appointment");
    } finally {
      setBooking(false);
    }
  };

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  }

  return (
    <>
      <div style={{ marginBottom: 18 }}>
        <h1 style={{ margin: 0 }}>Good morning{ name ? `, ${name.split(" ")[0]}` : "" }</h1>
        <p className="muted">Here's your healthcare overview.</p>
      </div>

      <div className="panel-grid" style={{ marginBottom: 18 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 12 }}>
          <StatCard title="AI Assistant" value={<span style={{ fontSize: 14 }}>Talk to ClickDoc AI</span>} icon={<span>🤖</span>} />
          <StatCard title="Find Doctors" value={<span style={{ fontSize: 14 }}>Search specialists</span>} icon={<span>🩺</span>} />
          <StatCard title="Appointments" value={<span style={{ fontSize: 14 }}>Manage bookings</span>} icon={<span>📅</span>} />
          <StatCard title="Doctors Nearby" value={<strong>{doctors.length}</strong>} icon={<span>📍</span>} />
        </div>

        <aside>
          <Card>
            <h3 style={{ marginTop: 0 }}>Quick Actions</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Link to="/login?next=/assistant"><Button>Talk to ClickDoc AI</Button></Link>
              <Link to="/find-doctors"><Button variant="secondary">Find a Doctor</Button></Link>
              <Link to="/appointments"><Button variant="secondary">My Appointments</Button></Link>
            </div>
          </Card>
        </aside>
      </div>

      <div className="panel-grid">
        <section>
          <Card>
            <h2 style={{ marginTop: 0 }}>AI Health Assistant</h2>
            <p className="muted">Tell me how you feel. I will suggest a specialist and list doctors in your city.</p>

            <div className="chat-area">
              {messages.length === 0 && (
                <p className="muted">Try: "I have had fever and sore throat for 2 days"</p>
              )}
              <div ref={chatRef} style={{ maxHeight: 420, overflow: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
                {messages.map((m, i) => (
                  <ChatMessage key={i} role={m.role} text={m.text} time={m.time} />
                ))}
                {loading && (
                  <div style={{ padding: 6 }}>
                    <TypingIndicator />
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {error && <div className="alert error">{error}</div>}
              {urgent && <div className="alert error">Please seek emergency care now, or call 108.</div>}
              {bookedNote && (
                <div className="alert info">
                  {bookedNote} {" "}
                  <Link to="/appointments">
                    <strong>Open Appointments</strong>
                  </Link>
                </div>
              )}

              <form onSubmit={(e) => sendMessage(e)} className="chat-form">
                <textarea
                  rows={3}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="chat-textarea"
                  placeholder="Describe your symptoms... (Enter to send, Shift+Enter newline)"
                  disabled={loading}
                />
                <div>
                  <Button type="submit" disabled={loading}>{loading ? "Sending…" : "Send"}</Button>
                </div>
              </form>
            </div>
          </Card>
        </section>

        <aside>
          {!urgent && doctors.length > 0 && (
            <Card>
              <h3 style={{ marginTop: 0 }}>{specialization ? `${specialization}s in ${city}` : `Doctors in ${city}`}</h3>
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
                  <Button className="btn" type="button" disabled={!selectedSlot || booking} onClick={bookVisit}>
                    {booking ? "Booking…" : "Confirm appointment"}
                  </Button>
                </div>
              )}
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
