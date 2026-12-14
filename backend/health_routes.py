import re
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.auth import get_patient_profile, require_role
from backend.database import get_db
from backend.healthcare import (
    ensure_reminder_doses_for_date,
    serialize_dose,
    serialize_reminder,
    utc_now_naive,
)
from backend.models import (
    Appointment,
    AppointmentStatus,
    HealthMetric,
    MedicalRecord,
    MedicineOrder,
    MedicineReminder,
    PatientProfile,
    Prescription,
    ReminderDose,
    ReminderPreference,
    User,
    UserRole,
)
from backend.schemas import (
    HealthMetricCreate,
    HealthMetricUpdate,
    MedicineOrderCreate,
    MedicineReminderCreate,
    MedicineReminderUpdate,
    MedicalRecordOut,
    ReminderAction,
    ReminderPreferenceUpdate,
    PrescriptionOut,
)

router = APIRouter()
MEDICAL_RECORDS_DIR = Path(__file__).resolve().parent / "private_uploads"
MAX_MEDICAL_RECORD_BYTES = 10 * 1024 * 1024
ALLOWED_MEDICAL_RECORDS = {
    ".pdf": ("application/pdf", lambda data: data.startswith(b"%PDF-")),
    ".jpg": ("image/jpeg", lambda data: data.startswith(b"\xff\xd8\xff")),
    ".jpeg": ("image/jpeg", lambda data: data.startswith(b"\xff\xd8\xff")),
    ".png": ("image/png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
}
_TIME_PATTERN = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")
_FREQUENCY_COUNTS = {"once_daily": 1, "twice_daily": 2, "three_daily": 3}


def _is_local_medicine_image(path: str) -> bool:
    return (
        path.startswith("/images/")
        and ".." not in path.split("/")
        and Path(path).suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".svg"}
    )


def _metric_out(metric: HealthMetric) -> dict:
    bmi = None
    if metric.weight_kg and metric.height_cm:
        height_m = metric.height_cm / 100
        bmi = round(metric.weight_kg / (height_m * height_m), 1)
    return {
        "id": metric.id,
        "weight_kg": metric.weight_kg,
        "height_cm": metric.height_cm,
        "systolic_bp": metric.systolic_bp,
        "diastolic_bp": metric.diastolic_bp,
        "glucose_mg_dl": metric.glucose_mg_dl,
        "bmi": bmi,
        "measured_at": metric.measured_at.isoformat(),
    }


def _order_out(order: MedicineOrder) -> dict:
    return {
        "id": order.id,
        "items": order.items,
        "item_count": sum(item["quantity"] for item in order.items),
        "amount_inr": order.amount_inr,
        "status": order.status,
        "created_at": order.created_at.isoformat(),
    }


def _owned_reminder(db: Session, reminder_id: int, patient_id: int) -> MedicineReminder:
    reminder = (
        db.query(MedicineReminder)
        .filter(
            MedicineReminder.id == reminder_id,
            MedicineReminder.patient_id == patient_id,
        )
        .first()
    )
    if not reminder:
        raise HTTPException(status_code=404, detail="Medicine reminder not found")
    return reminder


def _validate_reminder(data: MedicineReminderCreate) -> None:
    expected_count = _FREQUENCY_COUNTS.get(data.frequency)
    if expected_count is not None and len(data.schedule_times) != expected_count:
        raise HTTPException(
            status_code=422,
            detail=f"{data.frequency.replace('_', ' ')} requires exactly {expected_count} reminder time(s)",
        )
    if any(not _TIME_PATTERN.fullmatch(value) for value in data.schedule_times):
        raise HTTPException(status_code=422, detail="Reminder times must use HH:MM (24-hour) format")
    if len(set(data.schedule_times)) != len(data.schedule_times):
        raise HTTPException(status_code=422, detail="Reminder times must be unique")
    if data.end_date and data.end_date < data.start_date:
        raise HTTPException(status_code=422, detail="End date cannot be before start date")
    try:
        ZoneInfo(data.timezone)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=422, detail="Unknown timezone") from exc
    if data.medicine_image and not _is_local_medicine_image(data.medicine_image):
        raise HTTPException(status_code=422, detail="Medicine images must use a local /images/ path")


