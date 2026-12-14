import json
import re
from urllib import response
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Callable, Optional

import httpx
import yaml

from backend.config import settings

PROMPTS_PATH = Path(__file__).resolve().parent.parent / "prompts.yaml"

with open(PROMPTS_PATH) as f:
    PROMPTS: dict[str, str] = yaml.safe_load(f)

_PLACEHOLDER_KEYS = (
    "your-key-here",
    "sk-ant-your",
    "changeme",
    "your_gemini_api_key_here",
    "your-gemini-api-key-here",
    "your-api-key-here",
    "your_key_here",
    "replace-me",
    "placeholder",
)


def reload_prompts() -> dict[str, str]:
    global PROMPTS
    with open(PROMPTS_PATH) as f:
        PROMPTS = yaml.safe_load(f)
    return PROMPTS


def _usable_key(value: str) -> bool:
    if not value or not value.strip():
        return False
    lowered = value.lower()
    return not any(p in lowered for p in _PLACEHOLDER_KEYS)


def resolve_provider() -> str:
    requested = (settings.llm_provider or "auto").strip().lower()
    if requested != "auto":
        if requested == "groq" and not _usable_key(settings.groq_api_key):
            return "mock"
        if requested == "gemini" and not _usable_key(settings.gemini_api_key):
            return "mock"
        if requested == "anthropic" and not _usable_key(settings.anthropic_api_key):
            return "mock"
        return requested
    if _usable_key(settings.groq_api_key):
        return "groq"
    if _usable_key(settings.gemini_api_key):
        return "gemini"
    if _usable_key(settings.anthropic_api_key):
        return "anthropic"
    return "mock"


def _strip_json_fences(raw: str) -> str:
    raw = raw.strip()
    raw = re.sub(r"^```(?:json)?\s*", "", raw)
    raw = re.sub(r"\s*```$", "", raw)
    return raw.strip()


def _extract_json_object(raw: str) -> dict:
    cleaned = _strip_json_fences(raw)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if not match:
        raise ValueError("No JSON object in model response")
    parsed = json.loads(match.group(0))
    if not isinstance(parsed, dict):
        raise ValueError("Expected JSON object")
    return parsed


# ── Mock (offline, no API key) ────────────────────────────────

_URGENT = (
    "chest pain",
    "unconscious",
    "not breathing",
    "severe bleeding",
    "suicide",
    "stroke",
    "can't breathe",
    "cannot breathe",
    "difficulty breathing",
)

_SPEC_HINTS = [
    ("Pediatrician", ("child", "baby", "infant", "kid")),
    ("Dermatologist", ("skin", "rash", "acne", "itch", "eczema")),
    ("Cardiologist", ("heart", "chest pain", "palpitation", "blood pressure", "bp ")),
    ("Orthopedic", ("bone", "joint", "back pain", "fracture", "knee", "sprain")),
    ("ENT Specialist", ("ear", "nose", "throat", "tonsil", "sinus", "sore throat")),
    ("Psychiatrist", ("anxiety", "depression", "panic", "stress", "sleep")),
    ("Pulmonologist", ("asthma", "wheeze", "breathlessness", "copd")),
    ("Gastroenterologist", ("stomach", "vomit", "diarrhea", "acidity", "abdomen")),
    ("Neurologist", ("headache", "migraine", "seizure", "numbness", "dizziness")),
]


def _mock_symptoms(user_message: str) -> dict:
    text = user_message.lower()
    symptoms = []
    for word in (
        "fever",
        "cough",
        "sore throat",
        "headache",
        "cold",
        "body ache",
        "vomiting",
        "diarrhea",
        "rash",
        "chest pain",
        "back pain",
        "anxiety",
        "nausea",
        "sneezing",
        "runny nose",
        "acidity",
    ):
        if word in text:
            symptoms.append(word)
    if not symptoms:
        symptoms = ["general discomfort"]

    spec = "General Physician"
    for name, hints in _SPEC_HINTS:
        if any(h in text for h in hints):
            spec = name
            break

    urgent = any(flag in text for flag in _URGENT)
    severity = "severe" if urgent else ("moderate" if "severe" in text or "days" in text else "mild")
    duration = "not specified"
    dur = re.search(r"(\d+)\s*(day|days|week|weeks)", text)
    if dur:
        duration = f"{dur.group(1)} {dur.group(2)}"

    return {
        "symptoms": symptoms,
        "duration": duration,
        "severity": severity,
        "recommended_specialization": spec,
        "urgent": urgent,
        "provider": "mock",
    }


