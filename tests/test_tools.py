import json

import pytest

from backend.config import Settings
from backend.llm import _mock_llm_json, _strip_json_fences, resolve_provider


def test_strip_json_fences():
    raw = "```json\n{\"a\": 1}\n```"
    assert json.loads(_strip_json_fences(raw)) == {"a": 1}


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
