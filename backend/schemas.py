from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, EmailStr, Field

from backend.models import AppointmentStatus, TriageTier, UserRole


# ── Auth ──────────────────────────────────────────────────────

class UserRegister(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    role: UserRole
    name: str
    city: Optional[str] = None
    age: Optional[int] = None
    specialization: Optional[str] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: UserRole
    user_id: int
    profile_id: Optional[int] = None
    name: str


class UserOut(BaseModel):
    id: int
    email: str
    role: UserRole
    name: str
    profile_id: Optional[int] = None
    city: Optional[str] = None

    model_config = {"from_attributes": True}


# ── Profiles ──────────────────────────────────────────────────

class PatientProfileUpdate(BaseModel):
    name: Optional[str] = None
    age: Optional[int] = None
    city: Optional[str] = None
    condition: Optional[str] = None
    medications: Optional[list[str]] = None
    allergies: Optional[list[str]] = None


class DoctorSlotsUpdate(BaseModel):
    available_slots: list[str]


class DoctorOut(BaseModel):
    id: int
    legacy_id: Optional[str] = None
    name: str
    specialization: str
    city: str
    experience_years: int
    rating: float
    available_slots: list[str]

    model_config = {"from_attributes": True}


class PatientOut(BaseModel):
    id: int
    legacy_id: Optional[str] = None
    name: str
    age: Optional[int] = None
    city: Optional[str] = None
    condition: Optional[str] = None
    medications: list[str] = []
    allergies: list[str] = []

    model_config = {"from_attributes": True}


# ── Appointments ──────────────────────────────────────────────

class AppointmentCreate(BaseModel):
    doctor_id: int
    date: date
    time: str
    reason: str = "Consultation"
    consultation_type: str = "Clinic"
    intake_summary: Optional[dict[str, Any]] = None
    triage_tier: Optional[TriageTier] = None
    no_show_risk: Optional[float] = None


class AppointmentUpdate(BaseModel):
    date: Optional[date] = None
    time: Optional[str] = None
    status: Optional[AppointmentStatus] = None
    reason: Optional[str] = None
    consultation_type: Optional[str] = None
    clinical_note: Optional[dict[str, Any]] = None


class AppointmentOut(BaseModel):
    id: int
    legacy_id: Optional[str] = None
    patient_id: int
    doctor_id: int
    patient_name: Optional[str] = None
    doctor_name: Optional[str] = None
    date: date
    time: str
    status: AppointmentStatus
    reason: str
    consultation_type: str = "Clinic"
    clinical_note: Optional[dict] = None
    intake_summary: Optional[dict[str, Any]] = None
    triage_tier: Optional[TriageTier] = None
    no_show_risk: Optional[float] = None

    model_config = {"from_attributes": True}


# ── Prescriptions ──────────────────────────────────────────────


class PrescriptionMed(BaseModel):
    name: str
    dosage: str = ""
    frequency: str = ""
    duration_days: Optional[int] = None
    instructions: str = ""


class PrescriptionCreate(BaseModel):
    appointment_id: int
    diagnosis: Optional[str] = None
    medicines: list[PrescriptionMed] = []
    notes: Optional[str] = None
    signed: bool = False


class PrescriptionOut(BaseModel):
    id: int
    appointment_id: int
    diagnosis: Optional[str] = None
    medicines: list[PrescriptionMed] = []
    notes: Optional[str] = None
    signed: bool = False
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Patient health records ────────────────────────────────────

class MedicalRecordOut(BaseModel):
    id: int
    record_type: Literal["prescription", "lab_report"]
    original_filename: str
    content_type: str
    file_size: int
    uploaded_at: datetime

    model_config = {"from_attributes": True}


class HealthMetricCreate(BaseModel):
    weight_kg: Optional[float] = Field(default=None, gt=0, le=500)
    height_cm: Optional[float] = Field(default=None, gt=0, le=300)
    systolic_bp: Optional[int] = Field(default=None, ge=50, le=300)
    diastolic_bp: Optional[int] = Field(default=None, ge=30, le=200)
    glucose_mg_dl: Optional[float] = Field(default=None, gt=0, le=2000)
    measured_at: Optional[datetime] = None


class HealthMetricUpdate(HealthMetricCreate):
    pass


class MedicineReminderCreate(BaseModel):
    medicine_name: str = Field(min_length=1, max_length=160)
    medicine_image: Optional[str] = Field(default=None, max_length=500)
    dosage: str = Field(min_length=1, max_length=120)
    medicine_type: Literal["Tablet", "Capsule", "Syrup", "Injection", "Other"]
    frequency: Literal["once_daily", "twice_daily", "three_daily", "custom"]
    schedule_times: list[str] = Field(min_length=1, max_length=8)
    start_date: date
    end_date: Optional[date] = None
    instructions: Literal["Before food", "After food", "With food"] = "With food"
    notes: Optional[str] = Field(default=None, max_length=2000)
    timezone: str = Field(default="UTC", min_length=1, max_length=80)


class MedicineReminderUpdate(BaseModel):
    medicine_name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    medicine_image: Optional[str] = Field(default=None, max_length=500)
    dosage: Optional[str] = Field(default=None, min_length=1, max_length=120)
    medicine_type: Optional[Literal["Tablet", "Capsule", "Syrup", "Injection", "Other"]] = None
    frequency: Optional[Literal["once_daily", "twice_daily", "three_daily", "custom"]] = None
    schedule_times: Optional[list[str]] = Field(default=None, min_length=1, max_length=8)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    instructions: Optional[Literal["Before food", "After food", "With food"]] = None
    notes: Optional[str] = Field(default=None, max_length=2000)
    timezone: Optional[str] = Field(default=None, min_length=1, max_length=80)
    status: Optional[Literal["active", "paused", "completed"]] = None


class ReminderAction(BaseModel):
    action: Literal["taken", "skipped", "snooze"]
    snooze_minutes: int = Field(default=10, ge=5, le=120)


class ReminderPreferenceUpdate(BaseModel):
    notifications_enabled: bool


class WebPushSubscriptionIn(BaseModel):
    endpoint: str = Field(min_length=1, max_length=2048)
    keys: dict[str, str]


class MedicineOrderItemCreate(BaseModel):
    product_id: Optional[str] = Field(default=None, max_length=80)
    name: str = Field(min_length=1, max_length=160)
    brand: str = Field(default="", max_length=120)
    quantity: int = Field(ge=1, le=50)
    unit_price: int = Field(ge=0, le=100000)
    image: Optional[str] = Field(default=None, max_length=500)


class MedicineOrderCreate(BaseModel):
    items: list[MedicineOrderItemCreate] = Field(min_length=1, max_length=30)
    delivery_inr: int = Field(default=0, ge=0, le=10000)


# ── Agent ─────────────────────────────────────────────────────

class PatientAgentRequest(BaseModel):
    message: str
    session_id: Optional[str] = None
    city: Optional[str] = None


class DoctorAgentRequest(BaseModel):
    action: Literal["insights", "pre_consult", "prescription", "earnings"]
    patient_id: Optional[int] = None
    reason: Optional[str] = "General checkup"
    current_medications: Optional[list[str]] = None
    treatment_need: Optional[str] = None


class UpdatePromptRequest(BaseModel):
    prompt_key: str
    new_prompt: str


class AgentStepEvent(BaseModel):
    type: str
    step: Optional[int | str] = None
    name: Optional[str] = None
    icon: Optional[str] = None
    status: Optional[str] = None
    output: Optional[Any] = None
    message: Optional[str] = None


class AgentFinalResponse(BaseModel):
    mode: str
    session_id: str
    steps: list[dict]
    final_summary: dict
    assistant_message: Optional[str] = None
