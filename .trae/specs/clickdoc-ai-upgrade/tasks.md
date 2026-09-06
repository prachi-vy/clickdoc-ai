# ClickDoc-AI Production Upgrade — Implementation Tasks

Status legend: `pending | in_progress | blocked | completed | cancelled`
Type legend for Test Requirements (TR): `rule | rubric`

---

## Task 1: Create ML/NLP Engine modules in `backend/`

**Scope:** Create the 4 Python modules that implement the NLP pipeline, triage, specialty routing, and no-show prediction.

- `backend/nlp_engine.py` — Entity extraction (symptoms, severity 1-10, duration, allergies, meds) using keyword list + regex (spaCy optional).
- `backend/triage_classifier.py` — 4-tier triage + red-flag detection per urgency matrix.
- `backend/specialty_router.py` — Specialty match percentage for 6 specialties.
- `backend/noshow_model.py` — Sigmoid-based calibrated no-show score with threshold 0.45.

**Priority:** high

**Depends on:** —

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T1-1 | rule | `nlp_engine.extract_entities("I have chest pain for 2 days 8/10")` returns symptoms with `"Chest Pain"`, severity 8, duration like `"2 day(s)"`. |
| T1-2 | rule | `triage_classifier.classify_triage(symptoms=["chest pain"], severity=8)` returns `"Emergency"`. |
| T1-3 | rule | `triage_classifier.classify_triage(symptoms=["rash"], severity=3)` returns `"Routine"` and `specialty_router.match_specialties(["rash"])` top specialty is `"Dermatologist"` with score ≥ 0.70. |
| T1-4 | rule | `noshow_model.predict(lead_time_days=14, day_of_week=0, previous_cancellations=2, triage_urgency_level=1)["is_high_risk"] == True`. |

### Completion Evidence
—

---

## Task 2: Extend Database Models & Pydantic Schemas

**Scope:** Update `backend/models.py` and `backend/schemas.py` with additive, nullable fields.

- `Appointment`: add `intake_summary: JSON`, `triage_tier: Enum(Emergency/Urgent/Routine/Follow-up) nullable`, `no_show_risk: Float nullable`. Add helper `urgency_order()` property used in sorting.
- `Prescription`: add `diagnosis: String nullable`, `signed: Bool default False`. The existing `medicines` JSON list carries structured `{name, dosage, frequency, duration_days, instructions}`.
- Pydantic `AppointmentCreate` gains optional `intake_summary, triage_tier, no_show_risk`. `AppointmentOut` mirrors them.
- New `PrescriptionCreate` and `PrescriptionOut` schemas.

**Priority:** high

**Depends on:** —

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T2-1 | rule | SQLAlchemy metadata.create_all succeeds without dropping any existing tables; new columns exist with nullable/default. |
| T2-2 | rule | `AppointmentCreate` validates with and without new intake fields. |
| T2-3 | rule | New `PrescriptionCreate` schema accepts list of structured medicines + diagnosis + signed flag. |

### Completion Evidence
—

---

## Task 3: Add ML API endpoints to FastAPI `backend/main.py`

**Scope:** Wire 3 new endpoints, plus an internal helper that the agent flow can reuse.

- `POST /ml/extract-entities` → call `nlp_engine`.
- `POST /ml/triage` → call `nlp_engine` + `triage_classifier` + `specialty_router`.
- `POST /ml/predict-noshow` → call `noshow_model`.
- Internal function `run_ml_pipeline(message: str) -> dict` orchestrates all 3 in one call so the agent can avoid 3 round-trips.
- Require patient role for ML endpoints (symptoms are PHI).
- Doctor role for no-show (scheduling view).

**Priority:** high

**Depends on:** Task 1, Task 2

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T3-1 | rule | HTTP POST `/ml/extract-entities` (auth patient token) returns 200 with correct keys. |
| T3-2 | rule | HTTP POST `/ml/triage` with chest-pain payload returns `triage_tier=Emergency` and `recommended_specialty=Cardiologist/Emergency Physician`. |
| T3-3 | rule | HTTP POST `/ml/predict-noshow` returns `no_show_probability` as float 0-1 and `is_high_risk` as bool. |

### Completion Evidence
—

---

## Task 4: Update CRUD & Agent flow to attach intake data

**Scope:**

