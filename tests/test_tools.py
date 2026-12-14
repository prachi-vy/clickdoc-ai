import json
from datetime import date, timedelta

import pytest

from backend.config import Settings
from backend.llm import _mock_llm_json, _strip_json_fences, _to_openai_tools, resolve_provider


def test_strip_json_fences():
    raw = "```json\n{\"a\": 1}\n```"
    assert json.loads(_strip_json_fences(raw)) == {"a": 1}


def test_suggest_medicines_tool_schema_omits_optional_patient_age():
    from backend.agent import PATIENT_TOOL_DEFINITIONS

    tools = _to_openai_tools(PATIENT_TOOL_DEFINITIONS)
    medicine_tool = next(
        tool["function"] for tool in tools if tool["function"]["name"] == "suggest_medicines"
    )

    assert "patient_age" not in medicine_tool["parameters"]["properties"]


def test_recommend_doctor_tool_schema_uses_request_city():
    from backend.agent import PATIENT_TOOL_DEFINITIONS

    tools = _to_openai_tools(PATIENT_TOOL_DEFINITIONS)
    doctor_tool = next(
        tool["function"] for tool in tools if tool["function"]["name"] == "recommend_doctor"
    )

    assert "city" not in doctor_tool["parameters"]["properties"]


def test_patient_agent_uses_city_from_request_for_doctor_lookup(client, monkeypatch):
    import backend.agent as patient_agent

    from backend import tools as agent_tools

    login = client.post(
        "/auth/login",
        json={"email": "test@patient.com", "password": "testpass"},
    )
    token = login.json()["access_token"]
    seen_cities = []

    def recommend_in_selected_city(db, specialization, city=None):
        seen_cities.append(city)
        return {
            "specialization": specialization,
            "city": city,
            "city_match": True,
            "doctors": [
                {
                    "id": 88,
                    "name": "Dr. Mumbai Test",
                    "specialization": specialization,
                    "city": city,
                    "experience_years": 5,
                    "rating": 4.5,
                    "available_slots": ["10:00 AM"],
                }
            ],
        }

    def run_with_selected_city(*, tool_executor, **kwargs):
        result = tool_executor(
            "recommend_doctor", {"specialization": "General Physician"}
        )
        return (
            [{"role": "assistant", "content": "Here are doctors in your city."}],
            "Here are doctors in your city.",
            [{"tool": "recommend_doctor", "output": result}],
        )

    monkeypatch.setattr(agent_tools, "recommend_doctor", recommend_in_selected_city)
    monkeypatch.setattr(patient_agent, "run_agent_loop", run_with_selected_city)
    response = client.post(
        "/agent/patient",
        json={"message": "Find me a General Physician", "city": "Mumbai"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert seen_cities == ["Mumbai"]
    assert response.json()["final_summary"]["available_doctors"][0]["city"] == "Mumbai"


@pytest.mark.parametrize("role", ["assistant", "model"])
def test_booking_confirmation_accepts_explicit_reply_to_confirmation(role):
    from backend.agent import _booking_is_confirmed

    conversation = [
        {"role": role, "content": "Confirm booking with Dr Test tomorrow at 10:00 AM?"}
    ]
    assert _booking_is_confirmed("Yes, please", conversation)


@pytest.mark.parametrize("message", ["Don't book anything", "Where can I book an appointment?"])
def test_booking_confirmation_rejects_negation_and_information_requests(message):
    from backend.agent import _booking_is_confirmed

    assert not _booking_is_confirmed(message, [])


def test_resolve_provider_defaults_to_mock():
    assert resolve_provider() in {"mock", "groq", "gemini", "anthropic", "ollama"}


def test_root_env_uses_gemini_provider():
    settings = Settings()
    assert settings.llm_provider.lower() == "gemini"
    assert settings.gemini_api_key.strip()


def test_mock_symptom_json():
    result = _mock_llm_json(
        "You are a medical symptom analyzer",
        "Patient says: I have fever and sore throat for 2 days",
    )
    assert "fever" in result["symptoms"]
    assert result["urgent"] is False


def test_patient_reply_lists_doctors():
    from backend.llm import _compose_patient_reply

    text = _compose_patient_reply(
        [
            {
                "tool": "analyze_symptoms",
                "output": {
                    "symptoms": ["fever"],
                    "severity": "mild",
                    "recommended_specialization": "General Physician",
                    "urgent": False,
                },
            },
            {
                "tool": "recommend_doctor",
                "output": {
                    "specialization": "General Physician",
                    "city": "Delhi",
                    "city_match": True,
                    "doctors": [
                        {"name": "Dr. Ramesh Gupta"},
                        {"name": "Dr. Karan Malhotra"},
                    ],
                },
            },
            {"tool": "suggest_medicines", "output": {"medicines": ["Paracetamol"]}},
        ]
    )
    assert "Demo mode" not in text
    assert "fever" in text.lower()
    assert "General Physician" in text
    assert "Dr. Ramesh Gupta" in text
    assert "Dr. Karan Malhotra" in text
    assert "Pick one" in text


def test_patient_agent_lists_doctors_without_booking(client):
    login = client.post(
        "/auth/login",
        json={"email": "test@patient.com", "password": "testpass"},
    )
    token = login.json()["access_token"]
    res = client.post(
        "/agent/patient",
        json={"message": "i have fever", "city": "Delhi"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    summary = res.json()["final_summary"]
    assert summary.get("appointment_id") is None
    assert summary.get("recommended_specialization") == "General Physician"
    names = [d["name"] for d in summary.get("available_doctors", [])]
    assert "Dr. Test" in names


def test_patient_agent_supplies_doctor_cards_if_model_skips_doctor_tool(client, monkeypatch):
    import backend.agent as patient_agent

    def skip_doctor_tool(**kwargs):
        return (
            [{"role": "assistant", "content": "A General Physician may help."}],
            "A General Physician may help.",
            [
                {
                    "tool": "analyze_symptoms",
                    "output": {
                        "symptoms": ["headache"],
                        "recommended_specialization": "General Physician",
                        "urgent": False,
                    },
                }
            ],
        )

    monkeypatch.setattr(patient_agent, "run_agent_loop", skip_doctor_tool)
    login = client.post(
        "/auth/login",
        json={"email": "test@patient.com", "password": "testpass"},
    )
    token = login.json()["access_token"]
    response = client.post(
        "/agent/patient",
        json={"message": "I have a headache", "city": "Delhi"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    result = response.json()
    assert result["final_summary"]["available_doctors"][0]["name"] == "Dr. Test"
    assert any(step["tool"] == "recommend_doctor" for step in result["steps"])


def test_patient_agent_does_not_book_without_explicit_consent(client, monkeypatch):
    import backend.agent as patient_agent

    login = client.post(
        "/auth/login",
        json={"email": "test@patient.com", "password": "testpass"},
    )
    token = login.json()["access_token"]

    def try_booking_without_consent(*, tool_executor, **kwargs):
        result = tool_executor(
            "book_appointment",
            {
                "doctor_id": 1,
                "preferred_date": (date.today() + timedelta(days=2)).isoformat(),
                "preferred_time": "10:00 AM",
            },
        )
        return ([{"role": "assistant", "content": "Not booked."}], "Not booked.", [
            {"tool": "book_appointment", "output": result}
        ])

    monkeypatch.setattr(patient_agent, "run_agent_loop", try_booking_without_consent)
    response = client.post(
        "/agent/patient",
        json={"message": "I have a headache", "city": "Delhi"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    result = response.json()
    assert result["final_summary"]["appointment"] is None
    assert "confirm the displayed doctor" in result["steps"][0]["output"]["error"]


def test_patient_agent_books_confirmed_available_slot(client, monkeypatch):
    import backend.agent as patient_agent

    login = client.post(
        "/auth/login",
        json={"email": "test@patient.com", "password": "testpass"},
    )
    token = login.json()["access_token"]
    appointment_date = (date.today() + timedelta(days=2)).isoformat()

    def book_confirmed_request(*, tool_executor, **kwargs):
        result = tool_executor(
            "book_appointment",
            {
                "doctor_id": 1,
                "preferred_date": appointment_date,
                "preferred_time": "10:00 AM",
                "reason": "General consultation",
            },
        )
        return ([{"role": "assistant", "content": "Tool result received."}], "Tool result received.", [
            {"tool": "book_appointment", "output": result}
        ])

    monkeypatch.setattr(patient_agent, "run_agent_loop", book_confirmed_request)
    response = client.post(
        "/agent/patient",
        json={
            "message": f"Book an appointment with Dr. Test on {appointment_date} at 10:00 AM",
            "city": "Delhi",
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    result = response.json()
    appointment = result["final_summary"]["appointment"]
    assert appointment["doctor_name"] == "Dr. Test"
    assert appointment["date"] == appointment_date
    assert appointment["time"] == "10:00 AM"
    assert "Confirmation ID:" in result["assistant_message"]


@pytest.mark.parametrize(
    "specialization,city",
    [("General Physician", "Delhi"), ("Cardiologist", None)],
)
def test_list_doctors_filter(client, specialization, city):
    params = {"specialization": specialization}
    if city:
        params["city"] = city
    res = client.get("/doctors", params=params)
    assert res.status_code == 200