def _first_json_list(user_message: str, key: str) -> list:
    try:
        match = re.search(rf"{re.escape(key)}\s*:\s*(\[.*\])", user_message, re.DOTALL)
        if match:
            return json.loads(match.group(1))
    except json.JSONDecodeError:
        return []
    return []


def _mock_llm_json(system_prompt: str, user_message: str) -> dict:
    system = system_prompt.lower()

    if "symptom analyzer" in system or "patient says:" in user_message.lower():
        return _mock_symptoms(user_message)

    if "doctor recommendation" in system or "available doctors:" in user_message.lower():
        doctors = _first_json_list(user_message, "Available doctors")
        if doctors:
            chosen = doctors[0]
            return {
                "doctor_id": chosen.get("id"),
                "doctor_name": chosen.get("name"),
                "specialization": chosen.get("specialization"),
                "city": chosen.get("city"),
                "reason": f"{chosen.get('name')} matches the requested specialty and is available.",
            }
        return {
            "doctor_id": None,
            "doctor_name": "General Physician",
            "reason": "No matching doctor found in seed data.",
        }

    if "medicine suggestion" in system or "available medicines:" in user_message.lower():
        meds = _first_json_list(user_message, "Available medicines")
        names = [m.get("name") for m in meds[:3] if m.get("otc", True)]
        if not names:
            names = [m.get("name") for m in meds[:2]]
        return {
            "medicines": names or ["Paracetamol"],
            "dosage_note": "Follow the pack instructions. Do not exceed the stated dose.",
            "warning": "Stop and see a doctor if symptoms worsen.",
            "disclaimer": "Please consult your doctor before taking any medication.",
        }

    if "appointment scheduling" in system:
        tomorrow = datetime.now() + timedelta(days=1)
        return {
            "appointment_id": str(uuid.uuid4().int)[:6],
            "date": tomorrow.date().isoformat(),
            "time": "10:00 AM",
            "status": "Confirmed",
            "instructions": "Arrive 10 minutes early with your ID.",
        }

    if "clinical note" in system or "soap" in system:
        return {
            "subjective": user_message[:240],
            "objective": "Demo note generated without an external LLM.",
            "assessment": "Needs clinical review.",
            "plan": "Supportive care and follow-up with the assigned doctor.",
        }

    if "pre-consultation" in system:
        return {
            "patient_name": "Patient",
            "known_conditions": [],
            "current_complaint": user_message[:180],
            "flag": "Review allergies and current medicines before prescribing.",
            "suggested_focus": "Confirm history, vitals, and red-flag symptoms.",
        }

    if "prescription safety" in system:
        return {
            "safe_options": ["Paracetamol"],
            "interactions_found": [],
            "recommendation": "Prefer OTC options first and review allergies. This is a demo safety check.",
            "severity": "none",
        }

    if "practice analytics" in system or "earnings" in system:
        records = _first_json_list(user_message, "Service history records")
        total = sum(int(r.get("amount_inr") or 0) for r in records)
        return {
            "total_consultations": len(records),
            "total_earnings": total,
            "busiest_day": "Weekday clinic hours",
            "most_common_condition": "General consultation",
            "insight": "Keep follow-up slots open after high-volume days.",
        }

    return {"result": "ok", "note": "Demo mode (no paid API key).", "echo": user_message[:200]}