- `crud.create_appointment()` accepts `intake_summary, triage_tier, no_show_risk` kwargs; if no-show risk missing, computes it via `noshow_model` using lead time + day-of-week + default triage urgency.
- `crud.list_appointments_for_doctor()` optionally accepts a `sort_by_urgency=True` flag and returns list sorted by (urgency_order, time).
- `crud` adds `create_prescription(appointment_id, diagnosis, medicines, signed, notes) -> Prescription`.
- `backend/agent.py` `run_patient_agent()` after normal flow calls `run_ml_pipeline()` on the concatenated user message + summary; merges `{identified_symptoms, symptom_severity_1_10, symptom_duration, triage_tier, recommended_specialty, specialty_match_scores}` into the returned `final_summary` dict so frontend receives structured data without a second call.

**Priority:** high

**Depends on:** Task 1, Task 2

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T4-1 | rule | `crud.create_appointment(..., intake_summary={...}, triage_tier="Routine")` round-trips correctly. |
| T4-2 | rule | Doctor-appointments list with sort returns Emergency entries first when mixed tiers exist. |
| T4-3 | rule | `crud.create_prescription(...)` returns a row with linked appointment_id and structured medicines list. |
| T4-4 | rule | `agent.run_patient_agent()` returned `final_summary` contains keys `identified_symptoms, triage_tier, recommended_specialty`. |

### Completion Evidence
—

---

## Task 5: Doctor-scope API endpoints

**Scope:** Add to `backend/main.py`:

- `GET /doctor/appointments` — for logged-in doctor, returns appointments + intake_summary + triage_tier + no_show_risk, urgency-sorted. Also embed patient profile allergies/meds inline so frontend can render a complete intake card.
- `POST /prescriptions` — doctor only, creates a Prescription linked to an appointment.
- `GET /prescriptions/appointment/{appointment_id}` — retrieve prescriptions for an appointment.

**Priority:** medium

**Depends on:** Task 3, Task 4

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T5-1 | rule | `GET /doctor/appointments` returns list sorted Emergency → Urgent → Routine → Follow-up → time. Each element includes patient allergies & current meds from profile. |
| T5-2 | rule | `POST /prescriptions` creates a row; `GET /prescriptions/appointment/{id}` returns it. |

### Completion Evidence
—

---

## Task 6: Frontend API client updates (`frontend/src/lib/api.ts`)

**Scope:**

- Add TS types: `ExtractedEntities`, `TriageTier`, `SpecialtyScore`, `NoShowPrediction`, `AppointmentWithIntake` (extends Appointment), `PrescriptionMed`, `PrescriptionPayload`.
- Add client calls:
  - `api.mlExtract(token, message)` → `/ml/extract-entities`
  - `api.mlTriage(token, message)` → `/ml/triage`
  - `api.mlNoShow(token, payload)` → `/ml/predict-noshow`
  - `api.doctorAppointmentsWithIntake(token)` → `/doctor/appointments`
  - `api.createPrescription(token, payload)` → `POST /prescriptions`
  - `api.getPrescriptions(token, appointmentId)` → `GET /prescriptions/appointment/{id}`
- Update existing `Appointment` TS interface to include new optional fields (`intake_summary?, triage_tier?, no_show_risk?`) to keep compatibility.

**Priority:** medium

**Depends on:** Task 3, Task 5

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T6-1 | rule | `npx tsc --noEmit` in frontend reports no type errors for new interfaces. |
| T6-2 | rule | All new `api.*` calls produce the correct HTTP method/path/body shape when invoked with sample args. |

### Completion Evidence
—

---

## Task 7: Patient Chat UI — TriageBadge & DoctorRecommendationCard + PatientDashboard integration

**Scope:**

