import enum
from datetime import datetime, date

from sqlalchemy import (
    Boolean,
    JSON,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database import Base


class UserRole(str, enum.Enum):
    patient = "patient"
    doctor = "doctor"


class AppointmentStatus(str, enum.Enum):
    confirmed = "Confirmed"
    pending = "Pending"
    cancelled = "Cancelled"
    completed = "Completed"


class TriageTier(str, enum.Enum):
    emergency = "Emergency"
    urgent = "Urgent"
    routine = "Routine"
    follow_up = "Follow-up"


_TRIAGE_URGENCY_ORDER: dict[str, int] = {
    "Emergency": 0,
    "Urgent": 1,
    "Routine": 2,
    "Follow-up": 3,
}


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    role: Mapped[UserRole] = mapped_column(Enum(UserRole))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    patient_profile: Mapped["PatientProfile | None"] = relationship(back_populates="user")
    doctor_profile: Mapped["DoctorProfile | None"] = relationship(back_populates="user")


class PatientProfile(Base):
    __tablename__ = "patients"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), unique=True, nullable=True
    )
    legacy_id: Mapped[str | None] = mapped_column(String(20), unique=True, nullable=True)
    name: Mapped[str] = mapped_column(String(120))
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    condition: Mapped[str | None] = mapped_column(String(120), nullable=True)
    last_visit: Mapped[date | None] = mapped_column(Date, nullable=True)
    medications: Mapped[list] = mapped_column(JSON, default=list)
    allergies: Mapped[list] = mapped_column(JSON, default=list)
    assigned_doctor_id: Mapped[int | None] = mapped_column(ForeignKey("doctors.id"), nullable=True)

    user: Mapped["User"] = relationship(back_populates="patient_profile")
    assigned_doctor: Mapped["DoctorProfile | None"] = relationship(
        foreign_keys=[assigned_doctor_id]
    )
    appointments: Mapped[list["Appointment"]] = relationship(back_populates="patient")


class DoctorProfile(Base):
    __tablename__ = "doctors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), unique=True, nullable=True)
    legacy_id: Mapped[str | None] = mapped_column(String(20), unique=True, nullable=True)
    name: Mapped[str] = mapped_column(String(120))
    specialization: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(80))
    experience_years: Mapped[int] = mapped_column(Integer, default=0)
    rating: Mapped[float] = mapped_column(Float, default=4.5)
    available_slots: Mapped[list] = mapped_column(JSON, default=list)

    user: Mapped["User | None"] = relationship(back_populates="doctor_profile")
    appointments: Mapped[list["Appointment"]] = relationship(back_populates="doctor")
    service_records: Mapped[list["ServiceRecord"]] = relationship(back_populates="doctor")


class Medicine(Base):
    __tablename__ = "medicines"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    legacy_id: Mapped[str | None] = mapped_column(String(20), unique=True, nullable=True)
    name: Mapped[str] = mapped_column(String(120))
    used_for: Mapped[list] = mapped_column(JSON, default=list)
    dosage: Mapped[str] = mapped_column(String(255), default="")
    price_inr: Mapped[int] = mapped_column(Integer, default=0)
    otc: Mapped[bool] = mapped_column(default=True)
    requires_prescription: Mapped[bool] = mapped_column(default=False)


class Appointment(Base):
    __tablename__ = "appointments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    legacy_id: Mapped[str | None] = mapped_column(String(20), unique=True, nullable=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"))
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    date: Mapped[date] = mapped_column(Date)
    time: Mapped[str] = mapped_column(String(20))
    status: Mapped[AppointmentStatus] = mapped_column(
        Enum(AppointmentStatus), default=AppointmentStatus.confirmed
    )
    reason: Mapped[str] = mapped_column(String(255), default="Consultation")
    consultation_type: Mapped[str] = mapped_column(String(20), default="Clinic")
    clinical_note: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    intake_summary: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    triage_tier: Mapped[TriageTier | None] = mapped_column(Enum(TriageTier), nullable=True)
    no_show_risk: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    patient: Mapped["PatientProfile"] = relationship(back_populates="appointments")
    doctor: Mapped["DoctorProfile"] = relationship(back_populates="appointments")
    prescriptions: Mapped[list["Prescription"]] = relationship(back_populates="appointment")

    @property
    def urgency_order(self) -> int:
        tier_value = None
        if isinstance(self.triage_tier, TriageTier):
            tier_value = self.triage_tier.value
        elif isinstance(self.triage_tier, str):
            tier_value = self.triage_tier
        return _TRIAGE_URGENCY_ORDER.get(tier_value, 99)


