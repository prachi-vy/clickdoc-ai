import json
import uuid
from datetime import date
from typing import Optional

from sqlalchemy.orm import Session

from backend import crud
from backend.llm import PROMPTS, call_llm_json
from backend.models import AppointmentStatus, DoctorProfile, PatientProfile


def _doctor_to_dict(d: DoctorProfile) -> dict:
    return {
        "id": d.id,
        "legacy_id": d.legacy_id,
        "name": d.name,
        "specialization": d.specialization,
        "city": d.city,
        "experience_years": d.experience_years,
        "rating": d.rating,
        "available_slots": d.available_slots or [],
    }


def _patient_to_dict(p: PatientProfile) -> dict:
    return {
        "id": p.id,
        "legacy_id": p.legacy_id,
        "name": p.name,
        "age": p.age,
        "city": p.city,
        "condition": p.condition,
        "medications": p.medications or [],
        "allergies": p.allergies or [],
        "last_visit": p.last_visit.isoformat() if p.last_visit else None,
    }


def analyze_symptoms(db: Session, patient_input: str) -> dict:
    result = call_llm_json(
        PROMPTS["symptom_analyzer"],
        f"Patient says: {patient_input}",
    )
    return result


def recommend_doctor(
    db: Session, specialization: str, city: Optional[str] = None
) -> dict:
    doctors = crud.list_doctors(db, specialization=specialization, city=city)
    city_match = bool(doctors)
    if not doctors:
        doctors = crud.list_doctors(db, specialization=specialization)
    if not doctors:
        doctors = crud.list_doctors(db, city=city) if city else crud.list_doctors(db)
        city_match = bool(city and doctors)
    payload = [_doctor_to_dict(d) for d in doctors]
    return {
        "specialization": specialization,
        "city": city,
        "city_match": city_match,
        "count": len(payload),
        "doctors": payload,
    }


def suggest_medicines(
    db: Session, symptoms: list, patient_age: Optional[int] = None
) -> dict:
    medicines = crud.list_medicines(db)
    relevant = []
    for med in medicines:
        for symptom in symptoms:
            if any(symptom.lower() in use.lower() for use in (med.used_for or [])):
                if med not in relevant:
                    relevant.append(med)
    if not relevant:
        relevant = [m for m in medicines if m.otc]

    med_payload = [
        {
            "name": m.name,
            "used_for": m.used_for,
            "dosage": m.dosage,
            "otc": m.otc,
        }
        for m in relevant
    ]
    return call_llm_json(
        PROMPTS["medicine_suggester"],
        (
            f"Symptoms: {symptoms}\n"
            f"Patient age: {patient_age or 'unknown'}\n"
            f"Available medicines: {json.dumps(med_payload)}"
        ),
    )


def book_appointment(
    db: Session,
    patient_id: int,
    doctor_id: int,
    reason: str = "AI-booked consultation",
    preferred_date: Optional[str] = None,
    preferred_time: Optional[str] = None,
) -> dict:
    if not preferred_date:
        return {"error": "Choose an appointment date before booking."}
    if not preferred_time:
        return {"error": "Choose an available appointment time before booking."}

    try:
        appt_date = date.fromisoformat(preferred_date)
    except ValueError:
        return {"error": "Appointment date must use YYYY-MM-DD format."}
    if appt_date <= date.today():
        return {"error": "Choose a future appointment date."}

    patient = crud.get_patient_by_id(db, patient_id)
    doctor = crud.get_doctor_by_id(db, doctor_id)
    if not patient or not doctor:
        return {"error": "Patient or doctor not found"}

    slot = preferred_time.strip()
    available_slots = [value.strip() for value in (doctor.available_slots or [])]
    if slot not in available_slots:
        return {
            "error": f"{slot} is not an available time for {doctor.name}.",
            "available_slots": available_slots,
        }

    appt = crud.create_appointment(
        db,
        patient_id=patient_id,
        doctor_id=doctor_id,
        appt_date=appt_date,
        time=slot,
        reason=reason,
        legacy_id=f"AI-{uuid.uuid4().hex[:8].upper()}",
    )

    return {
        "appointment_id": appt.legacy_id or str(appt.id),
        "id": appt.id,
        "patient_name": patient.name,
        "doctor_name": doctor.name,
        "date": appt.date.isoformat(),
        "time": appt.time,
        "status": appt.status.value,
        "instructions": "Arrive 10 minutes early with your ID.",
    }


def generate_patient_note(db: Session, case_summary: str) -> dict:
    return call_llm_json(
        PROMPTS["patient_note_generator"],
        f"Case summary: {case_summary}",
    )


def get_pre_consultation_summary(
    db: Session, patient_id: int, appointment_reason: str
) -> dict:
    patient = crud.get_patient_by_id(db, patient_id)
    if not patient:
        return {"error": f"Patient {patient_id} not found"}
    return call_llm_json(
        PROMPTS["pre_consultation_summary"],
        (
            f"Patient history: {json.dumps(_patient_to_dict(patient))}\n"
            f"Today's appointment reason: {appointment_reason}"
        ),
    )


def check_prescription_safety(
    db: Session, current_medications: list, new_treatment_need: str
) -> dict:
    medicines = crud.list_medicines(db)
    med_payload = [
        {"name": m.name, "used_for": m.used_for, "requires_prescription": m.requires_prescription}
        for m in medicines
    ]
    return call_llm_json(
        PROMPTS["prescription_helper"],
        (
            f"Patient's current medications: {current_medications}\n"
            f"New treatment needed for: {new_treatment_need}\n"
            f"Available medicines in system: {json.dumps(med_payload)}"
        ),
    )


def get_appointment_insights(db: Session, doctor_id: int) -> dict:
    today = date.today()
    appts = crud.list_appointments_for_doctor(db, doctor_id, on_date=today)

    if not appts:
        return {
            "total_appointments": 0,
            "message": "No appointments scheduled for today.",
            "flagged_patients": [],
            "appointments": [],
        }

    enriched = []
    flagged = []
    for appt in appts:
        patient = appt.patient
        info = {
            "appointment_id": appt.id,
            "time": appt.time,
            "status": appt.status.value,
            "reason": appt.reason,
            "patient": _patient_to_dict(patient),
        }
        enriched.append(info)
        chronic = patient.condition in ["Heart Disease", "Hypertension", "Diabetes"]
        multi_meds = len(patient.medications or []) > 2
        if chronic or multi_meds:
            flagged.append(
                {
                    "patient_name": patient.name,
                    "condition": patient.condition,
                    "flag_reason": (
                        "Multiple medications — review interactions"
                        if multi_meds
                        else "Chronic condition — careful monitoring needed"
                    ),
                }
            )

    return {
        "total_appointments": len(appts),
        "confirmed": sum(1 for a in appts if a.status == AppointmentStatus.confirmed),
        "pending": sum(1 for a in appts if a.status == AppointmentStatus.pending),
        "flagged_patients": flagged,
        "appointments": enriched,
    }


def generate_earnings_report(db: Session, doctor_id: int) -> dict:
    history = crud.get_service_records(db, doctor_id)
    if not history:
        return {"error": "No service history found for this doctor."}
    payload = [
        {
            "service": h.service,
            "date": h.date.isoformat(),
            "amount_inr": h.amount_inr,
            "status": h.status,
            "rating": h.rating,
        }
        for h in history
    ]
    return call_llm_json(
        PROMPTS["earnings_report"],
        f"Service history records: {json.dumps(payload)}",
    )
