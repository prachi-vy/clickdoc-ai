"""
ClickDoc FastAPI Backend
Run: uvicorn backend.main:app --reload
Docs: http://localhost:8000/docs
"""

import asyncio
import json
import logging
import queue
import threading
from contextlib import asynccontextmanager
from datetime import date
from typing import Any, Optional

import yaml
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend import agent, crud
from backend.auth import (
    create_access_token,
    get_current_user,
    get_doctor_profile,
    get_patient_profile,
    require_role,
    verify_password,
)
from backend.config import settings
from backend.database import Base, engine, get_db
from backend.health_routes import router as health_router
from backend.healthcare import reconcile_reminder_doses
from backend.llm import PROMPTS, reload_prompts, resolve_provider
from backend.models import Appointment, AppointmentStatus, TriageTier, User, UserRole
from backend.nlp_engine import extract_entities
from backend.noshow_model import HIGH_RISK_THRESHOLD, predict_noshow
from backend.schemas import (
    AppointmentCreate,
    AppointmentOut,
    AppointmentUpdate,
    DoctorAgentRequest,
    DoctorOut,
    DoctorSlotsUpdate,
    PatientAgentRequest,
    PatientOut,
    PatientProfileUpdate,
    PrescriptionCreate,
    PrescriptionOut,
    Token,
    UpdatePromptRequest,
    UserLogin,
    UserOut,
    UserRegister,
)
from backend.specialty_router import (
    match_percentage,
    match_specialties,
    recommend_specialty,
)
from backend.triage_classifier import URGENCY_LEVEL, classify_triage

logger = logging.getLogger(__name__)
async def _run_reminder_scheduler() -> None:
    from backend.database import SessionLocal

    while True:
        await asyncio.sleep(max(10, settings.reminder_scheduler_interval_seconds))
        db = SessionLocal()
        try:
            reconcile_reminder_doses(db)
        except Exception:
            logger.exception("Reminder dose reconciliation failed")
        finally:
            db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    if str(engine.url).startswith("sqlite"):
        with engine.begin() as connection:
            columns = connection.exec_driver_sql("PRAGMA table_info(appointments)").fetchall()
            if "consultation_type" not in {column[1] for column in columns}:
                connection.exec_driver_sql("ALTER TABLE appointments ADD COLUMN consultation_type VARCHAR(20) NOT NULL DEFAULT 'Clinic'")
    from backend.database import SessionLocal

    db = SessionLocal()
    try:
        crud.seed_database(db)
    finally:
        db.close()
    scheduler_task = asyncio.create_task(_run_reminder_scheduler())
    try:
        yield
    finally:
        scheduler_task.cancel()
        try:
            await scheduler_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="ClickDoc AI Agent API",
    description="Full-stack AI healthcare platform with agentic workflows",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(health_router)


def _appointment_out(appt: Appointment) -> AppointmentOut:
    return AppointmentOut(
        id=appt.id,
        legacy_id=appt.legacy_id,
        patient_id=appt.patient_id,
        doctor_id=appt.doctor_id,
        patient_name=appt.patient.name if appt.patient else None,
        doctor_name=appt.doctor.name if appt.doctor else None,
        date=appt.date,
        time=appt.time,
        status=appt.status,
        reason=appt.reason,
        clinical_note=appt.clinical_note,
        intake_summary=appt.intake_summary,
        triage_tier=appt.triage_tier,
        no_show_risk=appt.no_show_risk,
        consultation_type=appt.consultation_type,
    )


# ── ML pipeline helper ─────────────────────────────────────────


class _MlChatPayload(BaseModel):
    message: str


class _MlNoShowPayload(BaseModel):
    lead_time_days: int
    day_of_week: int = 0
    previous_cancellations: int = 0
    triage_urgency_level: int = 2


def run_ml_pipeline(message: str) -> dict[str, Any]:
    entities = extract_entities(message)
    triage: str = classify_triage(entities["symptoms"], entities["severity"], entities["duration"])
    specialty_scores = match_specialties(entities["symptoms"])
    specialty = recommend_specialty(entities["symptoms"], triage)
    urgency_level = URGENCY_LEVEL.get(triage, 2)
    return {
        "extracted_entities": entities,
        "identified_symptoms": entities["symptoms"],
        "symptom_severity_1_10": entities["severity"],
        "symptom_duration": entities["duration"],
        "known_allergies": entities["allergies"],
        "current_medications": entities["medications"],
        "triage_tier": triage,
        "triage_urgency_level": urgency_level,
        "recommended_specialty": specialty,
        "specialty_match_scores": {
            k: match_percentage(specialty_scores, k) for k in specialty_scores
        },
    }


