import { FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, type Doctor } from "../lib/api";
import Button from "../components/ui/Button";
import ChatMessage from "../components/chat/ChatMessage";
import DoctorRecommendationCard from "../components/chat/DoctorRecommendationCard";
import TypingIndicator from "../components/chat/TypingIndicator";

interface AssistantMessage {
  role: "user" | "assistant";
  text: string;
  time?: string;
  doctors?: Doctor[];
  specialization?: string;
  city?: string;
}

const suggestedPrompts = [
  "I have had fever and sore throat for 2 days.",
  "I am experiencing frequent headaches.",
  "I have been feeling unusually tired.",
];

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

export default function AIAssistantPage() {
  const { token, name } = useAuth();
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState("");
  const [city, setCity] = useState("Delhi");
  const [sessionId, setSessionId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [specialization, setSpecialization] = useState("");
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [selectedDoctorMessageIndex, setSelectedDoctorMessageIndex] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState(nextClinicDate());
  const [selectedSlot, setSelectedSlot] = useState("");
  const [booking, setBooking] = useState(false);
  const [bookedNote, setBookedNote] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading, selectedDoctor]);

  const sendMessage = async (messageText?: string, e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!token) return;

    const userText = (messageText ?? input).trim();
    if (!userText || loading) return;

    setInput("");
    setMessages((current) => [
      ...current.map((message) => ({ ...message, doctors: undefined })),
      { role: "user", text: userText, time: now() },
    ]);
    setLoading(true);
    setError("");
    setBookedNote("");
    setSelectedDoctor(null);
    setSelectedDoctorMessageIndex(null);
    setSelectedSlot("");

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
          const resultCity = typeof summary.city === "string" && summary.city ? summary.city : city;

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
                text: typeof assistantMessage === "string" && assistantMessage.trim()
                  ? assistantMessage
                  : previous.text,
                doctors: listed,
                specialization: recommendedSpecialization,
                city: resultCity,
              };
            }
            return next;
          });

          const appointment = summary.appointment;
          if (
            appointment &&
            typeof appointment.doctor_name === "string" &&
            typeof appointment.date === "string" &&
            typeof appointment.time === "string"
          ) {
            setBookedNote(`Appointment booked with ${appointment.doctor_name} on ${appointment.date} at ${appointment.time}.`);
          }
          setUrgent(Boolean(summary.urgent));
          setSpecialization(recommendedSpecialization);
        }

        if (event.type === "chunk") {
          setMessages((current) => {
            const last = current[current.length - 1];
            if (last?.role === "assistant") {
              const copy = [...current];
              copy[copy.length - 1] = {
                role: "assistant",
                text: last.text + event.data,
                time: last.time ?? now(),
              };
              return copy;
            }
            return [...current, { role: "assistant", text: event.data, time: now() }];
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
        reason: specialization || "Consultation",
      });
      setBookedNote(`Appointment booked with ${selectedDoctor.name} on ${appointment.date} at ${appointment.time}.`);
      setSelectedDoctor(null);
      setSelectedSlot("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book the appointment. Please try again.");
    } finally {
      setBooking(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  return (
    <div className="assistant-page">
      <header className="assistant-header">
        <div>
          <p className="assistant-eyebrow">CLICKDOC CARE</p>
          <h1>Your AI Health Assistant</h1>
          <p className="assistant-subtitle">
            Describe what you are experiencing to receive clear, supportive guidance and help finding the right care.
          </p>
        </div>
        {name && <div className="assistant-greeting">Welcome, {name.split(" ")[0]}</div>}
      </header>

      <section className="assistant-chat" aria-label="AI health assistant conversation">
        <div className="assistant-chat-scroll">
          {messages.length === 0 ? (
            <div className="assistant-empty-state">
              <div className="assistant-empty-icon" aria-hidden="true">+</div>
              <h2>How can we help you today?</h2>
              <p>Share your symptoms, when they started, and anything that has changed.</p>
              <div className="assistant-prompts" aria-label="Suggested prompts">
                {suggestedPrompts.map((prompt) => (
                  <button key={prompt} type="button" onClick={() => void sendMessage(prompt)} disabled={loading}>
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="assistant-messages">
              {messages.map((message, index) => (
                <div key={index}>
                  <ChatMessage role={message.role} text={message.text} time={message.time} />
                  {message.role === "assistant" && !urgent && message.doctors && message.doctors.length > 0 && (
                    <div className="assistant-doctor-results">
                      <p>
                        {message.specialization
                          ? `Recommended ${message.specialization} doctors in ${message.city || city}`
                          : `Recommended doctors in ${message.city || city}`}
                      </p>
                      <div className="doctor-grid">
                        {message.doctors.map((doctor) => (
                          <DoctorRecommendationCard
                            key={doctor.id}
                            doctor={doctor}
                            selected={selectedDoctor?.id === doctor.id}
                            onSelect={() => {
                              setSelectedDoctor(doctor);
                              setSelectedDoctorMessageIndex(index);
                              setSelectedSlot("");
                            }}
                          />
                        ))}
                      </div>

                      {selectedDoctor && selectedDoctorMessageIndex === index && (
                        <div className="assistant-slot-picker">
                          <div>
                            <h3>Book with {selectedDoctor.name}</h3>
                            <p>{selectedDoctor.specialization} in {selectedDoctor.city}</p>
                          </div>
                          <div className="assistant-booking-fields">
                            <label htmlFor={`appointment-date-${index}`}>
                              Appointment date
                              <input
                                id={`appointment-date-${index}`}
                                type="date"
                                value={selectedDate}
                                min={nextClinicDate()}
                                onChange={(event) => setSelectedDate(event.target.value)}
                                disabled={booking}
                              />
                            </label>
                            <div>
                              <span className="assistant-field-label">Available times</span>
                              {selectedDoctor.available_slots?.length ? (
                                <div className="slot-row">
                                  {selectedDoctor.available_slots.filter(Boolean).map((slot) => (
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
                                <p>No appointment times are listed yet.</p>
                              )}
                            </div>
                          </div>
                          <Button
                            type="button"
                            disabled={!selectedSlot || booking}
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
            </div>
          )}

          {loading && (
            <div className="assistant-typing">
              <TypingIndicator />
              <span>ClickDoc is preparing a response</span>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {error && <div className="assistant-alert assistant-alert-error" role="alert">{error}</div>}
        {urgent && <div className="assistant-alert assistant-alert-error">Please seek emergency care now, or call 108.</div>}
        {bookedNote && (
          <div className="assistant-alert assistant-alert-info">
            {bookedNote} <Link to="/appointments"><strong>View appointments</strong></Link>
          </div>
        )}

        <form onSubmit={(event) => void sendMessage(undefined, event)} className="assistant-composer">
          <label htmlFor="assistant-city" className="assistant-city-field">
            <span>City for doctor search</span>
            <input
              id="assistant-city"
              type="text"
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="Enter city"
              autoComplete="address-level2"
              disabled={loading}
            />
          </label>

          <div className="assistant-input-wrap">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Describe your symptoms, how long you have experienced them, and how you are feeling..."
              aria-label="Describe your symptoms"
              disabled={loading}
              rows={7}
            />
            <div className="assistant-composer-footer">
              <span>Enter to send · Shift + Enter for a new line</span>
              <Button type="submit" disabled={loading || !input.trim()}>
                {loading ? "Sending…" : "Send"}
              </Button>
            </div>
          </div>
        </form>

        <p className="assistant-disclaimer">
          AI guidance is for informational purposes only and is not a medical diagnosis. For severe or urgent symptoms, seek professional care immediately.
        </p>
      </section>
    </div>
  );
}