def _last_user_text(messages: list[dict]) -> str:
    for msg in reversed(messages):
        if msg.get("role") != "user":
            continue
        content = msg.get("content")
        if isinstance(content, str):
            return content
        if isinstance(content, list):
            texts = [b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text"]
            if texts:
                return " ".join(texts)
    return ""


def _run_tools(
    planned: list[tuple[str, dict]],
    tool_executor: Callable[[str, dict], dict],
    on_event: Optional[Callable[[dict], None]],
    start_step: int = 1,
) -> list[dict]:
    steps = []
    for name, inputs in planned:
        if on_event:
            on_event({"type": "tool_start", "name": name, "input": inputs})
        try:
            result = tool_executor(name, inputs)
        except Exception as exc:
            result = {"error": str(exc)}
        step = {
            "step": start_step + len(steps),
            "name": name.replace("_", " ").title(),
            "tool": name,
            "status": "done" if "error" not in result else "error",
            "output": result,
        }
        steps.append(step)
        if on_event:
            on_event({"type": "tool_done", "name": name, "output": result, "step": step})
    return steps


def _human_join(items: list) -> str:
    parts = [str(item) for item in items if item]
    if not parts:
        return ""
    if len(parts) == 1:
        return parts[0]
    return ", ".join(parts[:-1]) + " and " + parts[-1]


def _tool_outputs(steps: list[dict]) -> dict:
    return {s.get("tool"): (s.get("output") or {}) for s in steps}


def _compose_patient_reply(steps: list[dict]) -> str:
    by_tool = _tool_outputs(steps)
    analysis = by_tool.get("analyze_symptoms") or {}
    doctor = by_tool.get("recommend_doctor") or {}
    meds = by_tool.get("suggest_medicines") or {}

    if analysis.get("urgent") or analysis.get("urgent_alert"):
        return (
            "Those symptoms can be serious. Please seek emergency care right away "
            "or call 108. I will not book an online slot for this — a doctor needs "
            "to see you in person now."
        )

    symptoms = analysis.get("symptoms") or []
    spec = (
        analysis.get("recommended_specialization")
        or doctor.get("specialization")
        or "General Physician"
    )
    severity = analysis.get("severity") or "mild"
    duration = analysis.get("duration")
    city = doctor.get("city")
    doctors = doctor.get("doctors") or []
    lines: list[str] = []

    if symptoms and symptoms != ["general discomfort"]:
        extra = f" for {duration}" if duration and duration != "not specified" else ""
        lines.append(
            f"Sorry you are dealing with {_human_join(symptoms)}{extra}. "
            f"This sounds {severity}."
        )
    else:
        lines.append(
            "Thanks for sharing that. From what you wrote, a general check-up is a sensible next step."
        )

    names = [d.get("name") for d in doctors if d.get("name")]
    loc = city or "your city"
    if names:
        if doctor.get("city_match", True):
            lines.append(
                f"A {spec} is the right specialist. These doctors are available in {loc}: "
                f"{_human_join(names)}. Pick one below, then choose a time slot."
            )
        else:
            lines.append(
                f"A {spec} is the right specialist. I could not find that specialty in {loc}, "
                f"so here are {spec}s in other cities: {_human_join(names)}. "
                "Pick one below, then choose a time slot."
            )
    else:
        lines.append(f"I would suggest seeing a {spec} when you can.")

    med_names = meds.get("medicines") or []
    if isinstance(med_names, list) and med_names:
        disclaimer = meds.get("disclaimer") or (
            "This is not a prescription — ask a doctor or pharmacist first."
        )
        lines.append(
            f"Until the visit, rest, drink fluids, and you can ask a pharmacist about "
            f"{_human_join(med_names)} if it is suitable for you. {disclaimer}"
        )
    else:
        lines.append(
            "Until the visit: rest, drink plenty of fluids, and avoid strenuous activity. "
            "If your symptoms get much worse, seek care sooner."
        )

    lines.append(
        "After you book, the visit will show under Appointments → Active. "
        "If you feel much worse, get chest pain, or have trouble breathing, go to emergency care."
    )
    return "\n\n".join(lines)


def _compose_doctor_reply(steps: list[dict]) -> str:
    by_tool = _tool_outputs(steps)
    if "get_pre_consultation_summary" in by_tool:
        brief = by_tool["get_pre_consultation_summary"]
        name = brief.get("patient_name") or "the patient"
        complaint = brief.get("current_complaint") or "the listed complaint"
        return (
            f"Pre-consult for {name}: they report {complaint}. "
            f"{brief.get('suggested_focus') or 'Review history, vitals, and red flags.'}"
        )
    if "check_prescription_safety" in by_tool:
        safety = by_tool["check_prescription_safety"]
        options = safety.get("safe_options") or []
        rec = safety.get("recommendation") or "Review allergies before prescribing."
        extra = f" Safer options to consider: {_human_join(options)}." if options else ""
        return rec.rstrip(".") + "." + extra
    if "generate_earnings_report" in by_tool:
        report = by_tool["generate_earnings_report"]
        return (
            f"You have {report.get('total_consultations', 0)} consultations on record, "
            f"with total earnings of ₹{report.get('total_earnings', 0)}. "
            f"{report.get('insight') or ''}"
        ).strip()
    insights = by_tool.get("get_appointment_insights") or {}
    if insights:
        total = insights.get("total_appointments")
        if insights.get("message") and total == 0:
            return str(insights["message"])
        if total is not None:
            return f"You have {total} appointments to review today. Check flagged patients first."
        return "Here is a quick look at today's clinic schedule. Open Appointments for the full list."
    return "Done. You can open Appointments for the latest schedule."


def _run_mock_agent_loop(
    messages: list[dict],
    tools: list[dict],
    tool_executor: Callable[[str, dict], dict],
    on_event: Optional[Callable[[dict], None]],
) -> tuple[list[dict], str, list[dict]]:
    if on_event:
        on_event({"type": "thinking", "message": "Thinking…"})

    names = {t["name"] for t in tools}
    user_text = _last_user_text(messages)
    steps: list[dict] = []

    # DEMO/SHOWCASE: Intercept a specific demo symptom message and return
    # a fixed, polished healthcare assistant response. This is used only
    # for demo/showcase purposes and does not affect real LLM providers.
    def _is_demo_symptom(text: str) -> bool:
        if not text:
            return False
        t = text.lower()
        # Require fever and sore throat mentions and a duration of ~2 days
        has_fever = "fever" in t
        has_sore = "sore throat" in t or "sorethroat" in t or "throat" in t and "sore" in t
        has_two_days = bool(re.search(r"\b(2|two)\s*(day|days)\b", t))
        return has_fever and has_sore and has_two_days

    if _is_demo_symptom(user_text):
        # Fixed demo response — keep wording exactly as specified.
        demo_response = (
            "Based on the symptoms you described, fever and a sore throat for 2 days may be associated with a common infection such as a viral respiratory infection, although other causes are possible.\n\n"
            "Recommended next steps:\n"
            "• Stay hydrated and get adequate rest.\n"
            "• Monitor your temperature and symptoms.\n"
            "• Warm fluids or a salt-water gargle may help soothe the throat.\n"
            "• If symptoms become severe, persist, or worsen, consider consulting a healthcare professional.\n\n"
            "Suggested specialist:\n"
            "General Physician\n\n"
            "I can also help you find a suitable doctor and available appointment slots."
        )
        working = list(messages) + [{"role": "assistant", "content": demo_response}]
        # Emit a streaming chunk so the frontend (which listens for 'chunk')
        # appends the assistant message before the final 'done' event arrives.
        if on_event:
            try:
                on_event({"type": "chunk", "data": demo_response})
            except Exception:
                # Don't let on_event failures break the demo path
                pass
        # No tool steps for this canned demo reply
        return working, demo_response, []

    def run_one(name: str, inputs: dict) -> dict:
        batch = _run_tools([(name, inputs)], tool_executor, on_event, start_step=len(steps) + 1)
        steps.extend(batch)
        return batch[-1]["output"] if batch else {}

    if "analyze_symptoms" in names:
        analysis = run_one("analyze_symptoms", {"complaint": user_text})
        urgent = bool(analysis.get("urgent") or analysis.get("urgent_alert"))
        if not urgent:
            spec = analysis.get("recommended_specialization") or "General Physician"
            symptoms = analysis.get("symptoms") or []
            if "recommend_doctor" in names:
                run_one("recommend_doctor", {"specialization": spec})
            if "suggest_medicines" in names:
                run_one("suggest_medicines", {"symptoms": symptoms})
        final_text = _compose_patient_reply(steps)
    elif "get_appointment_insights" in names:
        lower = user_text.lower()
        if "pre_consult" in lower or "pre-consult" in lower:
            pid = re.search(r"patient_id[=:\s]+(\d+)", lower)
            run_one(
                "get_pre_consultation_summary",
                {"patient_id": int(pid.group(1)) if pid else 1, "reason": "General checkup"},
            )
        elif "prescription" in lower:
            run_one(
                "check_prescription_safety",
                {"current_medications": ["Metformin"], "treatment_need": user_text},
            )
        elif "earning" in lower:
            run_one("generate_earnings_report", {})
        else:
            run_one("get_appointment_insights", {})
        final_text = _compose_doctor_reply(steps)
    else:
        final_text = "I can help with that. Please tell me a bit more."

    working = list(messages) + [{"role": "assistant", "content": final_text}]
    return working, final_text, steps


# ── OpenAI-compatible (Groq / Ollama) ─────────────────────────

def _to_openai_tools(tools: list[dict]) -> list[dict]:
    return [
        {
            "type": "function",
            "function": {
                "name": t["name"],
                "description": t.get("description", ""),
                "parameters": t.get("input_schema") or {"type": "object", "properties": {}},
            },
        }
        for t in tools
    ]


def _openai_chat(
    base_url: str,
    api_key: str,
    model: str,
    messages: list[dict],
    tools: Optional[list[dict]] = None,
) -> dict:
    payload: dict = {"model": model, "messages": messages, "temperature": 0.2}
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    url = base_url.rstrip("/") + "/chat/completions"
    with httpx.Client(timeout=90.0) as client:
     response = client.post(url, headers=headers, json=payload)

    if response.status_code != 200:
        print("GROQ ERROR DETAILS:", response.text)

    response.raise_for_status()
    return response.json()


def _run_openai_agent_loop(
    base_url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    messages: list[dict],
    tools: list[dict],
    tool_executor: Callable[[str, dict], dict],
    max_turns: int,
    on_event: Optional[Callable[[dict], None]],
) -> tuple[list[dict], str, list[dict]]:
    openai_tools = _to_openai_tools(tools)
    working = [{"role": "system", "content": system_prompt}]
    for msg in messages:
        content = msg.get("content")
        if isinstance(content, str):
            working.append({"role": msg.get("role", "user"), "content": content})
        elif msg.get("role") == "user":
            working.append({"role": "user", "content": _last_user_text([msg]) or str(content)})

    steps: list[dict] = []
    final_text = ""

    for turn in range(max_turns):
        if on_event:
            on_event({"type": "thinking", "message": f"Agent turn {turn + 1}..."})
        data = _openai_chat(base_url, api_key, model, working, openai_tools)
        choice = data["choices"][0]["message"]
        working.append(choice)
        tool_calls = choice.get("tool_calls") or []
        if choice.get("content"):
            final_text = choice["content"]
        if not tool_calls:
            break
        for call in tool_calls:
            fn = call["function"]
            name = fn["name"]
            try:
                args = json.loads(fn.get("arguments") or "{}")
            except json.JSONDecodeError:
                args = {}
            if on_event:
                on_event({"type": "tool_start", "name": name, "input": args})
            try:
                result = tool_executor(name, args)
            except Exception as exc:
                result = {"error": str(exc)}
            step = {
                "step": len(steps) + 1,
                "name": name.replace("_", " ").title(),
                "tool": name,
                "status": "done" if "error" not in result else "error",
                "output": result,
            }
            steps.append(step)
            if on_event:
                on_event({"type": "tool_done", "name": name, "output": result, "step": step})
            working.append(
                {
                    "role": "tool",
                    "tool_call_id": call["id"],
                    "content": json.dumps(result),
                }
            )

    return working, final_text, steps


# ── Gemini ────────────────────────────────────────────────────

def _gemini_generate(system_prompt: str, user_message: str, json_mode: bool = True) -> str:
    model = settings.gemini_model
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        f"?key={settings.gemini_api_key}"
    )
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_message}]}],
    }
    if json_mode:
        payload["generationConfig"] = {"responseMimeType": "application/json"}
    with httpx.Client(timeout=90.0) as client:
        response = client.post(url, json=payload)
        response.raise_for_status()
        data = response.json()
    parts = data["candidates"][0]["content"]["parts"]
    return "".join(p.get("text", "") for p in parts)


