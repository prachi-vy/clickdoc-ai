import json
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Optional

from sqlalchemy.orm import Session

from backend.auth import DEMO_PASSWORD, hash_password
from backend.models import (
    AgentSession,
    Appointment,
    AppointmentStatus,
    DoctorProfile,
    Medicine,
    PatientProfile,
    Prescription,
    ServiceRecord,
    User,
    UserRole,
)

DATA_PATH = Path(__file__).resolve().parent.parent / "data.json"


def get_user_by_email(db: Session, email: str) -> Optional[User]:
    return db.query(User).filter(User.email == email).first()


def create_user_with_profile(db: Session, email: str, password: str, role: UserRole, **kwargs) -> User:
    if get_user_by_email(db, email):
        raise ValueError("Email already registered")

    user = User(email=email, hashed_password=hash_password(password), role=role)
    db.add(user)
    db.flush()

    if role == UserRole.patient:
        profile = PatientProfile(
            user_id=user.id,
            name=kwargs.get("name", "Patient"),
            age=kwargs.get("age"),
            city=kwargs.get("city"),
            medications=[],
            allergies=[],
        )
        db.add(profile)
    else:
        profile = DoctorProfile(
            user_id=user.id,
            name=kwargs.get("name", "Doctor"),
            specialization=kwargs.get("specialization") or "General Physician",
            city=kwargs.get("city") or "Delhi",
            experience_years=kwargs.get("experience_years", 5),
            rating=kwargs.get("rating", 4.5),
            available_slots=kwargs.get("available_slots") or ["10:00 AM", "02:00 PM"],
        )
        db.add(profile)

    db.commit()
    db.refresh(user)
    return user


def list_doctors(db: Session, specialization: Optional[str] = None, city: Optional[str] = None):
    q = db.query(DoctorProfile)
    if specialization:
        q = q.filter(DoctorProfile.specialization.ilike(f"%{specialization}%"))
    if city:
        q = q.filter(DoctorProfile.city.ilike(f"%{city}%"))
    return q.order_by(DoctorProfile.rating.desc(), DoctorProfile.experience_years.desc()).all()


def list_medicines(db: Session):
    return db.query(Medicine).all()


def get_patient_by_id(db: Session, patient_id: int) -> Optional[PatientProfile]:
    return db.get(PatientProfile, patient_id)


def get_doctor_by_id(db: Session, doctor_id: int) -> Optional[DoctorProfile]:
    return db.get(DoctorProfile, doctor_id)


def get_doctor_by_legacy_id(db: Session, legacy_id: str) -> Optional[DoctorProfile]:
    return db.query(DoctorProfile).filter(DoctorProfile.legacy_id == legacy_id).first()


def update_patient_profile(db: Session, patient: PatientProfile, data: dict) -> PatientProfile:
    for key, value in data.items():
        if value is not None and hasattr(patient, key):
            setattr(patient, key, value)
    db.commit()
    db.refresh(patient)
    return patient


def update_doctor_slots(db: Session, doctor: DoctorProfile, slots: list[str]) -> DoctorProfile:
    doctor.available_slots = slots
    db.commit()
    db.refresh(doctor)
    return doctor


def create_appointment(
    db: Session,
    patient_id: int,
    doctor_id: int,
    appt_date: date,
    time: str,
    reason: str = "Consultation",
    clinical_note: Optional[dict] = None,
    legacy_id: Optional[str] = None,
) -> Appointment:
    appt = Appointment(
        legacy_id=legacy_id or f"A{uuid.uuid4().hex[:6].upper()}",
        patient_id=patient_id,
        doctor_id=doctor_id,
        date=appt_date,
        time=time,
        reason=reason,
        status=AppointmentStatus.confirmed,
        clinical_note=clinical_note,
    )
    db.add(appt)
    db.commit()
    db.refresh(appt)
    return appt


def list_appointments_for_patient(db: Session, patient_id: int):
    return (
        db.query(Appointment)
        .filter(Appointment.patient_id == patient_id)
        .order_by(Appointment.date.desc())
        .all()
    )


def list_appointments_for_doctor(db: Session, doctor_id: int, on_date: Optional[date] = None):
    q = db.query(Appointment).filter(Appointment.doctor_id == doctor_id)
    if on_date:
        q = q.filter(Appointment.date == on_date)
    return q.order_by(Appointment.time).all()


def update_appointment(db: Session, appt: Appointment, data: dict) -> Appointment:
    for key, value in data.items():
        if value is not None and hasattr(appt, key):
            setattr(appt, key, value)
    db.commit()
    db.refresh(appt)
    return appt


def cancel_appointment(db: Session, appt: Appointment) -> Appointment:
    appt.status = AppointmentStatus.cancelled
    db.commit()
    db.refresh(appt)
    return appt


def get_appointment(db: Session, appointment_id: int) -> Optional[Appointment]:
    return db.get(Appointment, appointment_id)


def get_service_records(db: Session, doctor_id: int):
    return db.query(ServiceRecord).filter(ServiceRecord.doctor_id == doctor_id).all()


