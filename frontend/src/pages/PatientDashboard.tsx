import { FormEvent, useMemo, useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, type Doctor } from "../lib/api";
import Card from "../components/ui/Card";
import StatCard from "../components/ui/StatCard";
import Button from "../components/ui/Button";
import ChatMessage from "../components/chat/ChatMessage";
import DoctorRecommendationCard from "../components/chat/DoctorRecommendationCard";
import TypingIndicator from "../components/chat/TypingIndicator";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  time?: string;
  doctors?: Doctor[];
  specialization?: string;
  city?: string;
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
  const [selectedDoctorMessageIndex, setSelectedDoctorMessageIndex] = useState<number | null>(null);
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
  }, [messages, loading, selectedDoctor]);

  const sendMessage = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!token || !input.trim()) return;

    const userText = input.trim();
    setInput("");
    setMessages((m) => [
      ...m.map((message) => ({ ...message, doctors: [] })),
      { role: "user", text: userText, time: now() },
    ]);
    setLoading(true);
    setError("");
    setBookedNote("");
    setSelectedDoctor(null);
    setSelectedDoctorMessageIndex(null);
    setSelectedSlot("");
    setDoctors([]);

    try {
      for await (const event of api.streamPatientAgent(token, userText, sessionId, city)) {
        if (event.type === "thinking") continue;

        if (event.type === "done") {
          setSessionId(event.result.session_id);
          const summary = event.result.final_summary || {};
          const assistantMessage = event.result.assistant_message;
          const listed = Array.isArray(summary.available_doctors)
            ? (summary.available_doctors as Doctor[])
            : [];
          const recommendedSpecialization =
            typeof summary.recommended_specialization === "string"
              ? summary.recommended_specialization
              : "";
          const resultCity =
            typeof summary.city === "string" && summary.city ? summary.city : city;
          setMessages((current) => {
            const next = [...current];
            let replyIndex = -1;
            for (let index = next.length - 1; index >= 0; index -= 1) {
              if (next[index].role === "assistant") {
                replyIndex = index;
                break;
              }
            }
            if (replyIndex < 0) {
              next.push({
                role: "assistant",
                text: typeof assistantMessage === "string" ? assistantMessage : "",
                time: now(),
                doctors: listed,
                specialization: recommendedSpecialization,
                city: resultCity,
              });
            } else {
              const previous = next[replyIndex];
              next[replyIndex] = {
                ...previous,
                text:
                  typeof assistantMessage === "string" && assistantMessage.trim()
                    ? assistantMessage
                    : previous.text,
                doctors: listed,
                specialization: recommendedSpecialization,
                city: resultCity,
              };
            }
            return next;
          });
          const bookedAppointment = summary.appointment;
          if (
            bookedAppointment &&
            typeof bookedAppointment.doctor_name === "string" &&
            typeof bookedAppointment.date === "string" &&
            typeof bookedAppointment.time === "string"
          ) {
            setBookedNote(
              `Appointment booked with ${bookedAppointment.doctor_name} on ${bookedAppointment.date} at ${bookedAppointment.time}.`
            );
          }
          setUrgent(Boolean(summary.urgent));
          setSpecialization(recommendedSpecialization);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "The assistant could not respond. Please try again.");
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

      <div className="panel-grid chat-panel-grid">
        <section>
          <Card>
            <h2 style={{ marginTop: 0 }}>AI Health Assistant</h2>
            <p className="muted">Tell me how you feel. I will suggest a specialist and list doctors in your city.</p>

            <div className="chat-area">
              {messages.length === 0 && (
                <p className="muted">Try: "I have had fever and sore throat for 2 days"</p>
              )}
              <div className="chat-city-field">
                <label htmlFor="doctor-search-city">City for doctor search</label>
                <input
                  id="doctor-search-city"
                  type="text"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  placeholder="Enter your city"
                  autoComplete="address-level2"
                  disabled={loading}
                />
              </div>
              <div ref={chatRef} style={{ maxHeight: 620, overflow: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
                {messages.map((m, i) => (
                  <div key={i}>
                    <ChatMessage role={m.role} text={m.text} time={m.time} />
                    {m.role === "assistant" && !urgent && m.doctors && m.doctors.length > 0 && (
                      <div className="chat-doctor-results">
                        <p className="muted">
                          {m.specialization
                            ? `Recommended ${m.specialization} doctors in ${m.city || city}`
                            : `Recommended doctors in ${m.city || city}`}
                          . Select a doctor to choose a visit time.
                        </p>
                        <div className="doctor-grid">
                          {m.doctors.map((doctor) => (
                            <DoctorRecommendationCard
                              key={doctor.id}
                              doctor={doctor}
                              selected={selectedDoctor?.id === doctor.id}
                              onSelect={() => {
                                setSelectedDoctor(doctor);
                                setSelectedDoctorMessageIndex(i);
                                setSelectedSlot("");
                              }}
                            />
                          ))}
                        </div>
                        {selectedDoctor && selectedDoctorMessageIndex === i && (
                          <div className="slot-picker chat-slot-picker">
                            <h3>Book with {selectedDoctor.name}</h3>
                            <p className="muted">
                              {selectedDoctor.specialization} in {selectedDoctor.city}
                            </p>
                            <div className="form-group" style={{ maxWidth: 240 }}>
                              <label htmlFor={`appointment-date-${i}`}>Appointment date</label>
                              <input
                                id={`appointment-date-${i}`}
                                type="date"
                                value={selectedDate}
                                min={nextClinicDate()}
                                onChange={(event) => setSelectedDate(event.target.value)}
                                disabled={booking}
                              />
                            </div>
                            <p className="muted">Available times for {selectedDoctor.name}</p>
                            {slots.length > 0 ? (
                              <div className="slot-row">
                                {slots.map((slot) => (
                                  <button
                                    type="button"
                                    key={slot}
                                    className={`slot-btn ${selectedSlot === slot ? "selected" : ""}`}
                                    aria-pressed={selectedSlot === slot}
                                    onClick={() => setSelectedSlot(slot)}
                                    disabled={booking}
                                  >
                                    {slot}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <p className="muted">No appointment times are listed for this doctor yet.</p>
                            )}
                            <Button
                              type="button"
                              disabled={!selectedSlot || !slots.includes(selectedSlot) || booking}
                              onClick={bookVisit}
                            >
                              {booking ? "Booking…" : "Book this appointment"}
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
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

      </div>
    </>
  );
}