def _gemini_function_declarations(tools: list[dict]) -> list[dict]:
    decls = []
    for t in tools:
        decls.append(
            {
                "name": t["name"],
                "description": t.get("description", ""),
                "parameters": t.get("input_schema") or {"type": "object", "properties": {}},
            }
        )
    return decls


def _run_gemini_agent_loop(
    system_prompt: str,
    messages: list[dict],
    tools: list[dict],
    tool_executor: Callable[[str, dict], dict],
    max_turns: int,
    on_event: Optional[Callable[[dict], None]],
) -> tuple[list[dict], str, list[dict]]:
    contents = []
    for msg in messages:
        role = "user" if msg.get("role") == "user" else "model"
        text = msg.get("content") if isinstance(msg.get("content"), str) else _last_user_text([msg])
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
        f"?key={settings.gemini_api_key}"
    )
    steps: list[dict] = []
    final_text = ""

    for turn in range(max_turns):
        if on_event:
            on_event({"type": "thinking", "message": f"Agent turn {turn + 1}..."})
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": contents,
            "tools": [{"function_declarations": _gemini_function_declarations(tools)}],
        }
        with httpx.Client(timeout=90.0) as client:
            response = client.post(url, json=payload)
            response.raise_for_status()
            data = response.json()
        parts = data["candidates"][0]["content"].get("parts", [])
        contents.append({"role": "model", "parts": parts})
        function_calls = [p["functionCall"] for p in parts if "functionCall" in p]
        texts = [p.get("text", "") for p in parts if p.get("text")]
        if texts:
            final_text = texts[-1]
        if not function_calls:
            break
        result_parts = []
        for call in function_calls:
            name = call["name"]
            args = call.get("args") or {}
            if on_event:
                on_event({"type": "tool_start", "name": name, "input": args})
            try:
                result = tool_executor(name, args)
            except Exception as exc:
                result = {"error": str(exc)}
            step = {
                "step": len(steps) + 1,
                "name": name.replace("_", " ").title(),
                "tool": name,
                "status": "done" if "error" not in result else "error",
                "output": result,
            }
            steps.append(step)
            if on_event:
                on_event({"type": "tool_done", "name": name, "output": result, "step": step})
            result_parts.append(
                {
                    "functionResponse": {
                        "name": name,
                        "response": result,
                    }
                }
            )
        contents.append({"role": "user", "parts": result_parts})

    return contents, final_text, steps


