import re
from typing import Callable, Optional

from sqlalchemy.orm import Session

from backend import tools
from backend.llm import PROMPTS, run_agent_loop
from backend.models import DoctorProfile

# Common Indian cities used to detect a city mentioned directly in the
# patient's message (e.g. "Hi, I am from Delhi and I have fever").
CITY_ALIASES: dict[str, str] = {
    "new delhi": "Delhi",
    "bombay": "Mumbai",
    "bengaluru": "Bangalore",
    "madras": "Chennai",
    "calcutta": "Kolkata",
}

BASE_CITY_HINTS = [
    "Delhi",
    "Mumbai",
    "Bangalore",
    "Chennai",
    "Hyderabad",
    "Kolkata",
    "Pune",
    "Ahmedabad",
    "Jaipur",
    "Lucknow",
    "Chandigarh",
    "Surat",
    "Indore",
    "Bhopal",
    "Nagpur",
    "Kochi",
]

PATIENT_TOOL_DEFINITIONS = [
    {
        "name": "analyze_symptoms",
        "description": "Analyze patient complaint and extract symptoms, severity, urgency, and recommended specialization.",
        "input_schema": {
            "type": "object",
            "properties": {
                "complaint": {"type": "string", "description": "Full patient complaint text"},
            },
            "required": ["complaint"],
        },
    },
    {
        "name": "recommend_doctor",
        "description": "List all doctors for a specialization in the patient's city so the patient can choose.",
        "input_schema": {
            "type": "object",
            "properties": {
                "specialization": {"type": "string"},
            },
            "required": ["specialization"],
        },
    },
    {
        "name": "suggest_medicines",
        "description": "Suggest OTC medicines for identified symptoms.",
        "input_schema": {
            "type": "object",
            "properties": {
                "symptoms": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["symptoms"],
        },
    },
    {
        "name": "book_appointment",
        "description": "Book an appointment between the logged-in patient and a doctor.",
        "input_schema": {
            "type": "object",
            "properties": {
                "doctor_id": {"type": "integer"},
                "reason": {"type": "string"},
                "preferred_date": {"type": "string"},
                "preferred_time": {"type": "string"},
            },
            "required": ["doctor_id"],
        },
    },
    {
        "name": "generate_clinical_note",
        "description": "Generate a SOAP clinical note from a case summary.",
        "input_schema": {
            "type": "object",
            "properties": {
                "case_summary": {"type": "string"},
            },
            "required": ["case_summary"],
        },
    },
]

DOCTOR_TOOL_DEFINITIONS = [
    {
        "name": "get_appointment_insights",
        "description": "Get today's appointment overview and flagged high-risk patients.",
        "input_schema": {"type": "object", "properties": {}},
    },
    {
        "name": "get_pre_consultation_summary",
        "description": "Generate a pre-consultation briefing for a patient.",
        "input_schema": {
            "type": "object",
            "properties": {
                "patient_id": {"type": "integer"},
                "reason": {"type": "string"},
            },
            "required": ["patient_id"],
        },
    },
    {
        "name": "check_prescription_safety",
        "description": "Check drug interactions and suggest safe prescriptions.",
        "input_schema": {
            "type": "object",
            "properties": {
                "current_medications": {"type": "array", "items": {"type": "string"}},
                "treatment_need": {"type": "string"},
            },
            "required": ["current_medications", "treatment_need"],
        },
    },
    {
        "name": "generate_earnings_report",
        "description": "Summarize earnings and workload from service history.",
        "input_schema": {"type": "object", "properties": {}},
    },
]


def _city_from_message(db: Session, message: str) -> Optional[str]:
    """Detect a city named directly in the patient's message.

    Matches against the cities that actually have doctors in the catalog so the
    doctor search stays accurate, plus a few well-known aliases.
    """
    if not message:
        return None
    text = " " + message.lower() + " "
    candidates: dict[str, str] = {alias: city for alias, city in CITY_ALIASES.items()}
    for city in BASE_CITY_HINTS:
        candidates.setdefault(city.lower(), city)
    try:
        for doctor in db.query(DoctorProfile.city).distinct():
            if doctor.city:
                candidates[doctor.city.lower()] = doctor.city
    except Exception:
        pass

    # Longest names first so "new delhi" wins over "delhi".
    for key in sorted(candidates, key=len, reverse=True):
        if re.search(r"(?<![a-z])" + re.escape(key) + r"(?![a-z])", text):
            return candidates[key]
    return None


def _booking_is_confirmed(user_message: str, conversation: list[dict]) -> bool:
    message = user_message.strip().lower()
    if re.search(r"\b(?:don't|do not|dont|never|cancel)\b.{0,24}\b(book|schedule|reserve)\b", message):
        return False
    if re.match(r"^(where|how|when)\b", message):
        return False
    if re.search(r"\b(book|schedule|reserve|make an appointment)\b", message):
        return True
    if not re.fullmatch(
        r"(?:yes|yes,? please|confirm|confirmed|go ahead|please do|that is correct|that's correct)[.! ]*",
        message,
    ):
        return False
    last_assistant_message = next(
        (
            item.get("content")
            for item in reversed(conversation)
            if item.get("role") in {"assistant", "model"}
            and isinstance(item.get("content"), str)
        ),
        "",
    )
    previous_text = last_assistant_message.lower()
    is_booking_offer = any(
        word in previous_text for word in ("appointment", "booking", "book", "schedule")
    )
    asks_for_confirmation = any(
        phrase in previous_text for phrase in ("confirm", "would you like", "should i")
    )
    return is_booking_offer and asks_for_confirmation


def _build_patient_executor(
    db: Session,
    patient_id: int,
    patient_name: str,
    city: Optional[str],
    user_message: str,
    conversation: list[dict],
) -> Callable[[str, dict], dict]:
    state: dict = {"symptom_data": None, "urgent": False, "clinical_note": None}

    def execute(name: str, inputs: dict) -> dict:
        if name == "analyze_symptoms":
            result = tools.analyze_symptoms(db, inputs["complaint"])
            state["symptom_data"] = result
            state["urgent"] = bool(result.get("urgent"))
            if result.get("urgent"):
                return {**result, "urgent_alert": True}
            return result

        if name == "recommend_doctor":
            spec = inputs.get("specialization")
            if not spec and state.get("symptom_data"):
                spec = state["symptom_data"].get(
                    "recommended_specialization", "General Physician"
                )
            result = tools.recommend_doctor(
                db, spec or "General Physician", city
            )
            return result

        if name == "suggest_medicines":
            symptoms = inputs.get("symptoms") or (state.get("symptom_data") or {}).get(
                "symptoms", []
            )
            age = inputs.get("patient_age") or (state.get("symptom_data") or {}).get("age")
            return tools.suggest_medicines(db, symptoms, age)

        if name == "book_appointment":
            if state["urgent"]:
                return {"error": "No appointment was booked because the symptoms need urgent in-person care."}
            if not _booking_is_confirmed(user_message, conversation):
                return {"error": "No appointment was booked. Ask the patient to confirm the displayed doctor, date, and time first."}
            missing = [
                field
                for field in ("doctor_id", "preferred_date", "preferred_time")
                if not inputs.get(field)
            ]
            if missing:
                return {"error": f"No appointment was booked. Missing details: {', '.join(missing)}."}
            return tools.book_appointment(
                db,
                patient_id=patient_id,
                doctor_id=int(inputs["doctor_id"]),
                reason=inputs.get("reason", "AI consultation"),
                preferred_date=inputs.get("preferred_date"),
                preferred_time=inputs.get("preferred_time"),
            )

        if name == "generate_clinical_note":
            summary = inputs.get("case_summary") or f"Patient {patient_name} consultation."
            note = tools.generate_patient_note(db, summary)
            state["clinical_note"] = note
            return note

        return {"error": f"Unknown tool: {name}"}

    return execute


def _build_doctor_executor(db: Session, doctor_id: int) -> Callable[[str, dict], dict]:
    def execute(name: str, inputs: dict) -> dict:
        if name == "get_appointment_insights":
            return tools.get_appointment_insights(db, doctor_id)
        if name == "get_pre_consultation_summary":
            return tools.get_pre_consultation_summary(
                db, inputs["patient_id"], inputs.get("reason", "General checkup")
            )
        if name == "check_prescription_safety":
            return tools.check_prescription_safety(
                db, inputs["current_medications"], inputs["treatment_need"]
            )
        if name == "generate_earnings_report":
            return tools.generate_earnings_report(db, doctor_id)
        return {"error": f"Unknown tool: {name}"}

    return execute


def run_patient_agent(
    db: Session,
    user_message: str,
    patient_id: int,
    patient_name: str,
    conversation: list[dict],
    city: Optional[str] = None,
    on_event: Optional[Callable[[dict], None]] = None,
) -> dict:
    system = PROMPTS.get(
        "patient_agent_system",
        (
            "You are ClickDoc's healthcare AI agent for Indian patients. "
            "Use tools to analyze symptoms, list doctors in the patient's city, and suggest OTC medicines. "
            "If symptoms are urgent, stop and tell the patient to seek emergency care. "
            "Only book after the patient explicitly confirms the chosen doctor, date, and available time."
        ),
    )

    messages = list(conversation) + [{"role": "user", "content": user_message}]
    # Prefer a city named in the message ("I am from Delhi") over the profile city.
    city = _city_from_message(db, user_message) or city
    if city and city.strip():
        system = f"{system}\nThe patient selected {city.strip()} as the doctor-search city. Use this city when calling recommend_doctor; do not ask for it again."
    executor = _build_patient_executor(
        db, patient_id, patient_name, city, user_message, conversation
    )

    updated, final_text, steps = run_agent_loop(
        system_prompt=system,
        messages=messages,
        tools=PATIENT_TOOL_DEFINITIONS,
        tool_executor=executor,
        on_event=on_event,
    )

    urgent = any(
        step.get("output", {}).get("urgent") or step.get("output", {}).get("urgent_alert")
        for step in steps
    )
    symptom = next(
        (step["output"] for step in steps if step.get("tool") == "analyze_symptoms"),
        {},
    )
    doctor_list = next(
        (step["output"] for step in steps if step.get("tool") == "recommend_doctor"),
        {},
    )
    if not urgent and not doctor_list:
        doctor_list = tools.recommend_doctor(
            db,
            symptom.get("recommended_specialization") or "General Physician",
            city,
        )
        steps.append(
            {
                "step": len(steps) + 1,
                "name": "Recommend Doctor",
                "tool": "recommend_doctor",
                "status": "done",
                "output": doctor_list,
            }
        )

    booking = next(
        (
            step.get("output")
            for step in steps
            if step.get("tool") == "book_appointment"
            and isinstance(step.get("output"), dict)
            and not step["output"].get("error")
        ),
        None,
    )
    if booking:
        final_text = (
            f"Your appointment is booked with {booking['doctor_name']} on "
            f"{booking['date']} at {booking['time']}. "
            f"Confirmation ID: {booking['appointment_id']}. {booking['instructions']}"
        )
        if updated and updated[-1].get("role") == "assistant":
            updated[-1] = {"role": "assistant", "content": final_text}
        else:
            updated.append({"role": "assistant", "content": final_text})

    final_summary = {
        "urgent": urgent,
        "patient_name": patient_name,
        "identified_symptoms": symptom.get("symptoms", []),
        "severity": symptom.get("severity"),
        "recommended_specialization": symptom.get("recommended_specialization")
        or doctor_list.get("specialization"),
        "city": doctor_list.get("city") or city,
        "city_match": doctor_list.get("city_match"),
        "available_doctors": doctor_list.get("doctors") or [],
        "appointment": booking,
        "assistant_message": final_text,
    }

    try:
        from backend.main import run_ml_pipeline

        ml_text = " ".join(
            part
            for part in [user_message, symptom.get("complaint") or ""]
            if isinstance(part, str) and part.strip()
        )
        if ml_text.strip():
            ml = run_ml_pipeline(ml_text)
            for k, v in ml.items():
                final_summary.setdefault(k, v)
            if not final_summary.get("identified_symptoms") and ml.get("identified_symptoms"):
                final_summary["identified_symptoms"] = ml["identified_symptoms"]
            if not final_summary.get("recommended_specialization") and ml.get("recommended_specialty"):
                final_summary["recommended_specialization"] = ml["recommended_specialty"]
            # Only a true emergency should stop the patient from booking a slot.
            # "Urgent" simply means "see a doctor soon" — the patient should still
            # get specialist recommendations and be able to book an appointment.
            final_summary["urgent"] = bool(final_summary.get("urgent")) or (
                final_summary.get("triage_tier") == "Emergency"
            )
    except Exception:
        pass

    if urgent:
        final_summary["message"] = "Please seek emergency care immediately. Call 108."

    return {
        "mode": "patient",
        "messages": updated,
        "steps": steps,
        "final_summary": final_summary,
        "assistant_message": final_text,
    }


def run_doctor_agent(
    db: Session,
    action: str,
    doctor_id: int,
    user_message: str,
    conversation: list[dict],
    on_event: Optional[Callable[[dict], None]] = None,
    **kwargs,
) -> dict:
    action_prompts = {
        "insights": "Use get_appointment_insights to summarize today's schedule.",
        "pre_consult": (
            f"Use get_pre_consultation_summary for patient_id={kwargs.get('patient_id')} "
            f"with reason={kwargs.get('reason', 'General checkup')}."
        ),
        "prescription": (
            f"Use check_prescription_safety with medications={kwargs.get('current_medications')} "
            f"and treatment_need={kwargs.get('treatment_need')}."
        ),
        "earnings": "Use generate_earnings_report to summarize earnings.",
    }

    system = (
        "You are ClickDoc's AI assistant for doctors in India. "
        "Use the available tools to help the doctor. Be concise and clinical.\n"
        + action_prompts.get(action, "")
    )

    messages = list(conversation) + [{"role": "user", "content": user_message}]
    executor = _build_doctor_executor(db, doctor_id)

    updated, final_text, steps = run_agent_loop(
        system_prompt=system,
        messages=messages,
        tools=DOCTOR_TOOL_DEFINITIONS,
        tool_executor=executor,
        on_event=on_event,
    )

    tool_output = steps[-1]["output"] if steps else {}

    return {
        "mode": "doctor",
        "action": action,
        "messages": updated,
        "steps": steps,
        "final_summary": tool_output,
        "assistant_message": final_text,
    }