def _materialize_patient_schedule(
    db: Session, patient: PatientProfile, first_day: date, last_day: date
) -> None:
    now = utc_now_naive()
    reminders = (
        db.query(MedicineReminder)
        .filter(
            MedicineReminder.patient_id == patient.id,
            MedicineReminder.status == "active",
        )
        .all()
    )
    for reminder in reminders:
        zone = ZoneInfo(reminder.timezone)
        local_today = now.replace(tzinfo=timezone.utc).astimezone(zone).date()
        start = max(reminder.start_date, first_day)
        end = min(reminder.end_date or local_today, local_today, last_day)
        day = start
        while day <= end:
            ensure_reminder_doses_for_date(db, reminder, day)
            day += timedelta(days=1)
        if reminder.end_date and reminder.end_date < local_today:
            reminder.status = "completed"
    db.commit()

    overdue = (
        db.query(ReminderDose)
        .join(MedicineReminder)
        .filter(
            MedicineReminder.patient_id == patient.id,
            MedicineReminder.status.in_(("active", "completed")),
            ReminderDose.status == "upcoming",
        )
        .all()
    )
    for dose in overdue:
        if (dose.snoozed_until or dose.scheduled_at) + timedelta(hours=2) <= now:
            dose.status = "missed"
    db.commit()


