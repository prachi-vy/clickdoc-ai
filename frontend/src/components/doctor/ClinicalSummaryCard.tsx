import TriageBadge from "../chat/TriageBadge";
import type {
  AppointmentWithIntake,
  ExtractedEntities,
  TriageTier,
} from "../../lib/api";

interface Props {
  appointment: AppointmentWithIntake;
}

function pickSymptoms(appt: AppointmentWithIntake): string[] {
  const summary = appt.intake_summary as ExtractedEntities | undefined | null;
  if (summary && Array.isArray(summary.symptoms) && summary.symptoms.length) {
    return summary.symptoms;
  }
  if (appt.reason && appt.reason !== "Consultation") {
    return [appt.reason];
  }
  return [];
}

function pickDuration(appt: AppointmentWithIntake): string {
  const summary = appt.intake_summary as ExtractedEntities | undefined | null;
  if (summary && summary.duration) return summary.duration;
  return "Not specified";
}

function pickSeverity(appt: AppointmentWithIntake): number {
  const summary = appt.intake_summary as ExtractedEntities | undefined | null;
  if (summary && typeof summary.severity === "number") return summary.severity;
  return 5;
}

const SpecialtyIcon: Record<string, string> = {
  Cardiologist: "❤️",
  Dermatologist: "🩺",
  "General Physician": "👨‍⚕️",
  Neurologist: "🧠",
  Orthopedist: "🦴",
  "Emergency Physician": "🚑",
  Pulmonologist: "🫁",
  Gastroenterologist: "🫃",
  ENT: "👂",
};

export default function ClinicalSummaryCard({ appointment }: Props) {
  const symptoms = pickSymptoms(appointment);
  const duration = pickDuration(appointment);
  const severity = pickSeverity(appointment);
  const tier = appointment.triage_tier as TriageTier | undefined | null;
  const profile = appointment.patient_profile;
  const specialty =
    (appointment.doctor_name?.trim() ? appointment.doctor_name : undefined) ||
    undefined;
  const specialtyLabel = specialty
    ? `${specialty} (${appointment.reason || "Consultation"})`
    : appointment.reason || "Consultation";

  const sevColor =
    severity >= 8 ? "#ef4444" : severity >= 6 ? "#f97316" : severity >= 4 ? "#eab308" : "#22c55e";

  return (
    <div
      className="card"
      style={{ borderLeft: `4px solid ${tier === "Emergency" ? "#ef4444" : tier === "Urgent" ? "#f97316" : "#3b82f6"}`, margin: 0 }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Auto-Generated Intake Summary</h2>
          <div className="muted" style={{ fontSize: 13 }}>
            Patient: <strong>{profile?.name || "Unknown"}</strong>
            {profile?.age ? ` · ${profile.age} y` : ""} · {appointment.date} @ {appointment.time}
          </div>
        </div>
        <TriageBadge tier={tier || undefined} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div>
          <div className="muted" style={{ fontSize: 12, textTransform: "uppercase", fontWeight: 600, letterSpacing: ".04em" }}>
            Chief Symptoms
          </div>
          {symptoms.length ? (
            <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
              {symptoms.map((s, i) => (
                <li key={i} style={{ marginBottom: 2 }}>
                  {s}
                </li>
              ))}
            </ul>
          ) : (
            <div style={{ marginTop: 4 }} className="muted">
              Not recorded
            </div>
          )}
        </div>
        <div>
          <div className="muted" style={{ fontSize: 12, textTransform: "uppercase", fontWeight: 600, letterSpacing: ".04em" }}>
            Timeline & Severity
          </div>
          <div style={{ marginTop: 6 }}>
            Duration: <strong>{duration}</strong>
          </div>
          <div style={{ marginTop: 8 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12,
                marginBottom: 4,
              }}
            >
              <span>Reported Severity</span>
              <strong style={{ color: sevColor }}>
                {severity} / 10
              </strong>
            </div>
            <div
              style={{
                height: 8,
                background: "#f3f4f6",
                borderRadius: 4,
                overflow: "hidden",
              }}
              aria-hidden
            >
              <div
                style={{
                  width: `${severity * 10}%`,
                  height: "100%",
                  background: sevColor,
                }}
              />
            </div>
          </div>
        </div>
        <div>
          <div className="muted" style={{ fontSize: 12, textTransform: "uppercase", fontWeight: 600, letterSpacing: ".04em" }}>
            Specialty Routing
          </div>
          <div style={{ marginTop: 6 }}>
            <span aria-hidden style={{ marginRight: 6 }}>
              {Object.values(SpecialtyIcon)[0]}
            </span>
            <strong>{specialtyLabel}</strong>
          </div>
          <div style={{ marginTop: 4 }} className="muted">
            Time: {appointment.time} · Status: {appointment.status}
          </div>
        </div>
        <div>
          <div className="muted" style={{ fontSize: 12, textTransform: "uppercase", fontWeight: 600, letterSpacing: ".04em" }}>
            No-Show Risk
          </div>
          <div style={{ marginTop: 6 }}>
            {typeof appointment.no_show_risk === "number" ? (
              <>
                <strong>
                  {Math.round(appointment.no_show_risk * 100)}%
                </strong>{" "}
                <span className="muted">
                  {appointment.no_show_risk > 0.45 ? "· HIGH" : "· Low"}
                </span>
              </>
            ) : (
              <span className="muted">Not computed</span>
            )}
          </div>
        </div>
      </div>

      <hr style={{ border: "none", borderTop: "1px solid #e5e7eb", margin: "16px 0" }} />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div>
          <div className="muted" style={{ fontSize: 12, textTransform: "uppercase", fontWeight: 600, letterSpacing: ".04em" }}>
            ⚠️ Known Allergies
          </div>
          <div style={{ marginTop: 6 }}>
            {profile?.allergies?.length ? (
              profile.allergies.map((a, i) => (
                <span
                  key={i}
                  style={{
                    display: "inline-block",
                    background: "#fef2f2",
                    color: "#b91c1c",
                    border: "1px solid #fecaca",
                    borderRadius: 999,
                    padding: "2px 8px",
                    fontSize: 12,
                    marginRight: 6,
                    marginBottom: 4,
                  }}
                >
                  ✕ {a}
                </span>
              ))
            ) : (
              <span className="muted">None recorded</span>
            )}
          </div>
        </div>
        <div>
          <div className="muted" style={{ fontSize: 12, textTransform: "uppercase", fontWeight: 600, letterSpacing: ".04em" }}>
            💊 Current Medications
          </div>
          <div style={{ marginTop: 6 }}>
            {profile?.medications?.length ? (
              <ul style={{ margin: "0 0 0 18px", padding: 0 }}>
                {profile.medications.map((m, i) => (
                  <li key={i} style={{ marginBottom: 2 }}>{m}</li>
                ))}
              </ul>
            ) : (
              <span className="muted">None listed</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