class Prescription(Base):
    __tablename__ = "prescriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    appointment_id: Mapped[int] = mapped_column(ForeignKey("appointments.id"))
    diagnosis: Mapped[str | None] = mapped_column(String(255), nullable=True)
    medicines: Mapped[list] = mapped_column(JSON, default=list)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    signed: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    appointment: Mapped["Appointment"] = relationship(back_populates="prescriptions")


class ServiceRecord(Base):
    __tablename__ = "service_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    patient_id: Mapped[int | None] = mapped_column(ForeignKey("patients.id"), nullable=True)
    service: Mapped[str] = mapped_column(String(120))
    date: Mapped[date] = mapped_column(Date)
    amount_inr: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(40), default="Completed")
    rating: Mapped[float | None] = mapped_column(Float, nullable=True)

    doctor: Mapped["DoctorProfile"] = relationship(back_populates="service_records")


class AgentSession(Base):
    __tablename__ = "agent_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_uuid: Mapped[str] = mapped_column(String(36), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    mode: Mapped[str] = mapped_column(String(20), default="patient")
    messages: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    __table_args__ = (UniqueConstraint("session_uuid", name="uq_agent_session_uuid"),)


class MedicalRecord(Base):
    __tablename__ = "medical_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    record_type: Mapped[str] = mapped_column(String(30))
    original_filename: Mapped[str] = mapped_column(String(255))
    stored_filename: Mapped[str] = mapped_column(String(255), unique=True)
    content_type: Mapped[str] = mapped_column(String(100))
    file_size: Mapped[int] = mapped_column(Integer)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HealthMetric(Base):
    __tablename__ = "health_metrics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    systolic_bp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    diastolic_bp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    glucose_mg_dl: Mapped[float | None] = mapped_column(Float, nullable=True)
    measured_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class MedicineReminder(Base):
    __tablename__ = "medicine_reminders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    medicine_name: Mapped[str] = mapped_column(String(160))
    medicine_image: Mapped[str | None] = mapped_column(String(500), nullable=True)
    dosage: Mapped[str] = mapped_column(String(120))
    medicine_type: Mapped[str] = mapped_column(String(30))
    frequency: Mapped[str] = mapped_column(String(30))
    schedule_times: Mapped[list[str]] = mapped_column(JSON)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    instructions: Mapped[str] = mapped_column(String(40), default="With food")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    timezone: Mapped[str] = mapped_column(String(80), default="UTC")
    status: Mapped[str] = mapped_column(String(20), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )


class ReminderDose(Base):
    __tablename__ = "reminder_doses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    reminder_id: Mapped[int] = mapped_column(ForeignKey("medicine_reminders.id"), index=True)
    scheduled_date: Mapped[date] = mapped_column(Date)
    scheduled_time: Mapped[str] = mapped_column(String(5))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime)
    snoozed_until: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    action_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    notification_sent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="upcoming")
    __table_args__ = (
        UniqueConstraint(
            "reminder_id",
            "scheduled_date",
            "scheduled_time",
            name="uq_reminder_scheduled_dose",
        ),
    )


class ReminderPreference(Base):
    __tablename__ = "reminder_preferences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, index=True)
    notifications_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )


class WebPushSubscription(Base):
    __tablename__ = "web_push_subscriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    endpoint: Mapped[str] = mapped_column(String(2048), unique=True)
    p256dh: Mapped[str] = mapped_column(String(512))
    auth: Mapped[str] = mapped_column(String(512))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class MedicineOrder(Base):
    __tablename__ = "medicine_orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    items: Mapped[list[dict]] = mapped_column(JSON)
    amount_inr: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(40), default="Order Placed")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