# ── Anthropic (optional) ──────────────────────────────────────

def _run_anthropic_agent_loop(
    system_prompt: str,
    messages: list[dict],
    tools: list[dict],
    tool_executor: Callable[[str, dict], dict],
    max_turns: int,
    on_event: Optional[Callable[[dict], None]],
) -> tuple[list[dict], str, list[dict]]:
    import anthropic

    client = anthropic.Anthropic(api_key=settings.anthropic_api_key)
    steps: list[dict] = []
    working_messages = list(messages)
    final_text = ""

    for turn in range(max_turns):
        if on_event:
            on_event({"type": "thinking", "message": f"Agent turn {turn + 1}..."})
        response = client.messages.create(
            model=settings.claude_model,
            max_tokens=2000,
            system=system_prompt,
            tools=tools,
            messages=working_messages,
        )
        assistant_content = []
        tool_results = []
        for block in response.content:
            if block.type == "text":
                final_text = block.text
                assistant_content.append({"type": "text", "text": block.text})
            elif block.type == "tool_use":
                assistant_content.append(
                    {
                        "type": "tool_use",
                        "id": block.id,
                        "name": block.name,
                        "input": block.input,
                    }
                )
                if on_event:
                    on_event({"type": "tool_start", "name": block.name, "input": block.input})
                try:
                    result = tool_executor(block.name, block.input)
                except Exception as exc:
                    result = {"error": str(exc)}
                steps.append(
                    {
                        "step": len(steps) + 1,
                        "name": block.name.replace("_", " ").title(),
                        "tool": block.name,
                        "status": "done" if "error" not in result else "error",
                        "output": result,
                    }
                )
                if on_event:
                    on_event(
                        {
                            "type": "tool_done",
                            "name": block.name,
                            "output": result,
                            "step": steps[-1],
                        }
                    )
                tool_results.append(
                    {
                        "type": "tool_result",
                        "tool_use_id": block.id,
                        "content": json.dumps(result),
                    }
                )
        working_messages.append({"role": "assistant", "content": assistant_content})
        if tool_results:
            working_messages.append({"role": "user", "content": tool_results})
            continue
        if response.stop_reason in ("end_turn", "max_tokens"):
            break
    return working_messages, final_text, steps


