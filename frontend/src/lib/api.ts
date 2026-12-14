const API_BASE = import.meta.env.VITE_API_URL || "/api";

export type UserRole = "patient" | "doctor";

export type TriageTier = "Emergency" | "Urgent" | "Routine" | "Follow-up";

export interface TokenResponse {
  access_token: string;
  token_type: string;
  role: UserRole;
  user_id: number;
  profile_id: number | null;
  name: string;
}

export interface Appointment {
  id: number;
  patient_name?: string;
  doctor_name?: string;
  date: string;
  time: string;
  status: string;
  reason: string;
  consultation_type?: string;
  intake_summary?: ExtractedEntities | null;
  triage_tier?: TriageTier | null;
  no_show_risk?: number | null;
  specialization?: string;
  location?: string;
}

export interface Doctor {
  id: number;
  legacy_id?: string;
  name: string;
  specialization: string;
  city: string;
  experience_years: number;
  rating: number;
  available_slots: string[];
}

export interface Medicine {
  id: number;
  name: string;
  used_for: string[];
  dosage: string;
  price_inr: number;
  otc: boolean;
  requires_prescription: boolean;
}

export interface ExtractedEntities {
  symptoms: string[];
  severity: number;
  duration: string;
  allergies: string[];
  medications: string[];
}

export interface SpecialtyScore {
  Cardiologist?: number;
  Dermatologist?: number;
  "General Physician"?: number;
  Neurologist?: number;
  Orthopedist?: number;
  "Emergency Physician"?: number;
  Pulmonologist?: number;
  Gastroenterologist?: number;
  ENT?: number;
  [specialty: string]: number | undefined;
}

export interface TriageResult {
  extracted_entities: ExtractedEntities;
  identified_symptoms: string[];
  symptom_severity_1_10: number;
  symptom_duration: string;
  known_allergies: string[];
  current_medications: string[];
  triage_tier: TriageTier;
  triage_urgency_level: number;
  recommended_specialty: string;
  specialty_match_scores: Record<string, number>;
}

export interface NoShowPrediction {
  no_show_probability: number;
  is_high_risk: boolean;
}

export interface PatientProfileInline {
  id: number | null;
  name: string | null;
  age: number | null;
  city: string | null;
  condition: string | null;
  last_visit: string | null;
  medications: string[];
  allergies: string[];
}

export interface AppointmentWithIntake extends Appointment {
  patient_profile: PatientProfileInline;
}

export interface PrescriptionMed {
  name: string;
  dosage?: string;
  frequency?: string;
  duration_days?: number | null;
  instructions?: string;
}

export interface PrescriptionPayload {
  appointment_id: number;
  diagnosis?: string;
  medicines: PrescriptionMed[];
  notes?: string;
  signed?: boolean;
}

export interface Prescription extends PrescriptionPayload {
  id: number;
  signed: boolean;
  created_at: string;
}

export interface MedicalRecord {
  id: number;
  record_type: "prescription" | "lab_report";
  original_filename: string;
  content_type: string;
  file_size: number;
  uploaded_at: string;
}

export interface HealthMetric {
  id: number;
  weight_kg: number | null;
  height_cm: number | null;
  systolic_bp: number | null;
  diastolic_bp: number | null;
  glucose_mg_dl: number | null;
  bmi: number | null;
  measured_at: string;
}

export interface HealthDashboard {
  profile: {
    name: string;
    age: number | null;
    city: string | null;
    condition: string | null;
  };
  summary: {
    upcoming_appointments: number;
    completed_appointments: number;
    active_reminders: number;
    medicine_orders: number;
  };
  upcoming_appointments: Array<{
    id: number;
    doctor_name: string;
    specialization: string;
    date: string;
    time: string;
    status: string;
    appointment_type: string;
  }>;
  recent_records: MedicalRecord[];
  recent_orders: MedicineOrder[];
  latest_metric: HealthMetric | null;
}

export interface MedicineReminder {
  id: number;
  medicine_name: string;
  medicine_image: string | null;
  dosage: string;
  medicine_type: "Tablet" | "Capsule" | "Syrup" | "Injection" | "Other";
  frequency: "once_daily" | "twice_daily" | "three_daily" | "custom";
  schedule_times: string[];
  start_date: string;
  end_date: string | null;
  instructions: "Before food" | "After food" | "With food";
  notes: string | null;
  timezone: string;
  status: "active" | "paused" | "completed";
  created_at: string;
  updated_at: string;
}

export interface ReminderDose {
  id: number;
  reminder_id: number;
  medicine_name: string;
  medicine_image: string | null;
  dosage: string;
  medicine_type: string;
  instructions: string;
  notes: string | null;
  scheduled_date: string;
  scheduled_time: string;
  scheduled_at: string;
  snoozed_until: string | null;
  action_at: string | null;
  status: "upcoming" | "taken" | "skipped" | "missed";
}

