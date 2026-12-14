import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  api,
  type MedicineReminder,
  type Prescription,
  type ReminderDose,
  type ReminderStats,
} from "../lib/api";

type ReminderForm = {
  medicine_name: string;
  medicine_image: string;
  dosage: string;
  medicine_type: MedicineReminder["medicine_type"];
  frequency: MedicineReminder["frequency"];
  schedule_times: string;
  start_date: string;
  end_date: string;
  instructions: MedicineReminder["instructions"];
  notes: string;
};

type Filter = "all" | "active" | "completed" | "paused";

const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const newReminderForm = (): ReminderForm => ({
  medicine_name: "",
  medicine_image: "",
  dosage: "",
  medicine_type: "Tablet",
  frequency: "once_daily",
  schedule_times: "",
  start_date: todayKey(),
  end_date: "",
  instructions: "With food",
  notes: "",
});

function formatTime(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  const time = new Date();
  time.setHours(hours, minutes, 0, 0);
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(time);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(`${value}T00:00:00`));
}

function isValidReminderTime(value: string) {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function SmartMedicineReminder() {
  const { token } = useAuth();
  const [reminders, setReminders] = useState<MedicineReminder[]>([]);
  const [doses, setDoses] = useState<ReminderDose[]>([]);
  const [history, setHistory] = useState<ReminderDose[]>([]);
  const [stats, setStats] = useState<ReminderStats | null>(null);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">(
    () => typeof Notification === "undefined" ? "unsupported" : Notification.permission
  );
  const [filter, setFilter] = useState<Filter>("all");
  const [historyDays, setHistoryDays] = useState(7);
  const [form, setForm] = useState<ReminderForm>(newReminderForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const deliveredNotificationIds = useRef(new Set<number>());

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const [reminderList, todayDoses, doseHistory, summary, notificationSettings, signedPrescriptions] =
        await Promise.all([
          api.medicineReminders(token),
          api.reminderDoses(token, todayKey()),
          api.reminderHistory(token, historyDays),
          api.reminderStats(token, historyDays),
          api.reminderNotificationPreference(token),
          api.signedPrescriptions(token),
        ]);
      setReminders(reminderList);
      setDoses(todayDoses);
      setHistory(doseHistory);
      setStats(summary);
      setNotificationEnabled(notificationSettings.notifications_enabled);
      setPrescriptions(signedPrescriptions);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [token, historyDays]);

  useEffect(() => {
    void load();
  }, [load]);

  const checkDueNotifications = useCallback(async () => {
    if (!token || !notificationEnabled || notificationPermission !== "granted") return;
    try {
      const due = await api.dueReminderDoses(token);
      for (const dose of due) {
        if (deliveredNotificationIds.current.has(dose.id)) continue;
        deliveredNotificationIds.current.add(dose.id);
        try {
          const claim = await api.markDoseNotificationDelivered(token, dose.id);
          if (!claim.claimed) continue;
          const notification = new Notification(`Medicine reminder: ${dose.medicine_name}`, {
            body: `${dose.dosage} · ${formatTime(dose.scheduled_time)}`,
            tag: `clickdoc-dose-${dose.id}`,
          });
          notification.onclick = () => {
            window.focus();
            window.location.assign("/reminders");
            notification.close();
          };
        } catch (err) {
          deliveredNotificationIds.current.delete(dose.id);
          throw err;
        }
      }
    } catch (err) {
      setError(errorText(err));
    }
  }, [token, notificationEnabled, notificationPermission]);

  useEffect(() => {
    void checkDueNotifications();
    const timer = window.setInterval(() => void checkDueNotifications(), 30_000);
    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") void checkDueNotifications();
    };
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [checkDueNotifications]);

  const visibleReminders = useMemo(
    () => filter === "all" ? reminders : reminders.filter((reminder) => reminder.status === filter),
    [filter, reminders]
  );

  const prescriptionChoices = useMemo(
    () => prescriptions.flatMap((prescription) =>
      prescription.medicines.map((medicine, index) => ({
        key: `${prescription.id}-${index}`,
        name: medicine.name,
        dosage: medicine.dosage ?? "",
        instructions: medicine.instructions ?? "",
      }))
    ),
    [prescriptions]
  );

  const updateForm = <K extends keyof ReminderForm>(key: K, value: ReminderForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submitReminder = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    const scheduleTimes = form.schedule_times.split(",").map((value) => value.trim()).filter(Boolean);
    if (scheduleTimes.length === 0) {
      setError("Enter at least one reminder time in 24-hour HH:MM format.");
      return;
    }
    if (scheduleTimes.some((value) => !isValidReminderTime(value))) {
      setError("Reminder times must use valid 24-hour HH:MM format, for example 08:00 or 20:30.");
      return;
    }
    if (new Set(scheduleTimes).size !== scheduleTimes.length) {
      setError("Each reminder time must be unique.");
      return;
    }
    const frequencyCount = form.frequency === "once_daily" ? 1 : form.frequency === "twice_daily" ? 2 : form.frequency === "three_daily" ? 3 : null;
    if (frequencyCount !== null && scheduleTimes.length !== frequencyCount) {
      setError(`${frequencyCount === 1 ? "Once daily" : frequencyCount === 2 ? "Twice daily" : "Three times daily"} requires exactly ${frequencyCount} reminder time${frequencyCount === 1 ? "" : "s"}.`);
      return;
    }
    const payload = {
      medicine_name: form.medicine_name.trim(),
      medicine_image: form.medicine_image.trim() || null,
      dosage: form.dosage.trim(),
      medicine_type: form.medicine_type,
      frequency: form.frequency,
      schedule_times: scheduleTimes,
      start_date: form.start_date,
      end_date: form.end_date || null,
      instructions: form.instructions,
      notes: form.notes.trim() || null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    };
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (editingId) {
        await api.updateMedicineReminder(token, editingId, payload);
        setNotice("Medicine reminder updated.");
      } else {
        await api.createMedicineReminder(token, payload);
        setNotice("Medicine reminder added.");
      }
      setEditingId(null);
      setForm(newReminderForm());
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const editReminder = (reminder: MedicineReminder) => {
    setEditingId(reminder.id);
    setForm({
      medicine_name: reminder.medicine_name,
      medicine_image: reminder.medicine_image ?? "",
      dosage: reminder.dosage,
      medicine_type: reminder.medicine_type,
      frequency: reminder.frequency,
      schedule_times: reminder.schedule_times.join(", "),
      start_date: reminder.start_date,
      end_date: reminder.end_date ?? "",
      instructions: reminder.instructions,
      notes: reminder.notes ?? "",
    });
    document.getElementById("reminder-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(newReminderForm());
  };

  const changeReminderStatus = async (reminder: MedicineReminder) => {
    if (!token) return;
    const status = reminder.status === "active" ? "paused" : "active";
    setError("");
    try {
      await api.updateMedicineReminder(token, reminder.id, { status });
      setNotice(status === "paused" ? "Reminder paused." : "Reminder resumed.");
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const deleteReminder = async (reminder: MedicineReminder) => {
    if (!token || !window.confirm(`Delete the reminder for ${reminder.medicine_name}? This also removes its dose history.`)) return;
    setError("");
    try {
      await api.deleteMedicineReminder(token, reminder.id);
      setNotice("Reminder deleted.");
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const updateDose = async (dose: ReminderDose, action: "taken" | "skipped" | "snooze") => {
    if (!token) return;
    setError("");
    try {
      await api.updateReminderDose(token, dose.id, action);
      if (action === "snooze") deliveredNotificationIds.current.delete(dose.id);
      setNotice(action === "snooze" ? "Dose snoozed for 10 minutes." : `Dose marked ${action}.`);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const toggleNotifications = async () => {
    if (!token) return;
    setError("");
    try {
      if (!notificationEnabled) {
        if (!("Notification" in window)) {
          throw new Error("This browser does not support notifications.");
        }
        const permission = await Notification.requestPermission();
        setNotificationPermission(permission);
        if (permission !== "granted") {
          throw new Error("Notification permission was not granted. You can enable it in your browser settings.");
        }
      }
      const result = await api.setReminderNotificationPreference(token, !notificationEnabled);
      setNotificationEnabled(result.notifications_enabled);
      setNotice(result.notifications_enabled ? "Medicine notifications enabled." : "Medicine notifications disabled.");
    } catch (err) {
      setError(errorText(err));
    }
  };

  const choosePrescription = (key: string) => {
    const selected = prescriptionChoices.find((item) => item.key === key);
    if (!selected) return;
    setForm((current) => ({
      ...current,
      medicine_name: selected.name,
      dosage: selected.dosage || current.dosage,
      notes: selected.instructions || current.notes,
    }));
  };

  if (loading) {
    return (
      <div className="health-page">
        <div className="health-skeleton health-skeleton-heading" />
        <div className="health-skeleton health-skeleton-panel" />
        <div className="health-skeleton health-skeleton-panel" />
      </div>
    );
  }

  const doseLabel = (dose: ReminderDose) => {
    if (dose.status !== "upcoming") return dose.status;
    const dueAt = new Date(dose.snoozed_until ?? dose.scheduled_at);
    return dueAt <= new Date() ? "Due" : "Upcoming";
  };

  return (
    <div className="health-page reminder-page">
      <header className="health-page-header">
        <div>
          <span className="health-eyebrow">STAY ON TRACK</span>
          <h1>Smart Medicine Reminder</h1>
          <p>Manage your schedules and keep a record of each dose you take or skip.</p>
        </div>
        <div className="health-header-actions">
          <button type="button" className={`health-button ${notificationEnabled ? "health-button-secondary" : ""}`} onClick={() => void toggleNotifications()}>
            {notificationEnabled ? "🔔 Notifications on" : "Enable notifications"}
          </button>
          <Link className="health-button health-button-secondary" to="/health">My Health</Link>
        </div>
      </header>

      {error && <div className="health-alert health-alert-error" role="alert">{error}</div>}
      {notice && <div className="health-alert health-alert-success" role="status">{notice}</div>}

      <section className="health-notification-note">
        <span aria-hidden>ⓘ</span>
        <p>
          Dose schedules and missed-dose tracking are stored and reconciled by the backend, even when you are away.
          Browser notifications appear while this app is open. Reliable notifications with the browser fully closed
          require a configured Web Push/FCM service.
          {notificationPermission === "denied" && " Notifications are blocked in this browser; change its site permission to enable them."}
        </p>
      </section>

      <section className="health-panel" id="reminder-form">
        <div className="health-section-heading">
          <div><span className="health-eyebrow">{editingId ? "UPDATE YOUR PLAN" : "BUILD YOUR SCHEDULE"}</span><h2>{editingId ? "Edit medicine reminder" : "Add a medicine reminder"}</h2></div>
          {prescriptionChoices.length > 0 && <span className="health-verified-note">Signed prescription available</span>}
        </div>
        {prescriptionChoices.length > 0 && (
          <label className="reminder-prescription-select">
            Use a signed prescription
            <select defaultValue="" onChange={(event) => choosePrescription(event.target.value)}>
              <option value="">Select a medicine to prefill name and dose</option>
              {prescriptionChoices.map((item) => <option value={item.key} key={item.key}>{item.name}{item.dosage ? ` · ${item.dosage}` : ""}</option>)}
            </select>
            <small>Frequency and reminder times are not inferred; confirm them from your prescription.</small>
          </label>
        )}
        <form className="reminder-form-grid" onSubmit={(event) => void submitReminder(event)}>
          <label>Medicine name<input required maxLength={160} value={form.medicine_name} onChange={(event) => updateForm("medicine_name", event.target.value)} placeholder="e.g. prescribed medicine" /></label>
          <label>Dosage<input required maxLength={120} value={form.dosage} onChange={(event) => updateForm("dosage", event.target.value)} placeholder="e.g. 1 tablet, 5 ml" /></label>
          <label>Medicine type<select value={form.medicine_type} onChange={(event) => updateForm("medicine_type", event.target.value as ReminderForm["medicine_type"])}>{["Tablet", "Capsule", "Syrup", "Injection", "Other"].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Frequency<select value={form.frequency} onChange={(event) => updateForm("frequency", event.target.value as ReminderForm["frequency"])}><option value="once_daily">Once daily</option><option value="twice_daily">Twice daily</option><option value="three_daily">Three times daily</option><option value="custom">Custom schedule</option></select></label>
          <label className="reminder-form-wide">Reminder times <small>Use 24-hour HH:MM, separated by commas (e.g. 08:00, 20:00).</small><input required value={form.schedule_times} onChange={(event) => updateForm("schedule_times", event.target.value)} placeholder="08:00" /></label>
          <label>Start date<input required type="date" value={form.start_date} onChange={(event) => updateForm("start_date", event.target.value)} /></label>
          <label>End date <span className="health-optional">(optional)</span><input type="date" min={form.start_date} value={form.end_date} onChange={(event) => updateForm("end_date", event.target.value)} /></label>
          <label>Food instructions<select value={form.instructions} onChange={(event) => updateForm("instructions", event.target.value as ReminderForm["instructions"])}><option>Before food</option><option>After food</option><option>With food</option></select></label>
          <label>Local medicine image path <span className="health-optional">(optional)</span><input value={form.medicine_image} onChange={(event) => updateForm("medicine_image", event.target.value)} placeholder="/images/medicines/product.png" /></label>
          <label className="reminder-form-wide">Notes<textarea rows={2} maxLength={2000} value={form.notes} onChange={(event) => updateForm("notes", event.target.value)} placeholder="Additional instructions from your clinician" /></label>
          <div className="reminder-form-actions">
            <button type="submit" className="health-button" disabled={saving}>{saving ? "Saving…" : editingId ? "Save changes" : "Add reminder"}</button>
            {editingId && <button type="button" className="health-button health-button-secondary" onClick={cancelEdit}>Cancel edit</button>}
          </div>
        </form>
      </section>

      <section className="health-panel">
        <div className="health-section-heading">
          <div><span className="health-eyebrow">YOUR MEDICINES</span><h2>Reminder schedule</h2></div>
          <div className="reminder-filter-group" role="group" aria-label="Filter reminders">
            {(["all", "active", "completed", "paused"] as Filter[]).map((value) => (
              <button type="button" key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{value[0].toUpperCase() + value.slice(1)}</button>
            ))}
          </div>
        </div>
        {visibleReminders.length === 0 ? (
          <div className="health-empty"><span>💊</span><strong>No {filter === "all" ? "" : `${filter} `}reminders</strong><p>Add a schedule above to see it here.</p></div>
        ) : (
          <div className="reminder-card-grid">
            {visibleReminders.map((reminder) => (
              <article className="reminder-card" key={reminder.id}>
                <div className="reminder-card-top">
                  {reminder.medicine_image
                    ? <img src={reminder.medicine_image} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} />
                    : <span className="reminder-medicine-placeholder" aria-hidden>💊</span>}
                  <div><strong>{reminder.medicine_name}</strong><span>{reminder.dosage} · {reminder.medicine_type}</span></div>
                  <span className={`reminder-status status-${reminder.status}`}>{reminder.status}</span>
                </div>
                <div className="reminder-card-times">{reminder.schedule_times.map((time) => <span key={time}>◷ {formatTime(time)}</span>)}</div>
                <p>{formatDate(reminder.start_date)}{reminder.end_date ? ` – ${formatDate(reminder.end_date)}` : " · No end date"}</p>
                <p className="reminder-card-instructions">{reminder.instructions}{reminder.notes ? ` · ${reminder.notes}` : ""}</p>
                <div className="reminder-card-actions">
                  <button type="button" onClick={() => editReminder(reminder)}>Edit</button>
                  {reminder.status !== "completed" && <button type="button" onClick={() => void changeReminderStatus(reminder)}>{reminder.status === "active" ? "Pause" : "Resume"}</button>}
                  <button type="button" className="health-danger-link" onClick={() => void deleteReminder(reminder)}>Delete</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="health-panel">
        <div className="health-section-heading">
          <div><span className="health-eyebrow">TODAY · {formatDate(todayKey())}</span><h2>Daily dose schedule</h2></div>
          <button type="button" className="health-button-link" onClick={() => void load()}>Refresh</button>
        </div>
        {doses.length === 0 ? (
          <div className="health-empty health-empty-compact"><span>☀️</span><strong>No doses scheduled today</strong><p>Your active reminder doses will appear here.</p></div>
        ) : (
          <div className="reminder-timeline">
            {doses.map((dose) => (
              <article className={`reminder-dose-row dose-${dose.status}`} key={dose.id}>
                <div className="reminder-dose-time">{formatTime(dose.scheduled_time)}</div>
                <span className="reminder-dose-marker" aria-hidden />
                <div className="reminder-dose-content">
                  <div className="reminder-dose-heading"><strong>{dose.medicine_name}</strong><span className={`reminder-dose-status dose-status-${dose.status}`}>{doseLabel(dose)}</span></div>
                  <p>{dose.dosage} · {dose.medicine_type} · {dose.instructions}</p>
                  {dose.notes && <small>{dose.notes}</small>}
                  {dose.status === "upcoming" && (
                    <div className="reminder-dose-actions">
                      <button type="button" onClick={() => void updateDose(dose, "taken")}>✓ Taken</button>
                      <button type="button" onClick={() => void updateDose(dose, "skipped")}>Skip</button>
                      <button type="button" onClick={() => void updateDose(dose, "snooze")}>Snooze 10 min</button>
                    </div>
                  )}
                  {dose.status === "missed" && <button type="button" className="health-button-link" onClick={() => void updateDose(dose, "taken")}>Record as taken</button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="health-panel">
        <div className="health-section-heading">
          <div><span className="health-eyebrow">ADHERENCE · LAST {historyDays} DAYS</span><h2>Medicine history</h2></div>
          <select className="health-period-select" value={historyDays} onChange={(event) => setHistoryDays(Number(event.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select>
        </div>
        <div className="reminder-adherence-summary">
          <article><span>Scheduled doses</span><strong>{stats?.total_scheduled ?? 0}</strong></article>
          <article><span>Taken</span><strong>{stats?.taken ?? 0}</strong></article>
          <article><span>Skipped</span><strong>{stats?.skipped ?? 0}</strong></article>
          <article><span>Missed</span><strong>{stats?.missed ?? 0}</strong></article>
          <article className="reminder-adherence-score"><span>Adherence</span><strong>{stats?.adherence_percentage === null || stats?.adherence_percentage === undefined ? "—" : `${stats.adherence_percentage}%`}</strong></article>
        </div>
        <div className="reminder-adherence-bar" role="img" aria-label={`Taken ${stats?.taken ?? 0}, skipped ${stats?.skipped ?? 0}, missed ${stats?.missed ?? 0}`}>
          <span className="adherence-taken" style={{ width: `${stats?.total_scheduled ? (stats.taken / stats.total_scheduled) * 100 : 0}%` }} />
          <span className="adherence-skipped" style={{ width: `${stats?.total_scheduled ? (stats.skipped / stats.total_scheduled) * 100 : 0}%` }} />
          <span className="adherence-missed" style={{ width: `${stats?.total_scheduled ? (stats.missed / stats.total_scheduled) * 100 : 0}%` }} />
        </div>
        {history.length === 0 ? (
          <p className="health-muted-note">Your actual dose actions will build this history. No sample adherence data is shown.</p>
        ) : (
          <div className="reminder-history-list">
            {history.map((dose) => (
              <article key={dose.id}>
                <span className={`reminder-history-dot dose-status-${dose.status}`} />
                <div><strong>{dose.medicine_name} · {dose.dosage}</strong><span>{formatDate(dose.scheduled_date)} at {formatTime(dose.scheduled_time)}</span></div>
                <span className={`reminder-dose-status dose-status-${dose.status}`}>{dose.status}</span>
                <small>{dose.action_at ? `Action recorded ${new Date(dose.action_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "No action recorded"}</small>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
