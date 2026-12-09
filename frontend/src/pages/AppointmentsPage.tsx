import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, type Appointment } from "../lib/api";
import Card from "../components/ui/Card";
import Avatar from "../components/ui/Avatar";

function isHistory(a: Appointment): boolean {
  if (a.status === "Cancelled" || a.status === "Completed") return true;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const visit = new Date(`${a.date}T00:00:00`);
  return visit < today;
}

export default function AppointmentsPage() {
  const { token, role } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"all" | "upcoming" | "completed" | "cancelled">("all");

  const load = async () => {
    if (!token) return;
    setLoading(true);
    try {
      setAppointments(await api.appointments(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  const cancel = async (id: number) => {
    if (!token) return;
    await api.cancelAppointment(token, id);
    void load();
  };

  const stats = useMemo(() => {
    const upcoming = appointments.filter((a) => !isHistory(a)).length;
    const completed = appointments.filter((a) => a.status === "Completed").length;
    const cancelled = appointments.filter((a) => a.status === "Cancelled").length;
    return { upcoming, completed, cancelled, total: appointments.length };
  }, [appointments]);

  function filtered() {
    switch (tab) {
      case "upcoming":
        return appointments.filter((a) => !isHistory(a));
      case "completed":
        return appointments.filter((a) => a.status === "Completed");
      case "cancelled":
        return appointments.filter((a) => a.status === "Cancelled");
      default:
        return appointments;
    }
  }

  const renderCard = (a: Appointment) => (
    <Card key={a.id} className="appointment-card">
      <div className="appointment-row">
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Avatar name={role === "doctor" ? a.patient_name ?? "P" : a.doctor_name ?? "D"} />
          <div>
            <div style={{ fontWeight: 600 }}>{role === "doctor" ? a.patient_name : a.doctor_name}</div>
            <div className="muted small">{a.specialization ?? a.reason}</div>
          </div>
        </div>

        <div className="appointment-meta">
          <div><strong>📅</strong> {a.date}</div>
          <div><strong>🕐</strong> {a.time}</div>
          <div className="muted small">{a.location ?? a.consultation_type ?? "Clinic"}</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
          <div><span className={`badge ${a.status.toLowerCase()}`}>{a.status}</span></div>
          <div style={{ display: "flex", gap: 8 }}>
            <Link to={`/appointments/${a.id}`} className="btn ghost">View</Link>
            {a.status !== "Cancelled" && (
              <button className="btn danger" onClick={() => cancel(a.id)}>Cancel</button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );

  return (
    <div>
      <div className="appointments-header">
        <div>
          <h1>My Appointments</h1>
          <p className="muted">Manage your upcoming and past healthcare appointments in one place.</p>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Link to="/find-doctors" className="btn">+ Book an Appointment</Link>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div className="appointments-stats">
            <div className="stat-card">
              <div className="stat-value">{stats.upcoming}</div>
              <div className="muted small">Upcoming</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.completed}</div>
              <div className="muted small">Completed</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.cancelled}</div>
              <div className="muted small">Cancelled</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.total}</div>
              <div className="muted small">Total</div>
            </div>
          </div>

          <div className="appointments-tabs">
            <button className={`tab ${tab === "all" ? "active" : ""}`} onClick={() => setTab("all")}>All</button>
            <button className={`tab ${tab === "upcoming" ? "active" : ""}`} onClick={() => setTab("upcoming")}>Upcoming</button>
            <button className={`tab ${tab === "completed" ? "active" : ""}`} onClick={() => setTab("completed")}>Completed</button>
            <button className={`tab ${tab === "cancelled" ? "active" : ""}`} onClick={() => setTab("cancelled")}>Cancelled</button>
          </div>

          <div className="appointments-list">
            {filtered().length === 0 ? (
              <Card className="empty-state">
                <h3>No appointments yet</h3>
                <p className="muted">Book your first appointment and manage your healthcare journey from one place.</p>
                <div style={{ marginTop: 12 }}>
                  <Link to="/find-doctors" className="btn">Find a Doctor</Link>
                </div>
              </Card>
            ) : (
              filtered().map((a) => renderCard(a))
            )}
          </div>
        </>
      )}
    </div>
  );
}
