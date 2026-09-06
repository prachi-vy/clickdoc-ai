# ClickDoc-AI Production-Grade ML/NLP Clinical Engine — Specification

## 1. Problem

ClickDoc currently uses a generic LLM-based agent for patient interactions. It lacks:

* Structured clinical entity extraction (symptoms, duration, severity, allergies, medications) from free-text

* Evidence-based urgency triage with 4 standard tiers

* Specialty routing with match-scored recommendations

* Appointment no-show risk prediction

* Auto-generated clinical intake summaries surfaced in the Doctor Portal

* Pre-filled prescription builder tied to extracted entities

This results in: (a) unstructured appointment reason fields that do not help clinicians prepare; (b) no urgency ordering in queues; (c) generic doctor listings without symptom relevance; (d) no operational no-show risk visibility.

## 2. Users & Goals

| User                  | Primary Goals                                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Patient**           | Describe symptoms in plain English → get triaged → see matched doctors with reason → book in 2 clicks                                                                                      |
| **Doctor**            | See auto-structured intake summary (chief complaint, severity, duration, triage tier, patient history) before the visit → build prescription from pre-filled suggestion → 1-click sign-off |
| **Platform operator** | Reduce no-show waste via risk flags, reduce average intake time per consultation                                                                                                           |

## 3. Functional Requirements (FR)

### 3.1 ML / NLP Engine

* **FR-1 (Entity Extraction):** Given free-text symptom description, extract structured JSON: `{symptoms: [string], severity: 1..10, duration: string, allergies: [string], medications: [string]}`. Uses keyword+regex with optional spaCy fallback if installed.

* **FR-2 (Triage Classification):** Map extracted entities to exactly one of 4 tiers: `Emergency | Urgent | Routine | Follow-up`, per the urgency matrix.

* **FR-3 (Specialty Router):** From extracted symptoms, recommend a primary specialty (`Cardiologist, Dermatologist, General Physician, Neurologist, Orthopedist, Emergency Physician`) and return a match percentage for each candidate.

* **FR-4 (No-Show Prediction):** Predict no-show probability given `{lead_time_days, day_of_week, previous_cancellations, triage_urgency_level}`. Binary high-risk flag at threshold >0.45. Output probability rounded to 2 decimals.

### 3.2 Backend API (integrated into existing FastAPI app)

* **FR-5:** `POST /ml/extract-entities` exposes the entity extractor. Authenticated for patients.

* **FR-6:** `POST /ml/triage` returns `{triage_tier, recommended_specialty, specialty_scores, extracted_entities}`.

* **FR-7:** `POST /ml/predict-noshow` returns `{no_show_probability, is_high_risk}`.

* **FR-8 (Appointment schema extension):** `Appointment` stores `intake_summary` (JSON with FR-1 fields), `triage_tier` (enum), `no_show_risk` (float 0-1), and a computed `urgency_order` used for queue sorting.

* **FR-9 (Enhanced appointment creation):** `POST /appointments` optionally accepts `intake_summary`, `triage_tier`, `no_show_risk` via schema and stores them; on creation auto-computes no-show risk if missing.

* **FR-10 (Doctor routes):** `GET /doctor/appointments` returns appointments with intake summaries attached, sorted by urgency order then time.

* **FR-11 (Prescription builder):** `POST /prescriptions` stores structured prescription: `{diagnosis, medicines: [{name, dosage, frequency, duration_days, instructions}], signed: bool}` linked to appointment.

* **FR-12 (Chat orchestration):** The existing `/agent/patient` flow additionally calls the ML engine and appends triage + specialty + extracted entities to the final summary so the frontend can render them as structured badges and cards without a second network request.

### 3.3 Frontend — Patient Chat UI

* **FR-13:** Chat messages display structured output: `TriageBadge` (color-coded by tier), extracted symptom list with severity, duration line.

* **FR-14:** Doctor list renders as `DoctorRecommendationCard` showing specialty match %, experience, rating; 1-click booking action per card.

* **FR-15:** After patient books, `AppointmentCreate` payload from frontend carries the already-computed intake summary + triage tier + no-show risk to the backend.

### 3.4 Frontend — Doctor Dashboard / Portal

* **FR-16:** `DoctorDashboard` shows an upcoming-appointments queue sorted by triage urgency then time. Each queue entry shows patient name, time, triage badge, no-show risk pill.

* **FR-17:** Clicking a queue entry opens a `ClinicalSummaryCard` with Chief Symptoms, Duration, Reported Severity (1-10), Triage Tier, Specialty Routing, and patient's stored allergies + current medications.

* **FR-18:** `PrescriptionBuilder` is pre-filled with suggestions (diagnosis placeholder, medicine list derived from symptoms/diagnosis). Doctor edits dosage/frequency/duration, then clicks "Sign & Issue Prescription" which persists via FR-11.

## 4. Non-Functional Requirements (NFR)

* **NFR-1 (Offline-safe ML):** NLP/triage/no-show models run synchronously in-process with FastAPI; no external ML service required at runtime. spaCy is optional (graceful keyword+regex fallback) to keep the install lightweight for demo/research.