def call_llm_json(
    system_prompt: str,
    user_message: str,
    max_retries: int = 3,
) -> dict:
    """Call the configured LLM (or demo mock) and parse JSON."""
    provider = resolve_provider()
    if provider == "mock":
        return _mock_llm_json(system_prompt, user_message)

    last_error: Optional[Exception] = None
    prompt = user_message
    json_system = system_prompt + "\nRespond ONLY with valid JSON. No markdown fences."

    for _ in range(max_retries):
        try:
            if provider == "groq":
                data = _openai_chat(
                    "https://api.groq.com/openai/v1",
                    settings.groq_api_key,
                    settings.groq_model,
                    [
                        {"role": "system", "content": json_system},
                        {"role": "user", "content": prompt},
                    ],
                )
                raw = data["choices"][0]["message"]["content"] or ""
            elif provider == "ollama":
                data = _openai_chat(
                    settings.ollama_base_url,
                    "ollama",
                    settings.ollama_model,
                    [
                        {"role": "system", "content": json_system},
                        {"role": "user", "content": prompt},
                    ],
                )
                raw = data["choices"][0]["message"]["content"] or ""
            elif provider == "gemini":
                raw = _gemini_generate(json_system, prompt, json_mode=True)
            elif provider == "anthropic":
                import anthropic

                client = anthropic.Anthropic(api_key=settings.anthropic_api_key)
                response = client.messages.create(
                    model=settings.claude_model,
                    max_tokens=1500,
                    system=json_system,
                    messages=[{"role": "user", "content": prompt}],
                )
                raw = "".join(b.text for b in response.content if b.type == "text")
            else:
                return _mock_llm_json(system_prompt, user_message)

            return _extract_json_object(raw)
        except Exception as exc:
            last_error = exc
            prompt = (
                f"{user_message}\n\nYour previous response was invalid ({exc}). "
                "Return ONLY a valid JSON object."
            )

    raise RuntimeError(f"Failed to parse LLM JSON after {max_retries} attempts: {last_error}")


