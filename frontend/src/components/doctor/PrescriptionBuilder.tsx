import { useMemo, useState } from "react";
import {
  api,
  type AppointmentWithIntake,
  type ExtractedEntities,
  type PrescriptionMed,
} from "../../lib/api";

interface Props {
  appointment: AppointmentWithIntake;
  token: string;
  onSaved?: () => void;
}

const FREQUENCIES = ["OD", "BID", "TID", "QID", "HS", "SOS"];
const DOSAGES = ["125mg", "250mg", "500mg", "1000mg", "5mg", "10mg", "20mg", "40mg"];

function symptomToDiagnosis(symptoms: string[]): string {
  const s = symptoms.map((x) => x.toLowerCase()).join(" ");
  if (/fever/.test(s) && /cough/.test(s)) return "Acute Upper Respiratory Infection";
  if (/fever/.test(s) && /sore throat/.test(s)) return "Pharyngitis / Tonsillitis Assessment";
  if (/rash|hives|itching/.test(s)) return "Dermatitis Assessment";
  if (/chest pain|palpitation/.test(s)) return "Angina Assessment / CAD Rule-Out";
  if (/shortness of breath|wheezing/.test(s)) return "Bronchospasm / Asthma Exacerbation";
  if (/headache|migraine/.test(s)) return "Headache Evaluation (Migraine vs Tension)";
  if (/back pain|joint pain|neck pain/.test(s)) return "Musculoskeletal Pain Evaluation";
  if (/nausea|vomiting|diarrhea|abdominal/.test(s)) return "Acute Gastroenteritis";
  if (/ear pain|toothache/.test(s)) return "ENT / Dental Referral Evaluation";
  return "General Consultation — Assessment Pending";
}

function symptomToSuggestedMeds(symptoms: string[]): PrescriptionMed[] {
  const s = symptoms.map((x) => x.toLowerCase()).join(" ");
  const list: PrescriptionMed[] = [];
  if (/fever|body ache|headache/.test(s)) {
    list.push({
      name: "Paracetamol 500mg",
      dosage: "500mg",
      frequency: "SOS",
      duration_days: 3,
      instructions: "After food. Max 4 per day.",
    });
  }
  if (/cough|sore throat/.test(s)) {
    list.push({
      name: "Cough Syrup",
      dosage: "10ml",
      frequency: "TID",
      duration_days: 5,
      instructions: "After meals. Warm water gargles advised.",
    });
  }
  if (/rash|itching|hives/.test(s)) {
    list.push({
      name: "Levocetirizine",
      dosage: "5mg",
      frequency: "HS",
      duration_days: 5,
      instructions: "At bedtime. Avoid alcohol.",
    });
  }
  if (/nausea|vomiting/.test(s)) {
    list.push({
      name: "Ondansetron",
      dosage: "4mg",
      frequency: "SOS",
      duration_days: 2,
      instructions: "30 minutes before food if nauseated.",
    });
  }
  if (/chest pain/.test(s)) {
    list.push({
      name: "Aspirin (if not contraindicated)",
      dosage: "325mg",
      frequency: "OD",
      duration_days: undefined,
      instructions: "Stat dose now if chest pain active; pending ECG.",
    });
  }
  return list;
}