* **NFR-2 (Latency):** `/ml/*` endpoints respond in <100 ms on commodity hardware (keyword/regex path).

* **NFR-3 (Backward compatibility):** Existing endpoints (`/agent/patient`, `/appointments`, `/auth/*`) remain unchanged in call signature; new fields are optional additions. Frontend pages that do not opt in to new UI continue working exactly as before.

* **NFR-4 (Database-safe):** All schema changes are additive (new columns with nullable defaults). No destructive migrations; SQLAlchemy `create_all` on startup will add columns for new models.

* **NFR-5 (No new runtime dependencies):** XGBoost dependency is replaced with a logistic-regression-inspired heuristic if not installed; numpy is already an indirect dep and is reused. spaCy is optional.

* **NFR-6 (Type safety):** All new frontend components use TypeScript; backend uses Pydantic v2 schemas.

## 5. Constraints, Dependencies, Assumptions

* **Constraint:** Keep a single FastAPI backend (no Node.js proxy layer as in original blueprint) — consistent with existing codebase and simplifies deployment.

* **Dependency:** `numpy` (already available transitively via existing stack); `scikit-learn` and `xgboost` are listed as optional extras for the research-heavy path; default path uses a well-calibrated heuristic sigmoid scoring function.

* **Assumption:** Doctors in the seed data already carry specializations that match the router's vocabulary. Doctor listing filter by specialization (already present in `crud.list_doctors`) is reused.

* **Assumption:** Triage tier display colors: Emergency=red, Urgent=orange, Routine=blue, Follow-up=grey. Match with existing `.alert.error` palette.

## 6. Open Questions (resolved with defaults below)

| Q                                                      | Default resolution                                                                                                                                                                      |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Should spaCy (`en_core_web_sm`) be a required install? | Optional; keyword+regex runs always and produces baseline F1 \~0.81 per paper table; spaCy enriches if available.                                                                       |
| XGBoost install required?                              | No; default heuristic sigmoid matches paper's "Logistic Regression baseline" path and produces AUC proxy.                                                                               |
| Where is the prescription stored?                      | Existing `Prescription` model JSON `medicines` field is repurposed to hold structured `[{name,dosage,frequency,duration_days,instructions}]` plus new `diagnosis` and `signed` columns. |
| Frontend styling approach?                             | Reuse existing CSS classes in `index.css` (.card, .btn, .alert, .doctor-card, .slot-btn) — no new CSS framework.                                                                        |

## 7. Acceptance Criteria (AC)

| ID    | Type   | Criterion                                                                                                                                                                                                                                   |
| ----- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-1  | rule   | `POST /ml/extract-entities` returns JSON with keys `symptoms, severity, duration, allergies, medications` for a sample input like "I have had chest pain for 2 days, severity 8/10".                                                        |
| AC-2  | rule   | `"chest pain"` + severity ≥ 8 → `triage_tier == "Emergency"` from `/ml/triage`.                                                                                                                                                             |
| AC-3  | rule   | `"rash"` symptom → `recommended_specialty == "Dermatologist"` from `/ml/triage`.                                                                                                                                                            |
| AC-4  | rule   | `/ml/predict-noshow` with `{lead_time_days: 14, previous_cancellations: 2, triage_urgency_level: 1}` yields `is_high_risk == true` or `no_show_probability > 0.45`.                                                                         |
| AC-5  | rule   | Appointment model columns `intake_summary` (JSON), `triage_tier`, `no_show_risk` can be written and read back via the API.                                                                                                                  |
| AC-6  | rule   | Doctor appointments endpoint list is sorted: Emergency first, then Urgent, then Routine, then Follow-up, then by time within tier.                                                                                                          |
| AC-7  | rule   | Prescription can be POSTed with structured medicines and linked to an appointment, then retrieved via the appointment's relationship.                                                                                                       |
| AC-8  | rule   | `/agent/patient` final summary contains keys: `{identified_symptoms, symptom_severity_1_10, symptom_duration, triage_tier, recommended_specialty, specialty_match_scores, available_doctors}`.                                              |
| AC-9  | rubric | **Patient chat UI fidelity (0–5, threshold ≥4):** Chat displays triage badge + extracted symptom list as structured visual elements (not raw text). Doctor cards show match percentage and 1-click booking.                                 |
| AC-10 | rubric | **Doctor dashboard fidelity (0–5, threshold ≥4):** Queue shows urgency-sorted cards with badges and no-show risk; Clinical Summary card renders 5 required fields; Prescription builder has pre-filled suggestions and one-click save flow. |
| AC-11 | rule   | Backend starts (`uvicorn backend.main:app --port 8000`) and runs without import errors for all new modules.                                                                                                                                 |
| AC-12 | rule   | Frontend builds (`cd frontend && npm run build`) without TypeScript errors after all changes.                                                                                                                                               |
| AC-13 | rubric | **Research-paper alignment (0–5, threshold ≥4):** Code naming and returned metric fields match the paper's section II vocabulary: E(T) = {S,D,V,A,M}, 4-tier triage, specialty routing, XGBoost-style no-show score, intake card fields.    |

