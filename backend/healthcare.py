from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from backend.models import MedicineReminder, ReminderDose

MISSED_AFTER = timedelta(hours=2)
DOSE_BACKFILL_DAYS = 30


def utc_now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def ensure_reminder_doses_for_date(
    db: Session, reminder: MedicineReminder, scheduled_date: date
) -> None:
    if reminder.status != "active":
        return
    if scheduled_date < reminder.start_date:
        return
    if reminder.end_date and scheduled_date > reminder.end_date:
        return

    zone = ZoneInfo(reminder.timezone)
    for scheduled_time in reminder.schedule_times:
        existing = (
            db.query(ReminderDose.id)
            .filter(
                ReminderDose.reminder_id == reminder.id,
                ReminderDose.scheduled_date == scheduled_date,
                ReminderDose.scheduled_time == scheduled_time,
            )
            .first()
        )
        if existing:
            continue
        local_time = time.fromisoformat(scheduled_time)
        local_datetime = datetime.combine(scheduled_date, local_time, tzinfo=zone)
        scheduled_at = local_datetime.astimezone(timezone.utc).replace(tzinfo=None)
        db.add(
            ReminderDose(
                reminder_id=reminder.id,
                scheduled_date=scheduled_date,
                scheduled_time=scheduled_time,
                scheduled_at=scheduled_at,
                status="upcoming",
            )
        )


def reconcile_reminder_doses(db: Session, now: datetime | None = None) -> None:
    now_utc = now or utc_now_naive()
    reminders = db.query(MedicineReminder).filter(
        MedicineReminder.status == "active"
    ).all()

    for reminder in reminders:
        zone = ZoneInfo(reminder.timezone)
        local_today = now_utc.replace(tzinfo=timezone.utc).astimezone(zone).date()
        first_date = max(
            reminder.start_date,
            local_today - timedelta(days=DOSE_BACKFILL_DAYS - 1),
        )
        last_date = min(reminder.end_date, local_today) if reminder.end_date else local_today
        day = first_date
        while day <= last_date:
            ensure_reminder_doses_for_date(db, reminder, day)
            day += timedelta(days=1)
        if reminder.end_date and reminder.end_date < local_today:
            reminder.status = "completed"

    overdue = (
        db.query(ReminderDose)
        .join(MedicineReminder)
        .filter(
            ReminderDose.status == "upcoming",
            MedicineReminder.status.in_(("active", "completed")),
        )
        .all()
    )
    for dose in overdue:
        effective_time = dose.snoozed_until or dose.scheduled_at
        if effective_time + MISSED_AFTER <= now_utc:
            dose.status = "missed"
    db.commit()


def serialize_reminder(reminder: MedicineReminder) -> dict:
    return {
        "id": reminder.id,
        "medicine_name": reminder.medicine_name,
        "medicine_image": reminder.medicine_image,
        "dosage": reminder.dosage,
        "medicine_type": reminder.medicine_type,
        "frequency": reminder.frequency,
        "schedule_times": reminder.schedule_times,
        "start_date": reminder.start_date.isoformat(),
        "end_date": reminder.end_date.isoformat() if reminder.end_date else None,
        "instructions": reminder.instructions,
        "notes": reminder.notes,
        "timezone": reminder.timezone,
        "status": reminder.status,
        "created_at": reminder.created_at.isoformat(),
        "updated_at": reminder.updated_at.isoformat(),
    }


def serialize_dose(dose: ReminderDose, reminder: MedicineReminder) -> dict:
    return {
        "id": dose.id,
        "reminder_id": reminder.id,
        "medicine_name": reminder.medicine_name,
        "medicine_image": reminder.medicine_image,
        "dosage": reminder.dosage,
        "medicine_type": reminder.medicine_type,
        "instructions": reminder.instructions,
        "notes": reminder.notes,
        "scheduled_date": dose.scheduled_date.isoformat(),
        "scheduled_time": dose.scheduled_time,
        "scheduled_at": dose.scheduled_at.isoformat() + "Z",
        "snoozed_until": (
            dose.snoozed_until.isoformat() + "Z" if dose.snoozed_until else None
        ),
        "action_at": dose.action_at.isoformat() + "Z" if dose.action_at else None,
        "status": dose.status,
    }