@router.get("/health/dashboard")
def health_dashboard(
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    today = date.today()
    appointments = (
        db.query(Appointment)
        .filter(Appointment.patient_id == patient.id)
        .order_by(Appointment.date, Appointment.time)
        .all()
    )
    upcoming = [
        item
        for item in appointments
        if item.date >= today
        and item.status not in (AppointmentStatus.cancelled, AppointmentStatus.completed)
    ]
    reminders = (
        db.query(MedicineReminder)
        .filter(
            MedicineReminder.patient_id == patient.id,
            MedicineReminder.status == "active",
            (MedicineReminder.end_date.is_(None)) | (MedicineReminder.end_date >= today),
        )
        .all()
    )
    orders = (
        db.query(MedicineOrder)
        .filter(MedicineOrder.patient_id == patient.id)
        .order_by(MedicineOrder.created_at.desc())
        .all()
    )
    records = (
        db.query(MedicalRecord)
        .filter(MedicalRecord.patient_id == patient.id)
        .order_by(MedicalRecord.uploaded_at.desc())
        .limit(5)
        .all()
    )
    latest_metric = (
        db.query(HealthMetric)
        .filter(HealthMetric.patient_id == patient.id)
        .order_by(HealthMetric.measured_at.desc())
        .first()
    )
    return {
        "profile": {
            "name": patient.name,
            "age": patient.age,
            "city": patient.city,
            "condition": patient.condition,
        },
        "summary": {
            "upcoming_appointments": len(upcoming),
            "completed_appointments": sum(
                item.status == AppointmentStatus.completed for item in appointments
            ),
            "active_reminders": len(reminders),
            "medicine_orders": len(orders),
        },
        "upcoming_appointments": [
            {
                "id": item.id,
                "doctor_name": item.doctor.name if item.doctor else "Doctor",
                "specialization": item.doctor.specialization if item.doctor else "",
                "date": item.date.isoformat(),
                "time": item.time,
                "status": item.status.value,
                "appointment_type": "Consultation type not recorded",
            }
            for item in upcoming[:5]
        ],
        "recent_records": [MedicalRecordOut.model_validate(item).model_dump() for item in records],
        "recent_orders": [_order_out(item) for item in orders[:5]],
        "latest_metric": _metric_out(latest_metric) if latest_metric else None,
    }


@router.get("/medical-records", response_model=list[MedicalRecordOut])
def list_medical_records(
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    return (
        db.query(MedicalRecord)
        .filter(MedicalRecord.patient_id == patient.id)
        .order_by(MedicalRecord.uploaded_at.desc())
        .all()
    )


@router.post("/medical-records", response_model=MedicalRecordOut, status_code=201)
async def upload_medical_record(
    record_type: str = Form(...),
    file: UploadFile = File(...),
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    if record_type not in {"prescription", "lab_report"}:
        raise HTTPException(status_code=422, detail="Document type must be prescription or lab_report")
    original_name = (file.filename or "medical-record").replace("\\", "/").rsplit("/", 1)[-1]
    original_name = "".join(character for character in original_name if character.isprintable())
    extension = Path(original_name).suffix.lower()
    format_info = ALLOWED_MEDICAL_RECORDS.get(extension)
    if not format_info:
        raise HTTPException(status_code=415, detail="Only PDF, JPG and PNG files are supported")
    content = await file.read(MAX_MEDICAL_RECORD_BYTES + 1)
    if len(content) > MAX_MEDICAL_RECORD_BYTES:
        raise HTTPException(status_code=413, detail="Medical records must be 10 MB or smaller")
    content_type, signature_check = format_info
    if not signature_check(content):
        raise HTTPException(status_code=415, detail="File contents do not match the selected file type")

    patient = get_patient_profile(user, db)
    stored_name = f"{uuid.uuid4().hex}{extension}"
    MEDICAL_RECORDS_DIR.mkdir(parents=True, exist_ok=True)
    stored_path = MEDICAL_RECORDS_DIR / stored_name
    stored_path.write_bytes(content)
    record = MedicalRecord(
        patient_id=patient.id,
        record_type=record_type,
        original_filename=original_name[:255],
        stored_filename=stored_name,
        content_type=content_type,
        file_size=len(content),
    )
    try:
        db.add(record)
        db.commit()
        db.refresh(record)
    except Exception:
        db.rollback()
        stored_path.unlink(missing_ok=True)
        raise
    return record


@router.get("/medical-records/{record_id}/download")
def download_medical_record(
    record_id: int,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    record = (
        db.query(MedicalRecord)
        .filter(MedicalRecord.id == record_id, MedicalRecord.patient_id == patient.id)
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Medical record not found")
    path = MEDICAL_RECORDS_DIR / record.stored_filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Medical record file is missing")
    return FileResponse(
        path,
        media_type=record.content_type,
        filename=record.original_filename,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/medical-records/{record_id}", status_code=204)
def delete_medical_record(
    record_id: int,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    record = (
        db.query(MedicalRecord)
        .filter(MedicalRecord.id == record_id, MedicalRecord.patient_id == patient.id)
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Medical record not found")
    path = MEDICAL_RECORDS_DIR / record.stored_filename
    if path.exists():
        path.unlink()
    db.delete(record)
    db.commit()


@router.get("/health/metrics")
def list_health_metrics(
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    metrics = (
        db.query(HealthMetric)
        .filter(HealthMetric.patient_id == patient.id)
        .order_by(HealthMetric.measured_at.desc())
        .limit(90)
        .all()
    )
    return [_metric_out(metric) for metric in metrics]


@router.post("/health/metrics", status_code=201)
def add_health_metric(
    req: HealthMetricCreate,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    values = req.model_dump(exclude_unset=True)
    if not any(values.get(field) is not None for field in (
        "weight_kg", "height_cm", "systolic_bp", "diastolic_bp", "glucose_mg_dl"
    )):
        raise HTTPException(status_code=422, detail="Enter at least one health measurement")
    if (values.get("systolic_bp") is None) != (values.get("diastolic_bp") is None):
        raise HTTPException(status_code=422, detail="Enter both systolic and diastolic blood pressure")
    patient = get_patient_profile(user, db)
    measured_at = values.pop("measured_at", None) or datetime.utcnow()
    if measured_at.tzinfo:
        measured_at = measured_at.astimezone(timezone.utc).replace(tzinfo=None)
    metric = HealthMetric(patient_id=patient.id, measured_at=measured_at, **values)
    db.add(metric)
    db.commit()
    db.refresh(metric)
    return _metric_out(metric)


@router.put("/health/metrics/{metric_id}")
def update_health_metric(
    metric_id: int,
    req: HealthMetricUpdate,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    metric = (
        db.query(HealthMetric)
        .filter(HealthMetric.id == metric_id, HealthMetric.patient_id == patient.id)
        .first()
    )
    if not metric:
        raise HTTPException(status_code=404, detail="Health measurement not found")
    values = req.model_dump(exclude_unset=True)
    updated_measurements = {
        field: values.get(field, getattr(metric, field))
        for field in ("weight_kg", "height_cm", "systolic_bp", "diastolic_bp", "glucose_mg_dl")
    }
    if not any(value is not None for value in updated_measurements.values()):
        raise HTTPException(status_code=422, detail="At least one measurement is required")
    systolic = values.get("systolic_bp", metric.systolic_bp)
    diastolic = values.get("diastolic_bp", metric.diastolic_bp)
    if (systolic is None) != (diastolic is None):
        raise HTTPException(status_code=422, detail="Enter both systolic and diastolic blood pressure")
    for field, value in values.items():
        if field == "measured_at" and value and value.tzinfo:
            value = value.astimezone(timezone.utc).replace(tzinfo=None)
        setattr(metric, field, value)
    db.commit()
    db.refresh(metric)
    return _metric_out(metric)


@router.get("/medicine-reminders")
def list_medicine_reminders(
    status_filter: str = "all",
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    if status_filter not in {"all", "active", "completed", "paused"}:
        raise HTTPException(status_code=422, detail="Invalid reminder status filter")
    patient = get_patient_profile(user, db)
    query = db.query(MedicineReminder).filter(MedicineReminder.patient_id == patient.id)
    if status_filter != "all":
        query = query.filter(MedicineReminder.status == status_filter)
    reminders = query.order_by(MedicineReminder.created_at.desc()).all()
    return [serialize_reminder(item) for item in reminders]


@router.post("/medicine-reminders", status_code=201)
def create_medicine_reminder(
    req: MedicineReminderCreate,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    _validate_reminder(req)
    patient = get_patient_profile(user, db)
    reminder = MedicineReminder(patient_id=patient.id, **req.model_dump())
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return serialize_reminder(reminder)


@router.put("/medicine-reminders/{reminder_id:int}")
def update_medicine_reminder(
    reminder_id: int,
    req: MedicineReminderUpdate,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    reminder = _owned_reminder(db, reminder_id, patient.id)
    changes = req.model_dump(exclude_unset=True)
    new_status = changes.pop("status", None)
    values = {
        field: getattr(reminder, field)
        for field in (
            "medicine_name", "medicine_image", "dosage", "medicine_type", "frequency",
            "schedule_times", "start_date", "end_date", "instructions", "notes", "timezone",
        )
    }
    values.update(changes)
    candidate = MedicineReminderCreate(**values)
    _validate_reminder(candidate)
    for field, value in changes.items():
        setattr(reminder, field, value)
    if new_status is not None:
        reminder.status = new_status
    if reminder.end_date and reminder.end_date < date.today() and reminder.status == "active":
        raise HTTPException(status_code=422, detail="A reminder with an end date in the past cannot be active")

    allowed_times = set(reminder.schedule_times)
    for dose in (
        db.query(ReminderDose)
        .filter(ReminderDose.reminder_id == reminder.id, ReminderDose.status == "upcoming")
        .all()
    ):
        if (
            dose.scheduled_date < reminder.start_date
            or (reminder.end_date and dose.scheduled_date > reminder.end_date)
            or dose.scheduled_time not in allowed_times
        ):
            db.delete(dose)
    db.commit()
    db.refresh(reminder)
    return serialize_reminder(reminder)


@router.delete("/medicine-reminders/{reminder_id:int}", status_code=204)
def delete_medicine_reminder(
    reminder_id: int,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    reminder = _owned_reminder(db, reminder_id, patient.id)
    db.query(ReminderDose).filter(ReminderDose.reminder_id == reminder.id).delete()
    db.delete(reminder)
    db.commit()


@router.get("/medicine-reminders/doses/today")
def list_today_doses(
    on: date,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    _materialize_patient_schedule(db, patient, on, on)
    now = utc_now_naive()
    rows = (
        db.query(ReminderDose, MedicineReminder)
        .join(MedicineReminder)
        .filter(
            MedicineReminder.patient_id == patient.id,
            MedicineReminder.status == "active",
            ReminderDose.scheduled_date == on,
        )
        .order_by(ReminderDose.scheduled_at)
        .all()
    )
    for dose, reminder in rows:
        if (
            dose.status == "upcoming"
            and reminder.status == "active"
            and (dose.snoozed_until or dose.scheduled_at) + timedelta(hours=2) <= now
        ):
            dose.status = "missed"
    db.commit()
    return [serialize_dose(dose, reminder) for dose, reminder in rows]


@router.get("/medicine-reminders/doses/due")
def list_due_doses(
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    preference = (
        db.query(ReminderPreference)
        .filter(ReminderPreference.user_id == user.id)
        .first()
    )
    if not preference or not preference.notifications_enabled:
        return []
    now = utc_now_naive()
    rows = (
        db.query(ReminderDose, MedicineReminder)
        .join(MedicineReminder)
        .filter(
            MedicineReminder.patient_id == patient.id,
            MedicineReminder.status == "active",
            ReminderDose.status == "upcoming",
            ReminderDose.notification_sent_at.is_(None),
        )
        .order_by(ReminderDose.scheduled_at)
        .all()
    )
    return [
        serialize_dose(dose, reminder)
        for dose, reminder in rows
        if (dose.snoozed_until or dose.scheduled_at) <= now
        and (dose.snoozed_until or dose.scheduled_at) + timedelta(hours=2) > now
    ]


@router.post("/medicine-reminders/doses/{dose_id}/action")
def update_dose_action(
    dose_id: int,
    req: ReminderAction,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    row = (
        db.query(ReminderDose, MedicineReminder)
        .join(MedicineReminder)
        .filter(
            ReminderDose.id == dose_id,
            MedicineReminder.patient_id == patient.id,
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Scheduled dose not found")
    dose, reminder = row
    if reminder.status != "active":
        raise HTTPException(status_code=409, detail="This reminder is not active")
    if dose.status in {"taken", "skipped"}:
        raise HTTPException(status_code=409, detail="This dose already has a final status")
    if req.action == "snooze":
        if dose.status == "missed":
            raise HTTPException(status_code=409, detail="A missed dose cannot be snoozed")
        dose.snoozed_until = utc_now_naive() + timedelta(minutes=req.snooze_minutes)
        dose.notification_sent_at = None
    else:
        dose.status = req.action
        dose.action_at = utc_now_naive()
        dose.snoozed_until = None
    db.commit()
    db.refresh(dose)
    return serialize_dose(dose, reminder)


@router.post("/medicine-reminders/doses/{dose_id}/notification-delivered")
def mark_dose_notification_delivered(
    dose_id: int,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    row = (
        db.query(ReminderDose, MedicineReminder)
        .join(MedicineReminder)
        .filter(
            ReminderDose.id == dose_id,
            MedicineReminder.patient_id == patient.id,
            MedicineReminder.status == "active",
            ReminderDose.status == "upcoming",
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Scheduled dose not found")
    dose, _ = row
    now = utc_now_naive()
    effective_time = dose.snoozed_until or dose.scheduled_at
    if effective_time > now or effective_time + timedelta(hours=2) <= now:
        return {"claimed": False}
    preference = (
        db.query(ReminderPreference)
        .filter(ReminderPreference.user_id == user.id)
        .first()
    )
    if not preference or not preference.notifications_enabled:
        return {"claimed": False}
    claimed = 0
    if dose.status == "upcoming":
        claimed = db.query(ReminderDose).filter(
            ReminderDose.id == dose_id,
            ReminderDose.status == "upcoming",
            ReminderDose.notification_sent_at.is_(None),
        ).update(
            {ReminderDose.notification_sent_at: utc_now_naive()},
            synchronize_session=False,
        )
    db.commit()
    return {"claimed": claimed == 1}


@router.get("/medicine-reminders/history")
def reminder_history(
    days: int = 7,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    if days not in {7, 30, 90}:
        raise HTTPException(status_code=422, detail="History period must be 7, 30, or 90 days")
    patient = get_patient_profile(user, db)
    from_date = date.today() - timedelta(days=days - 1)
    _materialize_patient_schedule(db, patient, from_date, date.today())
    rows = (
        db.query(ReminderDose, MedicineReminder)
        .join(MedicineReminder)
        .filter(
            MedicineReminder.patient_id == patient.id,
            ReminderDose.scheduled_date >= from_date,
            ReminderDose.scheduled_date <= date.today(),
        )
        .order_by(ReminderDose.scheduled_date.desc(), ReminderDose.scheduled_at.desc())
        .all()
    )
    return [serialize_dose(dose, reminder) for dose, reminder in rows]


@router.get("/medicine-reminders/stats")
def reminder_statistics(
    days: int = 7,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    if days not in {7, 30, 90}:
        raise HTTPException(status_code=422, detail="Statistics period must be 7, 30, or 90 days")
    patient = get_patient_profile(user, db)
    from_date = date.today() - timedelta(days=days - 1)
    _materialize_patient_schedule(db, patient, from_date, date.today())
    doses = (
        db.query(ReminderDose)
        .join(MedicineReminder)
        .filter(
            MedicineReminder.patient_id == patient.id,
            ReminderDose.scheduled_date >= from_date,
            ReminderDose.scheduled_date <= date.today(),
        )
        .all()
    )
    taken = sum(dose.status == "taken" for dose in doses)
    skipped = sum(dose.status == "skipped" for dose in doses)
    missed = sum(dose.status == "missed" for dose in doses)
    completed = taken + skipped + missed
    return {
        "days": days,
        "total_scheduled": len(doses),
        "taken": taken,
        "skipped": skipped,
        "missed": missed,
        "upcoming": sum(dose.status == "upcoming" for dose in doses),
        "adherence_percentage": round(taken / completed * 100, 1) if completed else None,
    }


@router.get("/medicine-reminders/notifications")
def get_notification_preference(
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    preference = (
        db.query(ReminderPreference)
        .filter(ReminderPreference.user_id == user.id)
        .first()
    )
    return {"notifications_enabled": preference.notifications_enabled if preference else False}


@router.put("/medicine-reminders/notifications")
def set_notification_preference(
    req: ReminderPreferenceUpdate,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    preference = (
        db.query(ReminderPreference)
        .filter(ReminderPreference.user_id == user.id)
        .first()
    )
    if not preference:
        preference = ReminderPreference(
            user_id=user.id,
            notifications_enabled=req.notifications_enabled,
        )
        db.add(preference)
    else:
        preference.notifications_enabled = req.notifications_enabled
    db.commit()
    db.refresh(preference)
    return {"notifications_enabled": preference.notifications_enabled}


@router.get("/medicine-reminders/prescriptions", response_model=list[PrescriptionOut])
def get_patient_prescriptions(
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    return (
        db.query(Prescription)
        .join(Appointment)
        .filter(
            Appointment.patient_id == patient.id,
            Prescription.signed.is_(True),
        )
        .order_by(Prescription.created_at.desc())
        .all()
    )


@router.post("/medicine-orders", status_code=201)
def create_medicine_order(
    req: MedicineOrderCreate,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    if any(item.image and not _is_local_medicine_image(item.image) for item in req.items):
        raise HTTPException(status_code=422, detail="Order images must use local /images/ paths")
    patient = get_patient_profile(user, db)
    items = [item.model_dump() for item in req.items]
    amount = (
        sum(item["unit_price"] * item["quantity"] for item in items)
        + req.delivery_inr
    )
    order = MedicineOrder(
        patient_id=patient.id,
        items=items,
        amount_inr=amount,
        status="Order Placed",
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return _order_out(order)


@router.get("/medicine-orders/me")
def list_medicine_orders(
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    orders = (
        db.query(MedicineOrder)
        .filter(MedicineOrder.patient_id == patient.id)
        .order_by(MedicineOrder.created_at.desc())
        .all()
    )
    return [_order_out(order) for order in orders]


@router.get("/medicine-orders/{order_id}")
def get_medicine_order(
    order_id: int,
    user: User = Depends(require_role(UserRole.patient)),
    db: Session = Depends(get_db),
):
    patient = get_patient_profile(user, db)
    order = (
        db.query(MedicineOrder)
        .filter(MedicineOrder.id == order_id, MedicineOrder.patient_id == patient.id)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Medicine order not found")
    return _order_out(order)
