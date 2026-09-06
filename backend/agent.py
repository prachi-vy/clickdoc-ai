from typing import Callable, Optional

from sqlalchemy.orm import Session

from backend import tools
from backend.llm import PROMPTS, run_agent_loop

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
                "city": {"type": "string"},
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
                "patient_age": {"type": "integer"},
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


def _build_patient_executor(
    db: Session, patient_id: int, patient_name: str, city: Optional[str]
) -> Callable[[str, dict], dict]:
    state: dict = {"symptom_data": None, "doctor_id": None, "clinical_note": None}

    def execute(name: str, inputs: dict) -> dict:
        if name == "analyze_symptoms":
            result = tools.analyze_symptoms(db, inputs["complaint"])
            state["symptom_data"] = result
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
                db, spec or "General Physician", inputs.get("city") or city
            )
            doctors = result.get("doctors") or []
            if doctors:
                state["doctor_id"] = doctors[0].get("id")
            return result

        if name == "suggest_medicines":
            symptoms = inputs.get("symptoms") or (state.get("symptom_data") or {}).get(
                "symptoms", []
            )
            age = inputs.get("patient_age") or (state.get("symptom_data") or {}).get("age")
            return tools.suggest_medicines(db, symptoms, age)

        if name == "book_appointment":
            doctor_id = inputs.get("doctor_id") or state.get("doctor_id")
            if not doctor_id:
                return {"error": "doctor_id required — call recommend_doctor first"}
            return tools.book_appointment(
                db,
                patient_id=patient_id,
                doctor_id=int(doctor_id),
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
            "Do not book an appointment. The patient will pick a doctor and a time slot."
        ),
    )

    messages = list(conversation) + [{"role": "user", "content": user_message}]
    executor = _build_patient_executor(db, patient_id, patient_name, city)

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
        (s["output"] for s in steps if s.get("tool") == "analyze_symptoms"),
        {},
    )
    doctor_list = next(
        (s["output"] for s in steps if s.get("tool") == "recommend_doctor"),
        {},
    )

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
            final_summary["urgent"] = bool(final_summary.get("urgent")) or (
                final_summary.get("triage_tier") in ("Emergency", "Urgent")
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