export default function PrescriptionBuilder({ appointment, token, onSaved }: Props) {
  const intake = appointment.intake_summary as ExtractedEntities | undefined | null;
  const symptoms = intake?.symptoms && intake.symptoms.length
    ? intake.symptoms
    : appointment.reason
    ? [appointment.reason]
    : [];

  const defaultDiagnosis = useMemo(() => symptomToDiagnosis(symptoms), [symptoms.join("|")]);
  const defaultMeds = useMemo<PrescriptionMed[]>(
    () => symptomToSuggestedMeds(symptoms),
    [symptoms.join("|")]
  );

  const [diagnosis, setDiagnosis] = useState(defaultDiagnosis);
  const [medicines, setMedicines] = useState<PrescriptionMed[]>(
    defaultMeds.length
      ? defaultMeds
      : [{ name: "", dosage: "", frequency: "", duration_days: 5, instructions: "" }]
  );
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const updateMed = (idx: number, patch: Partial<PrescriptionMed>) => {
    setMedicines((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };
  const addMed = () =>
    setMedicines((prev) => [
      ...prev,
      { name: "", dosage: "", frequency: "", duration_days: 5, instructions: "" },
    ]);
  const removeMed = (idx: number) =>
    setMedicines((prev) => prev.filter((_, i) => i !== idx));

  const save = async (sign: boolean) => {
    const cleaned = medicines.filter((m) => m.name.trim().length > 0);
    if (cleaned.length === 0) {
      setError("Add at least one medicine with a name, or save with diagnosis + notes only.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api.createPrescription(token, {
        appointment_id: appointment.id,
        diagnosis: diagnosis.trim() || undefined,
        medicines: cleaned,
        notes: notes.trim() || undefined,
        signed: sign,
      });
      setSaved(true);
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save prescription");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card" style={{ margin: 0 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginBottom: 12,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 18 }}>Pre-filled Prescription Builder</h2>
        {saved && (
          <span
            style={{
              color: "#065f46",
              background: "#d1fae5",
              border: "1px solid #6ee7b7",
              padding: "3px 10px",
              borderRadius: 999,
              fontWeight: 600,
              fontSize: 12,
            }}
          >
            ✓ Signed & saved
          </span>
        )}
      </div>

      <div className="form-group" style={{ marginBottom: 12 }}>
        <label>Diagnosis (auto-suggested from symptoms)</label>
        <input
          value={diagnosis}
          onChange={(e) => setDiagnosis(e.target.value)}
          disabled={saved || saving}
          placeholder="Working diagnosis"
        />
      </div>

      <div className="muted" style={{ fontSize: 12, fontWeight: 600, letterSpacing: ".03em", marginBottom: 6 }}>
        Prescription Medicines
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "2fr 1fr 1fr 1fr 2fr auto",
          gap: 8,
          alignItems: "end",
          marginBottom: 8,
          fontSize: 12,
          padding: "0 2px",
        }}
        className="muted"
      >
        <span>Name</span>
        <span>Dosage</span>
        <span>Frequency</span>
        <span>Days</span>
        <span>Instructions</span>
        <span />
      </div>

      {medicines.map((m, idx) => (
        <div
          key={idx}
          style={{
            display: "grid",
            gridTemplateColumns: "2fr 1fr 1fr 1fr 2fr auto",
            gap: 8,
            alignItems: "center",
            marginBottom: 8,
          }}
        >
          <input
            value={m.name}
            onChange={(e) => updateMed(idx, { name: e.target.value })}
            disabled={saved || saving}
            placeholder="Medicine name"
          />
          <select
            value={m.dosage || ""}
            onChange={(e) => updateMed(idx, { dosage: e.target.value })}
            disabled={saved || saving}
          >
            <option value="">—</option>
            {DOSAGES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={m.frequency || ""}
            onChange={(e) => updateMed(idx, { frequency: e.target.value })}
            disabled={saved || saving}
          >
            <option value="">—</option>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            value={m.duration_days ?? ""}
            onChange={(e) =>
              updateMed(idx, {
                duration_days: e.target.value === "" ? null : Number(e.target.value),
              })
            }
            disabled={saved || saving}
          />
          <input
            value={m.instructions || ""}
            onChange={(e) => updateMed(idx, { instructions: e.target.value })}
            disabled={saved || saving}
            placeholder="Instructions (e.g. after food)"
          />
          <button
            type="button"
            className="btn"
            onClick={() => removeMed(idx)}
            disabled={saved || saving || medicines.length === 1}
            title="Remove medicine"
            style={{ padding: "6px 10px", whiteSpace: "nowrap" }}
          >
            ✕
          </button>
        </div>
      ))}

      <button
        type="button"
        className="btn"
        style={{ marginTop: 4 }}
        onClick={addMed}
        disabled={saved || saving}
      >
        + Add medicine
      </button>

      <div className="form-group" style={{ marginTop: 14 }}>
        <label>Additional notes / advice</label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={saved || saving}
          placeholder="e.g. follow-up in 1 week if symptoms persist"
        />
      </div>

      {error && (
        <div className="alert error" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}

      <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn"
          onClick={() => save(true)}
          disabled={saved || saving}
        >
          {saving ? "Saving…" : saved ? "✓ Signed & Issued" : "Sign & Issue Prescription"}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => save(false)}
          disabled={saved || saving}
          style={{ background: "#f3f4f6", color: "#111", borderColor: "#d1d5db" }}
        >
          Save draft (unsigned)
        </button>
      </div>
    </div>
  );
}
