import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api, type Appointment } from "../lib/api";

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
    load();
  }, [token]);

  const cancel = async (id: number) => {
    if (!token) return;
    await api.cancelAppointment(token, id);
    load();
  };

  const active = useMemo(() => appointments.filter((a) => !isHistory(a)), [appointments]);
  const history = useMemo(() => appointments.filter(isHistory), [appointments]);

  const renderTable = (rows: Appointment[], emptyText: string, allowCancel: boolean) => {
    if (rows.length === 0) {
      return <p className="muted">{emptyText}</p>;
    }
    return (
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Time</th>
            {role === "doctor" ? <th>Patient</th> : <th>Doctor</th>}
            <th>Status</th>
            <th>Reason</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td>{a.date}</td>
              <td>{a.time}</td>
              <td>{role === "doctor" ? a.patient_name : a.doctor_name}</td>
              <td>
                <span className="badge">{a.status}</span>
              </td>
              <td>{a.reason}</td>
              <td>
                {allowCancel && a.status !== "Cancelled" && (
                  <button className="btn danger" onClick={() => cancel(a.id)}>
                    Cancel
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  return (
    <div className="card">
      <h1>Appointments</h1>
      {error && <div className="alert error">{error}</div>}
      {loading ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <h2>Active</h2>
          {renderTable(active, "No active appointments. Book one from the AI assistant.", true)}
          <h2 style={{ marginTop: "2rem" }}>History</h2>
          {renderTable(history, "No past appointments yet.", false)}
        </>
      )}
    </div>
  );
}
