import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, type Doctor } from "../lib/api";
import Button from "../components/ui/Button";
import ChatMessage from "../components/chat/ChatMessage";
import TypingIndicator from "../components/chat/TypingIndicator";

interface ChatMessageData {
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
  while (day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);
  const y = day.getFullYear();
  const m = String(day.getMonth() + 1).padStart(2, "0");
  const d = String(day.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const suggestions = [
  "I have a fever and headache",
  "Which specialist should I consult?",
  "How can I maintain a healthy diet?",
  "Help me understand my symptoms",
];

export default function PatientDashboard() {
  const { token } = useAuth();
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [input, setInput] = useState("");
  const [city] = useState("Delhi");
  const [sessionId, setSessionId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialization, setSpecialization] = useState("");
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [selectedDate, setSelectedDate] = useState(nextClinicDate());
  const [selectedSlot, setSelectedSlot] = useState("");
  const [booking, setBooking] = useState(false);
  const [bookedNote, setBookedNote] = useState("");

  const slots = useMemo(() => selectedDoctor?.available_slots?.filter(Boolean) || [], [selectedDoctor]);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const sendText = async (text: string) => {
    const userText = text.trim();
    if (!token || !userText || loading) return;

    setInput("");
    setMessages((m) => [...m, { role: "user", text: userText, time: now() }]);
    setLoading(true);
    setError("");
    setBookedNote("");
    setSelectedDoctor(null);
    setSelectedSlot("");
    setDoctors([]);

    let receivedChunk = false;

    try {
      for await (const event of api.streamPatientAgent(token, userText, sessionId, city)) {
        if (event.type === "thinking") continue;

        if (event.type === "error") {
          setError(event.message || "The AI service is temporarily unavailable.");
          continue;
        }

        if (event.type === "done") {
          setSessionId(event.result.session_id);
          const summary = event.result.final_summary || {};
          const listed = Array.isArray(summary.available_doctors) ? (summary.available_doctors as Doctor[]) : [];
          setUrgent(Boolean(summary.urgent));
          setSpecialization(typeof summary.recommended_specialization === "string" ? summary.recommended_specialization : "");
          setDoctors(listed);

          if (!receivedChunk) {
            const finalText = event.result.assistant_message || summary.assistant_message;
            if (typeof finalText === "string" && finalText.trim()) {
              setMessages((m) => [...m, { role: "assistant", text: finalText, time: now() }]);
            }
          }
          continue;
        }

        if (event.type === "chunk") {
          receivedChunk = true;
          setMessages((m) => {
            const last = m[m.length - 1];
            if (last?.role === "assistant") {
              if (last.text === event.data || last.text.endsWith(event.data)) return m;
              const copy = [...m];
              copy[copy.length - 1] = { role: "assistant", text: last.text + event.data, time: last.text ? last.time ?? now() : now() };
              return copy;
            }
            return [...m, { role: "assistant", text: event.data, time: now() }];
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reach ClickDoc AI. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = (e: FormEvent) => {
    e.preventDefault();
    void sendText(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendText(input);
    }
  };

  const bookVisit = async () => {
    if (!token || !selectedDoctor || !selectedSlot) return;
    setBooking(true);
    setError("");
    try {
      await api.createAppointment(token, {
        doctor_id: selectedDoctor.id,
        date: selectedDate,
        time: selectedSlot,
        reason: "AI Assistant consultation",
      });
      setBookedNote(`Appointment booked with ${selectedDoctor.name} for ${selectedDate} at ${selectedSlot}.`);
      setSelectedDoctor(null);
      setSelectedSlot("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to book the appointment.");
    } finally {
      setBooking(false);
    }
  };

  return (
    <div className="assistant-page">
      <section className="assistant-shell" aria-label="ClickDoc AI chat">
        <header className="assistant-header">
          <div className="assistant-heading">
            <div className="assistant-brand-avatar" aria-hidden="true">
              <svg viewBox="0 0 24 24" role="img">
                <path d="M12 3.5a7 7 0 0 0-7 7v1.1A3.4 3.4 0 0 0 3 14.8v1.4A3.8 3.8 0 0 0 6.8 20H9v-7H7.2a4.8 4.8 0 0 1 9.6 0H15v7h2.2A3.8 3.8 0 0 0 21 16.2v-1.4a3.4 3.4 0 0 0-2-3.2v-1.1a7 7 0 0 0-7-7Z" fill="currentColor" opacity=".95"/>
                <circle cx="9.5" cy="10.5" r="1" fill="white"/><circle cx="14.5" cy="10.5" r="1" fill="white"/><path d="M9.5 15c1.5 1 3.5 1 5 0" fill="none" stroke="white" strokeWidth="1.2" strokeLinecap="round"/>
              </svg>
            </div>
            <div>
              <div className="assistant-title-row">
                <h1>Your AI Health Assistant</h1>
                <span className="online-status"><span /> Online</span>
              </div>
              <p>ClickDoc AI · Your personal healthcare companion</p>
            </div>
          </div>
        </header>

        <div className="assistant-chat">
          <div className="assistant-messages">
            {messages.length === 0 && (
              <div className="welcome-block">
                <ChatMessage
                  role="assistant"
                  text="Hello! I'm ClickDoc AI. How can I help you today? You can describe your symptoms, ask health-related questions or get help finding the right specialist."
                  time={undefined}
                />
                <div className="suggestion-grid" aria-label="Suggested prompts">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      className="suggestion-chip"
                      disabled={loading}
                      onClick={() => void sendText(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <ChatMessage key={`${message.role}-${index}`} role={message.role} text={message.text} time={message.time} />
            ))}

            {loading && (
              <div className="assistant-loading-row">
                <div className="chat-avatar"><div className="ai-avatar-small">AI</div></div>
                <div className="typing-bubble"><TypingIndicator /></div>
              </div>
            )}

            {error && <div className="assistant-alert assistant-alert-error" role="alert">{error}</div>}
            {urgent && <div className="assistant-alert assistant-alert-error" role="alert">Please seek emergency care now, or call 108.</div>}
            {bookedNote && (
              <div className="assistant-alert assistant-alert-info">
                {bookedNote} <Link to="/appointments"><strong>View appointments</strong></Link>
              </div>
            )}

            {!urgent && doctors.length > 0 && (
              <div className="doctor-recommendations">
                <div className="recommendation-header">
                  <div>
                    <h3>{specialization ? `${specialization}s in ${city}` : `Doctors in ${city}`}</h3>
                    <p>Select a doctor and available appointment slot</p>
                  </div>
                  <Link to="/find-doctors" className="recommendation-link">View all</Link>
                </div>
                <div className="doctor-grid">
                  {doctors.map((doctor) => (
                    <button
                      type="button"
                      key={doctor.id}
                      className={`doctor-card ${selectedDoctor?.id === doctor.id ? "selected" : ""}`}
                      onClick={() => { setSelectedDoctor(doctor); setSelectedSlot(""); }}
                    >
                      <strong>{doctor.name}</strong>
                      <span>{doctor.specialization} · {doctor.city}</span>
                      <span>{doctor.experience_years} years · {doctor.rating}★</span>
                    </button>
                  ))}
                </div>

                {selectedDoctor && (
                  <div className="slot-picker">
                    <div className="slot-picker-top">
                      <div className="form-group">
                        <label>Date</label>
                        <input type="date" value={selectedDate} min={nextClinicDate()} onChange={(e) => setSelectedDate(e.target.value)} />
                      </div>
                      <span className="muted">Available times for {selectedDoctor.name}</span>
                    </div>
                    <div className="slot-row">
                      {(slots.length ? slots : ["10:00 AM", "12:00 PM", "03:00 PM"]).map((slot) => (
                        <button type="button" key={slot} className={`slot-btn ${selectedSlot === slot ? "selected" : ""}`} onClick={() => setSelectedSlot(slot)}>{slot}</button>
                      ))}
                    </div>
                    <Button type="button" disabled={!selectedSlot || booking} onClick={bookVisit}>{booking ? "Booking…" : "Confirm appointment"}</Button>
                  </div>
                )}
              </div>
            )}

            <div ref={endRef} />
          </div>

          <form onSubmit={sendMessage} className="assistant-composer">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about symptoms, health, or specialist care..."
              disabled={loading}
              aria-label="Message ClickDoc AI"
            />
            <button type="submit" className="assistant-send" disabled={loading || !input.trim()} aria-label="Send message">
              {loading ? (
                <span className="send-spinner" aria-hidden="true" />
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m0 0-6 6m6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              )}
            </button>
          </form>
          <p className="assistant-disclaimer">ClickDoc AI provides guidance, not a medical diagnosis. For emergencies, seek immediate care.</p>
        </div>
      </section>
    </div>
  );
}
