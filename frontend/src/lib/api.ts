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
  specialization?: string;
  location?: string;
  consultation_type?: string;
  intake_summary?: ExtractedEntities | null;
  triage_tier?: TriageTier | null;
  no_show_risk?: number | null;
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

export interface MeResponse {
  name: string;
  city?: string;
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

  me: (token: string) => request<MeResponse>("/auth/me", {}, token),

  doctors: (token?: string, filters?: { specialization?: string; city?: string }) => {
    const params = new URLSearchParams();
    if (filters?.specialization) params.set("specialization", filters.specialization);
    if (filters?.city) params.set("city", filters.city);
    const query = params.toString();
    return request<Doctor[]>(`/doctors${query ? `?${query}` : ""}`, {}, token);
  },

  appointments: (token: string) =>
    request<Appointment[]>("/appointments/me", {}, token),

  createAppointment: (
    token: string,
    body: {
      doctor_id: number;
      date: string;
      time: string;
      reason: string;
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
    if (!res.ok) {
      const detail = await res.json().catch(() => null);
      throw new Error(detail?.detail || `ClickDoc AI request failed (${res.status})`);
    }
    if (!res.body) throw new Error("The AI response stream is unavailable");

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
          yield JSON.parse(part.slice(6));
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
};
