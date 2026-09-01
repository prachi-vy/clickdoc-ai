import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";

type DoctorAction = "insights" | "pre_consult" | "prescription" | "earnings";

export default function DoctorDashboard() {
  const { token } = useAuth();
  const [action, setAction] = useState<DoctorAction>("insights");
  const [patientId, setPatientId] = useState("1");
  const [reason, setReason] = useState("General checkup");
  const [medications, setMedications] = useState("Metformin");
  const [treatmentNeed, setTreatmentNeed] = useState("Patient has fever and cough");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");

  const runAction = async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const body: Record<string, unknown> = { action };
      if (action === "pre_consult") {
        body.patient_id = Number(patientId);
        body.reason = reason;
      }
      if (action === "prescription") {
        body.current_medications = medications.split(",").map((m) => m.trim());
        body.treatment_need = treatmentNeed;
      }
      const data = await api.doctorAgent(token, body);
      setResult(data as Record<string, unknown>);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="card">
        <h1>Doctor AI Console</h1>
        <p className="muted">
          Claude tool-use agent for appointment insights, pre-consult briefings, prescription
          safety, and earnings reports.
        </p>
      </div>

      <div className="card">
        <div className="form-group">
          <label>Action</label>
          <select value={action} onChange={(e) => setAction(e.target.value as DoctorAction)}>
            <option value="insights">Today&apos;s appointment insights</option>
            <option value="pre_consult">Pre-consultation briefing</option>
            <option value="prescription">Prescription safety check</option>
            <option value="earnings">Earnings report</option>
          </select>
        </div>

        {action === "pre_consult" && (
          <div className="grid-2">
            <div className="form-group">
              <label>Patient ID</label>
              <input value={patientId} onChange={(e) => setPatientId(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Reason</label>
              <input value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          </div>
        )}

        {action === "prescription" && (
          <>
            <div className="form-group">
              <label>Current medications (comma-separated)</label>
              <input value={medications} onChange={(e) => setMedications(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Treatment need</label>
              <input value={treatmentNeed} onChange={(e) => setTreatmentNeed(e.target.value)} />
            </div>
          </>
        )}

        {error && <div className="alert error">{error}</div>}

        <button className="btn" onClick={runAction} disabled={loading}>
          {loading ? "Running…" : "Run agent"}
        </button>
      </div>

      {result && (
        <div className="card">
          <h2>Result</h2>
          <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}
    </>
  );
}