- New file `frontend/src/components/chat/TriageBadge.tsx`: renders tier with color (Emergency=#ef4444 red, Urgent=#f97316 orange, Routine=#3b82f6 blue, Follow-up=#6b7280 grey) + icon.
- New file `frontend/src/components/chat/DoctorRecommendationCard.tsx`: card with name, specialization, city, exp/rating, `matchPercentage: number` displayed as a pill (e.g., 92% match), 1-click "Book now" button that pre-selects that doctor.
- Enhance `PatientDashboard.tsx`:
  - After SSE `done` event, read the new structured keys from `final_summary` (`identified_symptoms`, `symptom_severity_1_10`, `symptom_duration`, `triage_tier`, `specialty_match_scores`).
  - Render `<TriageBadge>` inline after the assistant message.
  - Render extracted symptoms, severity, duration as a small structured summary panel.
  - Map `available_doctors` through `specialty_match_scores` to show `matchPercentage` in each `<DoctorRecommendationCard>`.
  - When clicking "Book now" on the card: pre-select doctor and first available slot.

**Priority:** high

**Depends on:** Task 4, Task 6

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T7-1 | rule | TriageBadge renders distinct background/text color for each of the 4 tiers. |
| T7-2 | rule | DoctorRecommendationCard accepts `matchPercentage` prop and displays it formatted as "XX% match". |
| T7-3 | rubric | **Patient chat fidelity (0–5, threshold ≥4):** After a chest-pain / fever message the chat visibly shows a red/orange badge, a structured symptoms list with severity and duration, and doctor cards with match percentages. Purely text messages with no badges must not appear for this flow. |

### Completion Evidence
—

---

## Task 8: Doctor Dashboard — Appointment queue, ClinicalSummaryCard, PrescriptionBuilder

**Scope:**

- New file `frontend/src/components/doctor/ClinicalSummaryCard.tsx`: takes `{appointment, patientProfile}` props and renders: Chief Symptoms (bulleted), Duration, Severity (1-10 with horizontal bar), TriageBadge, Specialty routing, Allergies (cross icon), Current Medications.
- New file `frontend/src/components/doctor/PrescriptionBuilder.tsx`: receives intake summary, shows:
  - Diagnosis `<input>` (pre-filled suggestion based on symptom pattern — e.g., fever+cough → "Acute Upper Respiratory Infection"; rash → "Dermatitis Assessment").
  - Medicines list as rows: `name, dosage (select: 250/500/1000 mg), frequency (select: OD/BID/TID/QID), duration_days (number), instructions (textarea)`. Add / remove row.
  - "Sign & Issue Prescription" button → calls `api.createPrescription`; disables inputs after save; shows "Signed ✓" state.
- Rewrite `DoctorDashboard.tsx`:
  - Default view: Appointments Queue. On mount call `api.doctorAppointmentsWithIntake`. Render list items with patient name, time, `<TriageBadge>`, no-show risk pill (high risk → red, low → green).
  - Click an item → expand inline showing `<ClinicalSummaryCard>` plus `<PrescriptionBuilder>`.

**Priority:** high

**Depends on:** Task 5, Task 6, Task 7 (reuses TriageBadge)

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T8-1 | rule | DoctorDashboard renders queue entries sorted by urgency automatically (no manual sort by user). |
| T8-2 | rule | ClinicalSummaryCard renders at least: symptoms, duration, severity score, triage, allergies, meds. |
| T8-3 | rule | PrescriptionBuilder: (a) diagnosis auto-suggested from symptom keywords, (b) Add-medicine button appends a row, (c) Sign & Issue triggers POST and transitions to signed state. |
| T8-4 | rubric | **Doctor dashboard fidelity (0–5, threshold ≥4):** Queue layout, badge colors, no-show pills, summary card fields, and prescription builder all match the paper's "Doctor Dashboard" visual exactly in structure (not exact pixels, but field set, hierarchy, and 1-click save). |

### Completion Evidence
—

---

## Task 9: Verification — Backend health, frontend build, end-to-end sanity

**Scope:**

- `cd backend root && python -c "from backend.nlp_engine import extract_entities; from backend.triage_classifier import classify_triage; from backend.specialty_router import match_specialties; from backend.noshow_model import predict_noshow"` — no import errors.
- `uvicorn backend.main:app --port 8765` starts; `/docs` lists all new endpoints (`/ml/*`, `/doctor/appointments`, `/prescriptions/*`).
- `cd frontend && npm run build` succeeds with 0 TypeScript errors.
- Manual sanity scenario:
  (1) Register / login as patient, send "I have fever and cough for 3 days, severity 7/10" → triage badge shows Urgent orange, symptoms list appears, GP cards with % shown.
  (2) Book a doctor from the card → appointment stored with intake_summary.
  (3) Login as doctor → queue shows the appointment sorted correctly, ClinicalSummaryCard opens, PrescriptionBuilder pre-fills diagnosis, save succeeds.

**Priority:** high

**Depends on:** Tasks 1–8

**Status:** pending

### Task-local Test Requirements

| TR | Type | Pass condition |
|---|---|---|
| T9-1 | rule | All 4 ML modules import cleanly. |
| T9-2 | rule | `uvicorn` starts; OpenAPI schema lists every new endpoint. |
| T9-3 | rule | `npm run build` exits 0. |
| T9-4 | rubric | **E2E scenario fidelity (0–5, threshold ≥4):** Running the 3-step sanity story manually in the dev server succeeds; screenshots/logs (or at minimum dev server logs) confirm each step: Urgent badge, stored intake, sorted queue, pre-filled diagnosis, prescription saved. |
| T9-5 | rubric | **Research paper alignment (0–5, threshold ≥4):** Field naming in `/ml/*` responses + UI labels map 1-to-1 to paper Section II vocabulary (S, D, V, A, M; 4 tiers; AUC-style risk; pre-consult summary fields; Rx builder structure). |

### Completion Evidence
—