def run_agent_loop(
    system_prompt: str,
    messages: list[dict],
    tools: list[dict],
    tool_executor: Callable[[str, dict], dict],
    max_turns: int = 12,
    on_event: Optional[Callable[[dict], None]] = None,
) -> tuple[list[dict], str, list[dict]]:
    provider = resolve_provider()
    if provider == "mock":
        return _run_mock_agent_loop(messages, tools, tool_executor, on_event)
    if provider == "groq":
        return _run_openai_agent_loop(
            "https://api.groq.com/openai/v1",
            settings.groq_api_key,
            settings.groq_model,
            system_prompt,
            messages,
            tools,
            tool_executor,
            max_turns,
            on_event,
        )
    if provider == "ollama":
        return _run_openai_agent_loop(
            settings.ollama_base_url,
            "ollama",
            settings.ollama_model,
            system_prompt,
            messages,
            tools,
            tool_executor,
            max_turns,
            on_event,
        )
    if provider == "gemini":
        return _run_gemini_agent_loop(
            system_prompt, messages, tools, tool_executor, max_turns, on_event
        )
    if provider == "anthropic":
        return _run_anthropic_agent_loop(
            system_prompt, messages, tools, tool_executor, max_turns, on_event
        )
    return _run_mock_agent_loop(messages, tools, tool_executor, on_event)