# ── Health ────────────────────────────────────────────────────

@app.get("/")
def root():
    return {
        "status": "ClickDoc AI Agent is running",
        "version": "2.0.0",
        "docs": "/docs",
        "llm_provider": resolve_provider(),
        "demo_accounts": {
            "patient": "patient@clickdoc.demo / demo1234",
            "doctor": "doctor@clickdoc.demo / demo1234",
        },
    }


# ── Auth ──────────────────────────────────────────────────────

@app.post("/auth/register", response_model=Token)
def register(req: UserRegister, db: Session = Depends(get_db)):
    try:
        user = crud.create_user_with_profile(
            db,
            email=req.email,
            password=req.password,
            role=req.role,
            name=req.name,
            city=req.city,
            age=req.age,
            specialization=req.specialization,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    profile_id = None
    name = req.name
    if user.role == UserRole.patient and user.patient_profile:
        profile_id = user.patient_profile.id
    elif user.role == UserRole.doctor and user.doctor_profile:
        profile_id = user.doctor_profile.id
        name = user.doctor_profile.name

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return Token(
        access_token=token,
        role=user.role,
        user_id=user.id,
        profile_id=profile_id,
        name=name,
    )


@app.post("/auth/login", response_model=Token)
def login(req: UserLogin, db: Session = Depends(get_db)):
    user = crud.get_user_by_email(db, req.email)
    if not user or not verify_password(req.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    profile_id = None
    name = req.email
    if user.role == UserRole.patient and user.patient_profile:
        profile_id = user.patient_profile.id
        name = user.patient_profile.name
    elif user.role == UserRole.doctor and user.doctor_profile:
        profile_id = user.doctor_profile.id
        name = user.doctor_profile.name

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return Token(
        access_token=token,
        role=user.role,
        user_id=user.id,
        profile_id=profile_id,
        name=name,
    )


@app.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile_id = None
    name = user.email
    city = None
    if user.role == UserRole.patient and user.patient_profile:
        profile_id = user.patient_profile.id
        name = user.patient_profile.name
        city = user.patient_profile.city
    elif user.role == UserRole.doctor and user.doctor_profile:
        profile_id = user.doctor_profile.id
        name = user.doctor_profile.name
        city = user.doctor_profile.city
    return UserOut(
        id=user.id,
        email=user.email,
        role=user.role,
        name=name,
        profile_id=profile_id,
        city=city,
    )


# ── Profiles & data ─────────────────────────────────────────

@app.get("/doctors", response_model=list[DoctorOut])
def list_doctors(
    specialization: Optional[str] = None,
    city: Optional[str] = None,
    db: Session = Depends(get_db),
):
    return crud.list_doctors(db, specialization, city)


@app.get("/patients/me", response_model=PatientOut)
def my_patient_profile(
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    return get_patient_profile(user, db)


@app.patch("/patients/me", response_model=PatientOut)
def update_my_profile(
    req: PatientProfileUpdate,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    return crud.update_patient_profile(db, patient, req.model_dump(exclude_unset=True))


@app.patch("/doctors/me/slots", response_model=DoctorOut)
def update_my_slots(
    req: DoctorSlotsUpdate,
    user: User = Depends(require_role(UserRole.doctor)),
    db: Session = Depends(get_db),
):
    doctor = get_doctor_profile(user, db)
    return crud.update_doctor_slots(db, doctor, req.available_slots)


@app.get("/medicines")
def list_medicines(db: Session = Depends(get_db)):
    meds = crud.list_medicines(db)
    return [
        {
            "id": m.id,
            "name": m.name,
            "used_for": m.used_for,
            "dosage": m.dosage,
            "price_inr": m.price_inr,
            "otc": m.otc,
            "requires_prescription": m.requires_prescription,
        }
        for m in meds
    ]


# ── Appointments CRUD ─────────────────────────────────────────

@app.get("/appointments/me", response_model=list[AppointmentOut])
def my_appointments(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role == UserRole.patient:
        patient = get_patient_profile(user, db)
        appts = crud.list_appointments_for_patient(db, patient.id)
    else:
        doctor = get_doctor_profile(user, db)
        appts = crud.list_appointments_for_doctor(db, doctor.id)
    return [_appointment_out(a) for a in appts]


@app.post("/appointments", response_model=AppointmentOut)
def create_appointment(
    req: AppointmentCreate,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    appt = crud.create_appointment(
        db,
        patient_id=patient.id,
        doctor_id=req.doctor_id,
        appt_date=req.date,
        time=req.time,
        reason=req.reason,
        consultation_type=req.consultation_type,
        intake_summary=req.intake_summary,
        triage_tier=req.triage_tier,
        no_show_risk=req.no_show_risk,
    )
    return _appointment_out(appt)


@app.patch("/appointments/{appointment_id}", response_model=AppointmentOut)
def reschedule_appointment(
    appointment_id: int,
    req: AppointmentUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = crud.get_appointment(db, appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")

    if user.role == UserRole.patient:
        patient = get_patient_profile(user, db)
        if appt.patient_id != patient.id:
            raise HTTPException(status_code=403, detail="Not your appointment")
    else:
        doctor = get_doctor_profile(user, db)
        if appt.doctor_id != doctor.id:
            raise HTTPException(status_code=403, detail="Not your appointment")

    updated = crud.update_appointment(db, appt, req.model_dump(exclude_unset=True))
    return _appointment_out(updated)


@app.delete("/appointments/{appointment_id}", response_model=AppointmentOut)
def cancel_appointment(
    appointment_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = crud.get_appointment(db, appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")

    if user.role == UserRole.patient:
        patient = get_patient_profile(user, db)
        if appt.patient_id != patient.id:
            raise HTTPException(status_code=403, detail="Not your appointment")

    cancelled = crud.cancel_appointment(db, appt)
    return _appointment_out(cancelled)


# ── ML / NLP endpoints ─────────────────────────────────────────


@app.post("/ml/extract-entities")
def ml_extract_entities(
    payload: _MlChatPayload,
    user: User = Depends(require_role(UserRole.patient)),
):
    entities = extract_entities(payload.message)
    return entities


@app.post("/ml/triage")
def ml_triage_and_route(
    payload: _MlChatPayload,
    user: User = Depends(require_role(UserRole.patient)),
):
    return run_ml_pipeline(payload.message)


@app.post("/ml/predict-noshow")
def ml_predict_noshow(
    payload: _MlNoShowPayload,
    user: User = Depends(get_current_user),
):
    return predict_noshow(
        lead_time_days=payload.lead_time_days,
        day_of_week=payload.day_of_week,
        previous_cancellations=payload.previous_cancellations,
        triage_urgency_level=payload.triage_urgency_level,
    )


# ── Agent endpoints ───────────────────────────────────────────

def _run_patient_agent_sync(user_id: int, req: PatientAgentRequest, event_q: queue.Queue):
    from backend.database import SessionLocal

    db = SessionLocal()
    try:
        user = db.get(User, user_id)
        if not user:
            event_q.put({"type": "error", "message": "User not found"})
            return
        patient = get_patient_profile(user, db)
        session = crud.get_or_create_agent_session(db, user.id, req.session_id, "patient")

        def on_event(event: dict):
            event_q.put(event)

        result = agent.run_patient_agent(
            db=db,
            user_message=req.message,
            patient_id=patient.id,
            patient_name=patient.name,
            conversation=session.messages or [],
            city=req.city or patient.city,
            on_event=on_event,
        )
        crud.append_session_messages(db, session, result["messages"])
        event_q.put(
            {
                "type": "done",
                "result": {
                    "session_id": session.session_uuid,
                    "steps": result["steps"],
                    "final_summary": result["final_summary"],
                    "assistant_message": result["assistant_message"],
                },
            }
        )
    except Exception as exc:
        event_q.put({"type": "error", "message": str(exc)})
    finally:
        db.close()
        event_q.put(None)


@app.post("/agent/patient")
def patient_agent(
    req: PatientAgentRequest,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    patient = get_patient_profile(user, db)
    session = crud.get_or_create_agent_session(db, user.id, req.session_id, "patient")
    result = agent.run_patient_agent(
        db=db,
        user_message=req.message,
        patient_id=patient.id,
        patient_name=patient.name,
        conversation=session.messages or [],
        city=req.city or patient.city,
    )
    crud.append_session_messages(db, session, result["messages"])
    return {
        "session_id": session.session_uuid,
        "mode": "patient",
        "steps": result["steps"],
        "final_summary": result["final_summary"],
        "assistant_message": result["assistant_message"],
    }


@app.post("/agent/patient/stream")
def patient_agent_stream(
    req: PatientAgentRequest,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    event_q: queue.Queue = queue.Queue()

    def generate():
        worker = threading.Thread(
            target=_run_patient_agent_sync,
            args=(user.id, req, event_q),
            daemon=True,
        )
        worker.start()
        while True:
            event = event_q.get()
            if event is None:
                break
            yield f"data: {json.dumps(event)}\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")


@app.post("/agent/doctor")
def doctor_agent(
    req: DoctorAgentRequest,
    user: User = Depends(require_role(UserRole.doctor)),
    db: Session = Depends(get_db),
):
    doctor = get_doctor_profile(user, db)
    message = f"Run action: {req.action}"
    result = agent.run_doctor_agent(
        db=db,
        action=req.action,
        doctor_id=doctor.id,
        user_message=message,
        conversation=[],
        patient_id=req.patient_id,
        reason=req.reason,
        current_medications=req.current_medications or [],
        treatment_need=req.treatment_need or "",
    )
    return {
        "mode": "doctor",
        "action": req.action,
        "steps": result["steps"],
        "final_summary": result["final_summary"],
        "assistant_message": result["assistant_message"],
    }


# ── Doctor workflow endpoints ──────────────────────────────────


@app.get("/doctor/appointments")
def doctor_appointments_with_intake(
    on: Optional[date] = None,
    user: User = Depends(require_role(UserRole.doctor)),
    db: Session = Depends(get_db),
):
    doctor = get_doctor_profile(user, db)
    appts = crud.list_appointments_for_doctor(
        db, doctor.id, on_date=on, sort_by_urgency=True
    )
    out_list = []
    for appt in appts:
        base = _appointment_out(appt).model_dump()
        patient = appt.patient
        base["patient_profile"] = {
            "id": patient.id if patient else None,
            "name": patient.name if patient else None,
            "age": patient.age if patient else None,
            "city": patient.city if patient else None,
            "condition": patient.condition if patient else None,
            "last_visit": patient.last_visit.isoformat() if patient and patient.last_visit else None,
            "medications": patient.medications if patient else [],
            "allergies": patient.allergies if patient else [],
        }
        out_list.append(base)
    return out_list


@app.post("/prescriptions", response_model=PrescriptionOut)
def create_prescription(
    req: PrescriptionCreate,
    user: User = Depends(require_role(UserRole.doctor)),
    db: Session = Depends(get_db),
):
    appt = crud.get_appointment(db, req.appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    doctor = get_doctor_profile(user, db)
    if appt.doctor_id != doctor.id:
        raise HTTPException(status_code=403, detail="Not your appointment")
    try:
        rx = crud.create_prescription(
            db,
            appointment_id=req.appointment_id,
            diagnosis=req.diagnosis,
            medicines=[m.model_dump() for m in req.medicines],
            notes=req.notes,
            signed=req.signed,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return rx


@app.get("/prescriptions/appointment/{appointment_id}", response_model=list[PrescriptionOut])
def get_appointment_prescriptions(
    appointment_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = crud.get_appointment(db, appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if user.role == UserRole.patient:
        patient = get_patient_profile(user, db)
        if appt.patient_id != patient.id:
            raise HTTPException(status_code=403, detail="Not your appointment")
    else:
        doctor = get_doctor_profile(user, db)
        if appt.doctor_id != doctor.id:
            raise HTTPException(status_code=403, detail="Not your appointment")
    return crud.list_prescriptions_for_appointment(db, appointment_id)


# ── Prompt management ───────────────────────────────────────────

@app.get("/prompts")
def get_prompts():
    return PROMPTS


@app.put("/prompts")
def update_prompt(req: UpdatePromptRequest):
    with open("prompts.yaml", "r") as f:
        prompts = yaml.safe_load(f)
    if req.prompt_key not in prompts:
        raise HTTPException(
            status_code=404,
            detail=f"Unknown prompt key. Available: {list(prompts.keys())}",
        )
    prompts[req.prompt_key] = req.new_prompt
    with open("prompts.yaml", "w") as f:
        yaml.dump(prompts, f, default_flow_style=False, allow_unicode=True)
    reload_prompts()
    return {"status": "updated", "key": req.prompt_key}
