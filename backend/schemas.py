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
    intake_summary: Optional[dict[str, Any]] = None
    triage_tier: Optional[TriageTier] = None
    no_show_risk: Optional[float] = None


class AppointmentUpdate(BaseModel):
    date: Optional[date] = None
    time: Optional[str] = None
    status: Optional[AppointmentStatus] = None
    reason: Optional[str] = None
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
