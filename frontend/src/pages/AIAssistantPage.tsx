import { FormEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import TypingIndicator from "../components/chat/TypingIndicator";
import { useAuth } from "../context/AuthContext";
import { api, type Doctor } from "../lib/api";
import "./ai-assistant.css";

type Message = {
  role: "user" | "assistant";
  text: string;
  time: string;
};

const suggestedPrompts = [
  "I have had fever and sore throat for 2 days.",
  "I am experiencing frequent headaches.",
  "I have been feeling unusually tired.",
];

function nextClinicDate(): string {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  while (day.getDay() === 0 || day.getDay() === 6) {
    day.setDate(day.getDate() + 1);
  }
  const year = day.getFullYear();
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const date = String(day.getDate()).padStart(2, "0");
  return `${year}-${month}-${date}`;
}

function currentTime(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatTime(value: string): string {
  const [hours, minutes] = value.split(":").map(Number);
  const time = new Date();
  time.setHours(hours, minutes, 0, 0);
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(time);
}

export default function AIAssistantPage() {
  const { token, name } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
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
  const endRef = useRef<HTMLDivElement | null>(null);

  const sendMessage = async (message = input) => {
    if (!token || loading || !message.trim()) return;

    const userText = message.trim();
    setInput("");
    setMessages((current) => [...current, { role: "user", text: userText, time: currentTime() }]);
    setLoading(true);
    setError("");
    setBookedNote("");
    setUrgent(false);
    setSpecialization("");
    setDoctors([]);
    setSelectedDoctor(null);
    setSelectedSlot("");

    let assistantMessageStarted = false;
    try {
      for await (const event of api.streamPatientAgent(token, userText, sessionId)) {
        if (event.type === "thinking") continue;
        if (event.type === "error") {
          throw new Error("The assistant could not complete that response.");
        }

        if (event.type === "done") {
          setSessionId(event.result?.session_id);
          const summary = event.result?.final_summary ?? {};
          const availableDoctors = Array.isArray(summary.available_doctors)
            ? summary.available_doctors as Doctor[]
            : [];
          setUrgent(Boolean(summary.urgent));
          setSpecialization(
            typeof summary.recommended_specialization === "string"
              ? summary.recommended_specialization
              : ""
          );
          setDoctors(availableDoctors);
          if (!assistantMessageStarted && typeof event.result?.assistant_message === "string") {
            assistantMessageStarted = true;
            setMessages((current) => [
              ...current,
              { role: "assistant", text: event.result.assistant_message, time: currentTime() },
            ]);
          }
          continue;
        }

        if (event.type === "chunk" && typeof event.data === "string") {
          if (!assistantMessageStarted) {
            assistantMessageStarted = true;
            setMessages((current) => [
              ...current,
              { role: "assistant", text: event.data, time: currentTime() },
            ]);
          } else {
            setMessages((current) => {
              const last = current[current.length - 1];
              if (!last || last.role !== "assistant") {
                return [...current, { role: "assistant", text: event.data, time: currentTime() }];
              }
              return [
                ...current.slice(0, -1),
                { ...last, text: last.text + event.data },
              ];
            });
          }
        }
      }
    } catch (requestError) {
      const detail = requestError instanceof Error ? requestError.message : "";
      const friendlyDetail =
        !detail || detail === "Stream failed" || detail === "The assistant could not complete that response."
          ? "Please check your connection and try again."
          : detail;
      setError(
        `We couldn't get a response just now. ${friendlyDetail}`
      );
    } finally {
      setLoading(false);
      window.requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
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
      setBookedNote(
        `Appointment booked with ${selectedDoctor.name} on ${appointment.date} at ${appointment.time}.`
      );
      setSelectedDoctor(null);
      setSelectedSlot("");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We couldn't book this appointment. Please try again."
      );
    } finally {
      setBooking(false);
    }
  };

  const availableSlots = selectedDoctor?.available_slots.filter(Boolean) ?? [];

  return (
    <div className="ai-assistant-page">
      <div className="ai-assistant-content">
        <header className="ai-assistant-heading">
          <span className="ai-assistant-eyebrow">CLICKDOC AI · HEALTH GUIDANCE</span>
          <h1>Your AI Health Assistant</h1>
          <p>
            {name ? `Hello ${name.split(" ")[0]}. ` : ""}
            Describe what you are experiencing and get help understanding possible next steps.
          </p>
        </header>

        <section className="ai-assistant-panel" aria-label="AI health conversation">
          <div className="ai-assistant-panel-heading">
            <div className="ai-assistant-mark" aria-hidden="true">AI</div>
            <div>
              <strong>ClickDoc Health Assistant</strong>
              <span>Here to help you think through your symptoms</span>
            </div>
            <span className="ai-assistant-online"><i /> Ready</span>
          </div>

          <div className="ai-assistant-transcript" role="log" aria-live="polite" aria-relevant="additions text">
            {messages.length === 0 ? (
              <div className="ai-assistant-welcome">
                <span className="ai-assistant-welcome-mark" aria-hidden="true">+</span>
                <h2>How can I help you today?</h2>
                <p>Share your symptoms, when they started, and anything that makes them better or worse.</p>
                <div className="ai-assistant-prompts" aria-label="Suggested messages">
                  {suggestedPrompts.map((prompt) => (
                    <button
                      type="button"
                      key={prompt}
                      disabled={loading}
                      onClick={() => void sendMessage(prompt)}
                    >
                      {prompt}<span aria-hidden="true">↗</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="ai-assistant-message-list">
                {messages.map((message, index) => (
                  <article
                    className={`ai-assistant-message ai-assistant-message-${message.role}`}
                    key={`${message.time}-${index}`}
                  >
                    {message.role === "assistant" && (
                      <span className="ai-assistant-message-mark" aria-hidden="true">AI</span>
                    )}
                    <div className="ai-assistant-bubble">
                      <p>{message.text}</p>
                      <time>{message.time}</time>
                    </div>
                    {message.role === "user" && <span className="ai-assistant-you-mark">You</span>}
                  </article>
                ))}
                {loading && (
                  <div className="ai-assistant-message ai-assistant-message-assistant">
                    <span className="ai-assistant-message-mark" aria-hidden="true">AI</span>
                    <div className="ai-assistant-bubble ai-assistant-typing">
                      <TypingIndicator />
                      <span className="sr-only">Assistant is responding</span>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {error && <div className="ai-assistant-alert" role="alert">{error}</div>}
          {urgent && (
            <div className="ai-assistant-alert ai-assistant-alert-urgent" role="alert">
              Your symptoms may need urgent attention. Please seek emergency care now or call 108.
            </div>
          )}
          {bookedNote && (
            <div className="ai-assistant-booked" role="status">
              {bookedNote} <Link to="/appointments">View appointments</Link>
            </div>
          )}

          <form className="ai-assistant-composer" onSubmit={handleSubmit}>
            <label className="sr-only" htmlFor="ai-assistant-input">Describe your symptoms</label>
            <textarea
              id="ai-assistant-input"
              rows={6}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Describe your symptoms, how long you have experienced them, and how you are feeling..."
              disabled={loading}
            />
            <div className="ai-assistant-composer-footer">
              <span>Enter to send · Shift + Enter for a new line</span>
              <button type="submit" disabled={loading || !input.trim()}>
                {loading ? "Thinking…" : "Send message"}
                {!loading && <span aria-hidden="true">↑</span>}
              </button>
            </div>
          </form>
        </section>

        {(doctors.length > 0 || urgent) && (
          <section className="ai-assistant-recommendations" aria-label="Care recommendations">
            {doctors.length > 0 && (
              <>
                <div className="ai-assistant-section-heading">
                  <div>
                    <span className="ai-assistant-eyebrow">YOUR NEXT STEP</span>
                    <h2>{specialization ? `${specialization} doctors` : "Recommended doctors"}</h2>
                  </div>
                  <Link to="/find-doctors">Browse all doctors</Link>
                </div>
                <div className="ai-assistant-doctor-list">
                  {doctors.map((doctor) => (
                    <button
                      type="button"
                      key={doctor.id}
                      className={`ai-assistant-doctor-card${selectedDoctor?.id === doctor.id ? " selected" : ""}`}
                      onClick={() => {
                        setSelectedDoctor(doctor);
                        setSelectedSlot("");
                      }}
                    >
                      <span className="ai-assistant-doctor-initial" aria-hidden="true">
                        {doctor.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}
                      </span>
                      <span className="ai-assistant-doctor-info">
                        <strong>{doctor.name}</strong>
                        <span>{doctor.specialization} · {doctor.city}</span>
                        <small>{doctor.experience_years} years experience · {doctor.rating}★</small>
                      </span>
                      <span className="ai-assistant-doctor-arrow" aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {selectedDoctor && (
              <div className="ai-assistant-booking">
                <div>
                  <span className="ai-assistant-eyebrow">BOOK A VISIT</span>
                  <h3>{selectedDoctor.name}</h3>
                </div>
                <label>
                  Date
                  <input
                    type="date"
                    value={selectedDate}
                    min={nextClinicDate()}
                    onChange={(event) => setSelectedDate(event.target.value)}
                  />
                </label>
                <div className="ai-assistant-slot-picker">
                  <span>Available time slots</span>
                  {availableSlots.length > 0 ? (
                    <div>
                      {availableSlots.map((slot) => (
                        <button
                          type="button"
                          className={selectedSlot === slot ? "selected" : ""}
                          key={slot}
                          onClick={() => setSelectedSlot(slot)}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p>No appointment times are currently listed for this doctor.</p>
                  )}
                </div>
                <button
                  type="button"
                  className="ai-assistant-book-button"
                  disabled={!selectedSlot || booking}
                  onClick={() => void bookVisit()}
                >
                  {booking ? "Booking…" : "Confirm appointment"}
                </button>
              </div>
            )}
          </section>
        )}

        <p className="ai-assistant-disclaimer">
          AI guidance is for informational purposes and is not a medical diagnosis or a substitute for professional care.
          If you think you may be experiencing an emergency, contact local emergency services.
        </p>
      </div>
    </div>
  );
}