def get_or_create_agent_session(
    db: Session, user_id: int, session_uuid: Optional[str] = None, mode: str = "patient"
) -> AgentSession:
    if session_uuid:
        existing = db.query(AgentSession).filter(AgentSession.session_uuid == session_uuid).first()
        if existing:
            if existing.user_id != user_id:
                raise PermissionError("Session belongs to another user")
            return existing

    session = AgentSession(
        session_uuid=session_uuid or str(uuid.uuid4()),
        user_id=user_id,
        mode=mode,
        messages=[],
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def append_session_messages(db: Session, session: AgentSession, new_messages: list):
    session.messages = (session.messages or []) + new_messages
    session.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(session)
    return session


def ensure_catalog_from_json(db: Session) -> None:
    with open(DATA_PATH) as f:
        data = json.load(f)

    existing_docs = {d.legacy_id for d in db.query(DoctorProfile).all() if d.legacy_id}
    added = False
    for doc in data["doctors"]:
        if doc["id"] in existing_docs:
            continue
        db.add(
            DoctorProfile(
                legacy_id=doc["id"],
                name=doc["name"],
                specialization=doc["specialization"],
                city=doc["city"],
                experience_years=doc.get("experience_years", 0),
                rating=doc.get("rating", 4.5),
                available_slots=doc.get("available_slots", []),
            )
        )
        added = True

    existing_meds = {m.legacy_id for m in db.query(Medicine).all() if m.legacy_id}
    for med in data["medicines"]:
        if med["id"] in existing_meds:
            continue
        db.add(
            Medicine(
                legacy_id=med["id"],
                name=med["name"],
                used_for=med["used_for"],
                dosage=med.get("dosage", ""),
                price_inr=med.get("price_inr", 0),
                otc=med.get("otc", True),
                requires_prescription=med.get("requires_prescription", False),
            )
        )
        added = True

    if added:
        db.commit()


def seed_database(db: Session) -> None:
    if db.query(User).count() > 0:
        ensure_catalog_from_json(db)
        return

    with open(DATA_PATH) as f:
        data = json.load(f)

    doctor_id_map: dict[str, int] = {}
    patient_id_map: dict[str, int] = {}

    for med in data["medicines"]:
        db.add(
            Medicine(
                legacy_id=med["id"],
                name=med["name"],
                used_for=med["used_for"],
                dosage=med.get("dosage", ""),
                price_inr=med.get("price_inr", 0),
                otc=med.get("otc", True),
                requires_prescription=med.get("requires_prescription", False),
            )
        )

    for doc in data["doctors"]:
        doctor = DoctorProfile(
            legacy_id=doc["id"],
            name=doc["name"],
            specialization=doc["specialization"],
            city=doc["city"],
            experience_years=doc.get("experience_years", 0),
            rating=doc.get("rating", 4.5),
            available_slots=doc.get("available_slots", []),
        )
        db.add(doctor)
        db.flush()
        doctor_id_map[doc["id"]] = doctor.id

    for pat in data["patients"]:
        assigned = doctor_id_map.get(pat.get("assigned_doctor"))
        patient = PatientProfile(
            legacy_id=pat["id"],
            user_id=None,
            name=pat["name"],
            age=pat.get("age"),
            city=pat.get("city"),
            condition=pat.get("condition"),
            last_visit=date.fromisoformat(pat["last_visit"]) if pat.get("last_visit") else None,
            medications=pat.get("medications", []),
            allergies=pat.get("allergies", []),
            assigned_doctor_id=assigned,
        )
        db.add(patient)
        db.flush()
        patient_id_map[pat["id"]] = patient.id

    for appt in data["appointments"]:
        db.add(
            Appointment(
                legacy_id=appt["id"],
                patient_id=patient_id_map[appt["patient_id"]],
                doctor_id=doctor_id_map[appt["doctor_id"]],
                date=date.fromisoformat(appt["date"]),
                time=appt["time"],
                status=AppointmentStatus(appt["status"]),
                reason=appt.get("reason", "Consultation"),
            )
        )

    for rec in data.get("service_history", []):
        db.add(
            ServiceRecord(
                doctor_id=doctor_id_map[rec["doctor_id"]],
                patient_id=patient_id_map.get(rec.get("patient_id")),
                service=rec["service"],
                date=date.fromisoformat(rec["date"]),
                amount_inr=rec["amount_inr"],
                status=rec.get("status", "Completed"),
                rating=rec.get("rating"),
            )
        )

    # Demo accounts linked to seeded profiles
    patient_user = User(
        email="patient@clickdoc.demo",
        hashed_password=hash_password(DEMO_PASSWORD),
        role=UserRole.patient,
    )
    doctor_user = User(
        email="doctor@clickdoc.demo",
        hashed_password=hash_password(DEMO_PASSWORD),
        role=UserRole.doctor,
    )
    db.add(patient_user)
    db.add(doctor_user)
    db.flush()

    demo_patient = db.query(PatientProfile).filter(PatientProfile.legacy_id == "P001").first()
    if demo_patient:
        demo_patient.user_id = patient_user.id
        demo_patient.name = "Demo Patient"
        demo_patient.city = "Delhi"

    demo_doctor = db.query(DoctorProfile).filter(DoctorProfile.legacy_id == "D002").first()
    if demo_doctor:
        demo_doctor.user_id = doctor_user.id

    db.commit()