export interface ReminderStats {
  days: number;
  total_scheduled: number;
  taken: number;
  skipped: number;
  missed: number;
  upcoming: number;
  adherence_percentage: number | null;
}

export interface MedicineOrderItem {
  product_id?: string | null;
  name: string;
  brand: string;
  quantity: number;
  unit_price: number;
  image: string | null;
}

export interface MedicineOrder {
  id: number;
  items: MedicineOrderItem[];
  item_count: number;
  amount_inr: number;
  status: string;
  created_at: string;
}

function authHeaders(token?: string | null): HeadersInit {
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...authHeaders(token), ...(options.headers || {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Request failed");
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  login: (email: string, password: string) =>
    request<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: Record<string, unknown>) =>
    request<TokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  me: (token: string) => request("/auth/me", {}, token),

  doctors: (token?: string, filters?: { specialization?: string; city?: string }) => {
    const params = new URLSearchParams();
    if (filters?.specialization) params.set("specialization", filters.specialization);
    if (filters?.city) params.set("city", filters.city);
    const query = params.toString();
    return request<Doctor[]>(`/doctors${query ? `?${query}` : ""}`, {}, token);
  },

  medicines: () => request<Medicine[]>("/medicines"),

  appointments: (token: string) =>
    request<Appointment[]>("/appointments/me", {}, token),

  createAppointment: (
    token: string,
    body: {
      doctor_id: number;
      date: string;
      time: string;
      reason: string;
      consultation_type?: string;
      intake_summary?: ExtractedEntities;
      triage_tier?: TriageTier;
      no_show_risk?: number;
    }
  ) =>
    request<Appointment>(
      "/appointments",
      { method: "POST", body: JSON.stringify(body) },
      token
    ),

  cancelAppointment: (token: string, id: number) =>
    request(`/appointments/${id}`, { method: "DELETE" }, token),

  rescheduleAppointment: (
    token: string,
    id: number,
    body: { date?: string; time?: string; status?: string }
  ) =>
    request(`/appointments/${id}`, { method: "PATCH", body: JSON.stringify(body) }, token),

  updateProfile: (token: string, body: Record<string, unknown>) =>
    request("/patients/me", { method: "PATCH", body: JSON.stringify(body) }, token),

  updateDoctorSlots: (token: string, slots: string[]) =>
    request(
      "/doctors/me/slots",
      { method: "PATCH", body: JSON.stringify({ available_slots: slots }) },
      token
    ),

  patientAgent: (token: string, message: string, sessionId?: string, city?: string) =>
    request(
      "/agent/patient",
      {
        method: "POST",
        body: JSON.stringify({ message, session_id: sessionId, city }),
      },
      token
    ),

  doctorAgent: (token: string, body: Record<string, unknown>) =>
    request("/agent/doctor", { method: "POST", body: JSON.stringify(body) }, token),

  streamPatientAgent: async function* (
    token: string,
    message: string,
    sessionId?: string,
    city?: string
  ) {
    const res = await fetch(`${API_BASE}/agent/patient/stream`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ message, session_id: sessionId, city }),
    });
    if (!res.ok || !res.body) {
      const error = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(error.detail || `Chat request failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const part of parts) {
        if (part.startsWith("data: ")) {
          const event = JSON.parse(part.slice(6));
          if (event.type === "error") {
            throw new Error(event.message || "The assistant could not complete this request.");
          }
          yield event;
        }
      }
    }
  },

  // ── New ML / clinical endpoints ──────────────────────────

  mlExtract: (token: string, message: string) =>
    request<ExtractedEntities>(
      "/ml/extract-entities",
      { method: "POST", body: JSON.stringify({ message }) },
      token
    ),

  mlTriage: (token: string, message: string) =>
    request<TriageResult>(
      "/ml/triage",
      { method: "POST", body: JSON.stringify({ message }) },
      token
    ),

  mlNoShow: (
    token: string,
    payload: {
      lead_time_days: number;
      day_of_week?: number;
      previous_cancellations?: number;
      triage_urgency_level?: number;
    }
  ) =>
    request<NoShowPrediction>(
      "/ml/predict-noshow",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  doctorAppointmentsWithIntake: (token: string, onDate?: string) => {
    const q = onDate ? `?on=${encodeURIComponent(onDate)}` : "";
    return request<AppointmentWithIntake[]>(`/doctor/appointments${q}`, {}, token);
  },

  createPrescription: (token: string, payload: PrescriptionPayload) =>
    request<Prescription>(
      "/prescriptions",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  getPrescriptions: (token: string, appointmentId: number) =>
    request<Prescription[]>(
      `/prescriptions/appointment/${appointmentId}`,
      {},
      token
    ),

  healthDashboard: (token: string) =>
    request<HealthDashboard>("/health/dashboard", {}, token),

  medicalRecords: (token: string) =>
    request<MedicalRecord[]>("/medical-records", {}, token),

  uploadMedicalRecord: async (
    token: string,
    file: File,
    recordType: MedicalRecord["record_type"]
  ): Promise<MedicalRecord> => {
    const body = new FormData();
    body.append("file", file);
    body.append("record_type", recordType);
    const res = await fetch(`${API_BASE}/medical-records`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || "Upload failed");
    }
    return res.json();
  },

  downloadMedicalRecord: async (token: string, id: number): Promise<Blob> => {
    const res = await fetch(`${API_BASE}/medical-records/${id}/download`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || "Download failed");
    }
    return res.blob();
  },

  deleteMedicalRecord: (token: string, id: number) =>
    request<void>(`/medical-records/${id}`, { method: "DELETE" }, token),

  healthMetrics: (token: string) =>
    request<HealthMetric[]>("/health/metrics", {}, token),

  createHealthMetric: (token: string, payload: Partial<HealthMetric>) =>
    request<HealthMetric>(
      "/health/metrics",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  updateHealthMetric: (token: string, id: number, payload: Partial<HealthMetric>) =>
    request<HealthMetric>(
      `/health/metrics/${id}`,
      { method: "PUT", body: JSON.stringify(payload) },
      token
    ),

  medicineReminders: (token: string, status = "all") =>
    request<MedicineReminder[]>(
      `/medicine-reminders?status_filter=${encodeURIComponent(status)}`,
      {},
      token
    ),

  createMedicineReminder: (
    token: string,
    payload: Omit<MedicineReminder, "id" | "status" | "created_at" | "updated_at">
  ) =>
    request<MedicineReminder>(
      "/medicine-reminders",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  updateMedicineReminder: (
    token: string,
    id: number,
    payload: Partial<Omit<MedicineReminder, "id" | "created_at" | "updated_at">>
  ) =>
    request<MedicineReminder>(
      `/medicine-reminders/${id}`,
      { method: "PUT", body: JSON.stringify(payload) },
      token
    ),

  deleteMedicineReminder: (token: string, id: number) =>
    request<void>(`/medicine-reminders/${id}`, { method: "DELETE" }, token),

  reminderDoses: (token: string, day: string) =>
    request<ReminderDose[]>(
      `/medicine-reminders/doses/today?on=${encodeURIComponent(day)}`,
      {},
      token
    ),

  dueReminderDoses: (token: string) =>
    request<ReminderDose[]>("/medicine-reminders/doses/due", {}, token),

  updateReminderDose: (
    token: string,
    id: number,
    action: "taken" | "skipped" | "snooze",
    snooze_minutes = 10
  ) =>
    request<ReminderDose>(
      `/medicine-reminders/doses/${id}/action`,
      { method: "POST", body: JSON.stringify({ action, snooze_minutes }) },
      token
    ),

  markDoseNotificationDelivered: (token: string, id: number) =>
    request<{ claimed: boolean }>(
      `/medicine-reminders/doses/${id}/notification-delivered`,
      { method: "POST" },
      token
    ),

  reminderHistory: (token: string, days = 7) =>
    request<ReminderDose[]>(`/medicine-reminders/history?days=${days}`, {}, token),

  reminderStats: (token: string, days = 7) =>
    request<ReminderStats>(`/medicine-reminders/stats?days=${days}`, {}, token),

  reminderNotificationPreference: (token: string) =>
    request<{ notifications_enabled: boolean }>("/medicine-reminders/notifications", {}, token),

  setReminderNotificationPreference: (token: string, enabled: boolean) =>
    request<{ notifications_enabled: boolean }>(
      "/medicine-reminders/notifications",
      { method: "PUT", body: JSON.stringify({ notifications_enabled: enabled }) },
      token
    ),

  signedPrescriptions: (token: string) =>
    request<Prescription[]>("/medicine-reminders/prescriptions", {}, token),

  medicineOrders: (token: string) =>
    request<MedicineOrder[]>("/medicine-orders/me", {}, token),

  createMedicineOrder: (token: string, items: MedicineOrderItem[], delivery_inr = 0) =>
    request<MedicineOrder>(
      "/medicine-orders",
      { method: "POST", body: JSON.stringify({ items, delivery_inr }) },
      token
    ),

  medicineOrder: (token: string, id: number) =>
    request<MedicineOrder>(`/medicine-orders/${id}`, {}, token),
};
