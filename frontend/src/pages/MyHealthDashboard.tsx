import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  api,
  type HealthDashboard,
  type HealthMetric,
  type MedicalRecord,
  type MedicineOrder,
} from "../lib/api";

type MetricForm = {
  weight_kg: string;
  height_cm: string;
  systolic_bp: string;
  diastolic_bp: string;
  glucose_mg_dl: string;
};

const EMPTY_METRIC_FORM: MetricForm = {
  weight_kg: "",
  height_cm: "",
  systolic_bp: "",
  diastolic_bp: "",
  glucose_mg_dl: "",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

function metricFormFrom(metric: HealthMetric | null): MetricForm {
  if (!metric) return EMPTY_METRIC_FORM;
  return {
    weight_kg: metric.weight_kg?.toString() ?? "",
    height_cm: metric.height_cm?.toString() ?? "",
    systolic_bp: metric.systolic_bp?.toString() ?? "",
    diastolic_bp: metric.diastolic_bp?.toString() ?? "",
    glucose_mg_dl: metric.glucose_mg_dl?.toString() ?? "",
  };
}

export default function MyHealthDashboard() {
  const { token } = useAuth();
  const [dashboard, setDashboard] = useState<HealthDashboard | null>(null);
  const [metrics, setMetrics] = useState<HealthMetric[]>([]);
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [metricForm, setMetricForm] = useState<MetricForm>(EMPTY_METRIC_FORM);
  const [recordType, setRecordType] = useState<MedicalRecord["record_type"]>("prescription");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [reschedulingId, setReschedulingId] = useState<number | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const [summary, history, documents] = await Promise.all([
        api.healthDashboard(token),
        api.healthMetrics(token),
        api.medicalRecords(token),
      ]);
      setDashboard(summary);
      setMetrics(history);
      setRecords(documents);
      setMetricForm(metricFormFrom(history[0] ?? null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your health information.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const latestMetric = metrics[0] ?? null;
  const weightHistory = useMemo(
    () => metrics.filter((metric) => metric.weight_kg !== null).slice(0, 7).reverse(),
    [metrics]
  );
  const maxWeight = Math.max(0, ...weightHistory.map((metric) => metric.weight_kg ?? 0));

  const saveMetrics = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setError("");
    setNotice("");
    const values = {
      weight_kg: metricForm.weight_kg ? Number(metricForm.weight_kg) : null,
      height_cm: metricForm.height_cm ? Number(metricForm.height_cm) : null,
      systolic_bp: metricForm.systolic_bp ? Number(metricForm.systolic_bp) : null,
      diastolic_bp: metricForm.diastolic_bp ? Number(metricForm.diastolic_bp) : null,
      glucose_mg_dl: metricForm.glucose_mg_dl ? Number(metricForm.glucose_mg_dl) : null,
    };
    if (!Object.values(values).some((value) => value !== null)) {
      setError("Enter at least one measurement to save.");
      return;
    }
    if ((values.systolic_bp === null) !== (values.diastolic_bp === null)) {
      setError("Enter both systolic and diastolic blood pressure.");
      return;
    }

    setSaving(true);
    try {
      const saved = latestMetric
        ? await api.updateHealthMetric(token, latestMetric.id, values)
        : await api.createHealthMetric(token, values);
      const nextMetrics = latestMetric
        ? [saved, ...metrics.filter((metric) => metric.id !== latestMetric.id)]
        : [saved, ...metrics];
      setMetrics(nextMetrics);
      setMetricForm(metricFormFrom(saved));
      setNotice("Health measurements saved. These are your entries, not a diagnosis.");
      const summary = await api.healthDashboard(token);
      setDashboard(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your measurements.");
    } finally {
      setSaving(false);
    }
  };

  const uploadRecord = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || !selectedFile) return;
    const acceptedTypes = ["application/pdf", "image/jpeg", "image/png"];
    if (!acceptedTypes.includes(selectedFile.type)) {
      setError("Choose a PDF, JPG, or PNG document.");
      return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("The file must be 10 MB or smaller.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.uploadMedicalRecord(token, selectedFile, recordType);
      setSelectedFile(null);
      const input = document.getElementById("health-record-file") as HTMLInputElement | null;
      if (input) input.value = "";
      setNotice("Medical record uploaded securely.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload this medical record.");
    } finally {
      setSaving(false);
    }
  };

  const downloadRecord = async (record: MedicalRecord) => {
    if (!token) return;
    setError("");
    try {
      const blob = await api.downloadMedicalRecord(token, record.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = record.original_filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not download this record.");
    }
  };

  const deleteRecord = async (record: MedicalRecord) => {
    if (!token || !window.confirm(`Delete "${record.original_filename}"? This cannot be undone.`)) return;
    setError("");
    try {
      await api.deleteMedicalRecord(token, record.id);
      setRecords((current) => current.filter((item) => item.id !== record.id));
      setNotice("Medical record deleted.");
      const summary = await api.healthDashboard(token);
      setDashboard(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this record.");
    }
  };

  const cancelAppointment = async (appointmentId: number) => {
    if (!token || !window.confirm("Cancel this appointment?")) return;
    setError("");
    try {
      await api.cancelAppointment(token, appointmentId);
      setNotice("Appointment cancelled.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel this appointment.");
    }
  };

  const rescheduleAppointment = async (event: FormEvent, appointmentId: number) => {
    event.preventDefault();
    if (!token) return;
    setError("");
    try {
      await api.rescheduleAppointment(token, appointmentId, {
        date: rescheduleDate,
        time: rescheduleTime,
      });
      setReschedulingId(null);
      setNotice("Appointment updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reschedule this appointment.");
    }
  };

  const downloadName = (order: MedicineOrder) => order.items.map((item) => item.name).join(", ");

  if (loading) {
    return (
      <div className="health-page">
        <div className="health-skeleton health-skeleton-heading" />
        <div className="health-summary-grid">
          {[1, 2, 3, 4].map((item) => <div className="health-skeleton health-skeleton-card" key={item} />)}
        </div>
        <div className="health-skeleton health-skeleton-panel" />
      </div>
    );
  }

  return (
    <div className="health-page">
      <header className="health-page-header">
        <div>
          <span className="health-eyebrow">YOUR CARE, IN ONE PLACE</span>
          <h1>My Health Dashboard</h1>
          <p>Welcome back, {dashboard?.profile.name || "there"}. Review your care activity and personal records.</p>
        </div>
        <div className="health-header-actions">
          <Link className="health-button health-button-secondary" to="/appointments">Appointments</Link>
          <Link className="health-button" to="/reminders">Medicine reminders</Link>
        </div>
      </header>

      {error && <div className="health-alert health-alert-error" role="alert">{error}</div>}
      {notice && <div className="health-alert health-alert-success" role="status">{notice}</div>}

      <section className="health-summary-grid" aria-label="Health summary">
        <article className="health-summary-card summary-blue">
          <span className="health-summary-icon">📅</span>
          <span className="health-summary-label">Upcoming appointments</span>
          <strong>{dashboard?.summary.upcoming_appointments ?? 0}</strong>
          <Link to="/appointments">View appointments →</Link>
        </article>
        <article className="health-summary-card summary-green">
          <span className="health-summary-icon">✓</span>
          <span className="health-summary-label">Completed appointments</span>
          <strong>{dashboard?.summary.completed_appointments ?? 0}</strong>
          <span className="health-summary-footnote">From your appointment history</span>
        </article>
        <article className="health-summary-card summary-teal">
          <span className="health-summary-icon">⏰</span>
          <span className="health-summary-label">Active medicine reminders</span>
          <strong>{dashboard?.summary.active_reminders ?? 0}</strong>
          <Link to="/reminders">Manage reminders →</Link>
        </article>
        <article className="health-summary-card summary-violet">
          <span className="health-summary-icon">📦</span>
          <span className="health-summary-label">Medicine orders</span>
          <strong>{dashboard?.summary.medicine_orders ?? 0}</strong>
          <span className="health-summary-footnote">Orders linked to your account</span>
        </article>
      </section>

      <section className="health-profile-strip">
        <div className="health-profile-avatar" aria-hidden>{dashboard?.profile.name.slice(0, 1).toUpperCase() || "U"}</div>
        <div className="health-profile-copy">
          <span className="health-eyebrow">PATIENT PROFILE</span>
          <strong>{dashboard?.profile.name}</strong>
          <span>
            {[dashboard?.profile.age ? `${dashboard.profile.age} years` : null, dashboard?.profile.city, dashboard?.profile.condition]
              .filter(Boolean).join(" · ") || "Add profile details to keep your care information current."}
          </span>
        </div>
        <Link className="health-text-link" to="/profile">Edit profile →</Link>
      </section>

      <div className="health-content-grid">
        <section className="health-panel">
          <div className="health-section-heading">
            <div><span className="health-eyebrow">YOUR VISITS</span><h2>Upcoming appointments</h2></div>
            <Link to="/appointments" className="health-text-link">View all →</Link>
          </div>
          {!dashboard?.upcoming_appointments.length ? (
            <div className="health-empty"><span>🗓️</span><strong>No upcoming appointments</strong><p>Your booked visits will appear here.</p><Link to="/find-doctors" className="health-button">Find a doctor</Link></div>
          ) : (
            <div className="health-appointment-list">
              {dashboard.upcoming_appointments.map((appointment) => (
                <article className="health-appointment-row" key={appointment.id}>
                  <div className="health-appointment-date">
                    <strong>{new Date(`${appointment.date}T00:00:00`).getDate()}</strong>
                    <span>{new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(`${appointment.date}T00:00:00`))}</span>
                  </div>
                  <div className="health-appointment-info">
                    <strong>{appointment.doctor_name}</strong>
                    <span>{appointment.specialization || appointment.appointment_type}</span>
                    <small>{appointment.appointment_type} · {appointment.time}</small>
                  </div>
                  <div className="health-appointment-actions">
                    <span className="health-status-pill">{appointment.status}</span>
                    <Link to="/appointments">Details</Link>
                    <button type="button" onClick={() => {
                      setReschedulingId(appointment.id);
                      setRescheduleDate(appointment.date);
                      setRescheduleTime(appointment.time);
                    }}>Reschedule</button>
                    <button type="button" className="health-danger-link" onClick={() => void cancelAppointment(appointment.id)}>Cancel</button>
                  </div>
                  {reschedulingId === appointment.id && (
                    <form className="health-reschedule-form" onSubmit={(event) => void rescheduleAppointment(event, appointment.id)}>
                      <label>Date<input required type="date" min={new Date().toISOString().slice(0, 10)} value={rescheduleDate} onChange={(event) => setRescheduleDate(event.target.value)} /></label>
                      <label>Time<input required value={rescheduleTime} onChange={(event) => setRescheduleTime(event.target.value)} /></label>
                      <button type="submit" className="health-button health-button-small">Save</button>
                      <button type="button" className="health-button-link" onClick={() => setReschedulingId(null)}>Close</button>
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="health-panel">
          <div className="health-section-heading">
            <div><span className="health-eyebrow">TREATMENT PLAN</span><h2>Medicine reminders</h2></div>
            <Link to="/reminders" className="health-text-link">View all →</Link>
          </div>
          {(dashboard?.summary.active_reminders ?? 0) === 0 ? (
            <div className="health-empty health-empty-compact"><span>⏰</span><strong>No active reminders</strong><p>Create a schedule to keep track of your prescribed medicines.</p><Link to="/reminders" className="health-button">Set a reminder</Link></div>
          ) : (
            <div className="health-reminder-callout">
              <span className="health-summary-icon">💊</span>
              <div><strong>{dashboard?.summary.active_reminders} active reminders</strong><p>Review today's doses and your schedule.</p></div>
              <Link to="/reminders" className="health-button health-button-small">Open schedule</Link>
            </div>
          )}
        </section>

        <section className="health-panel">
          <div className="health-section-heading">
            <div><span className="health-eyebrow">PERSONAL MEASUREMENTS</span><h2>Health overview</h2></div>
          </div>
          <form className="health-metric-form" onSubmit={(event) => void saveMetrics(event)}>
            <label>Weight <span>kg</span><input type="number" min="1" max="500" step="0.1" value={metricForm.weight_kg} onChange={(event) => setMetricForm({ ...metricForm, weight_kg: event.target.value })} /></label>
            <label>Height <span>cm</span><input type="number" min="1" max="300" step="0.1" value={metricForm.height_cm} onChange={(event) => setMetricForm({ ...metricForm, height_cm: event.target.value })} /></label>
            <label>Systolic BP <span>mmHg</span><input type="number" min="50" max="300" value={metricForm.systolic_bp} onChange={(event) => setMetricForm({ ...metricForm, systolic_bp: event.target.value })} /></label>
            <label>Diastolic BP <span>mmHg</span><input type="number" min="30" max="200" value={metricForm.diastolic_bp} onChange={(event) => setMetricForm({ ...metricForm, diastolic_bp: event.target.value })} /></label>
            <label>Blood glucose <span>mg/dL</span><input type="number" min="1" max="2000" step="0.1" value={metricForm.glucose_mg_dl} onChange={(event) => setMetricForm({ ...metricForm, glucose_mg_dl: event.target.value })} /></label>
            <button type="submit" className="health-button" disabled={saving}>{saving ? "Saving…" : latestMetric ? "Update latest measurements" : "Save measurements"}</button>
          </form>
          {latestMetric && (
            <div className="health-metric-result">
              <span>Latest entry · {formatDate(latestMetric.measured_at)}</span>
              {latestMetric.bmi !== null && <strong>BMI {latestMetric.bmi}</strong>}
              <small>BMI is a calculation from your entered height and weight, not a diagnosis.</small>
            </div>
          )}
          {weightHistory.length > 1 && (
            <div className="health-chart" aria-label="Weight history">
              {weightHistory.map((metric) => (
                <div className="health-chart-bar-wrap" key={metric.id} title={`${metric.weight_kg} kg · ${formatDate(metric.measured_at)}`}>
                  <div className="health-chart-bar" style={{ height: `${Math.max(8, (metric.weight_kg! / maxWeight) * 100)}%` }} />
                  <span>{new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(new Date(metric.measured_at))}</span>
                </div>
              ))}
            </div>
          )}
          {!latestMetric && <p className="health-muted-note">Your measurements will appear here after you add them. No readings are prefilled.</p>}
        </section>

        <section className="health-panel">
          <div className="health-section-heading">
            <div><span className="health-eyebrow">YOUR FILES</span><h2>Medical records</h2></div>
          </div>
          <form className="health-upload-form" onSubmit={(event) => void uploadRecord(event)}>
            <label>Document type<select value={recordType} onChange={(event) => setRecordType(event.target.value as MedicalRecord["record_type"])}><option value="prescription">Prescription</option><option value="lab_report">Laboratory report</option></select></label>
            <label className="health-file-label">Choose file<input id="health-record-file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)} /></label>
            <button type="submit" className="health-button" disabled={saving || !selectedFile}>{saving ? "Uploading…" : "Upload record"}</button>
            <small>PDF, JPG, or PNG · up to 10 MB. Files are private to your account.</small>
          </form>
          <div className="health-record-list">
            {records.length === 0 ? (
              <div className="health-empty health-empty-compact"><span>📄</span><strong>No records uploaded</strong><p>Your private prescriptions and lab reports will be listed here.</p></div>
            ) : records.map((record) => (
              <article className="health-record-row" key={record.id}>
                <span className="health-record-icon">{record.record_type === "prescription" ? "💊" : "🧪"}</span>
                <div><strong>{record.original_filename}</strong><span>{record.record_type === "lab_report" ? "Laboratory report" : "Prescription"} · {formatDate(record.uploaded_at)}</span></div>
                <button type="button" onClick={() => void downloadRecord(record)}>Download</button>
                <button type="button" className="health-danger-link" onClick={() => void deleteRecord(record)}>Delete</button>
              </article>
            ))}
          </div>
        </section>

        <section className="health-panel health-orders-panel">
          <div className="health-section-heading">
            <div><span className="health-eyebrow">ORDER HISTORY</span><h2>Recent medicine orders</h2></div>
          </div>
          {!dashboard?.recent_orders.length ? (
            <div className="health-empty health-empty-compact"><span>📦</span><strong>No medicine orders yet</strong><p>Orders placed while signed in will appear here.</p><Link to="/order-medicine" className="health-button">Browse medicines</Link></div>
          ) : (
            <div className="health-orders-list">
              {dashboard.recent_orders.map((order) => (
                <details className="health-order-row" key={order.id}>
                  <summary>
                    <div className="health-order-items">
                      {order.items.slice(0, 3).map((item, index) => item.image
                        ? <img key={`${order.id}-${index}`} src={item.image} alt="" />
                        : <span key={`${order.id}-${index}`} aria-hidden>💊</span>)}
                    </div>
                    <div className="health-order-name"><strong>{downloadName(order)}</strong><span>{formatDate(order.created_at)} · {order.item_count} item(s)</span></div>
                    <strong>₹{order.amount_inr.toLocaleString("en-IN")}</strong>
                    <span className="health-status-pill">{order.status}</span>
                  </summary>
                  <div className="health-order-detail">
                    {order.items.map((item, index) => <div key={`${order.id}-detail-${index}`}><span>{item.name} · {item.brand} × {item.quantity}</span><strong>₹{(item.unit_price * item.quantity).toLocaleString("en-IN")}</strong></div>)}
                    <Link to="/order-medicine">Open medicine ordering</Link>
                  </div>
                </details>
              ))}
            </div>
          )}
        </section>
      </div>
      <p className="health-privacy-note">Your health information is private to your account. Measurements are user-entered and are not medical advice.</p>
    </div>
  );
}
