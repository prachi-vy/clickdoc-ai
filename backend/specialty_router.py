from typing import Literal

Specialty = Literal[
    "Cardiologist",
    "Dermatologist",
    "General Physician",
    "Neurologist",
    "Orthopedist",
    "Emergency Physician",
    "Pulmonologist",
    "Gastroenterologist",
    "ENT",
]

SYMPTOM_SPECIALTY_WEIGHTS: dict[Specialty, list[tuple[str, float]]] = {
    "Cardiologist": [
        ("chest pain", 0.95),
        ("chest tightness", 0.92),
        ("palpitations", 0.88),
        ("shortness of breath", 0.70),
        ("sweating", 0.55),
        ("fatigue", 0.40),
    ],
    "Pulmonologist": [
        ("shortness of breath", 0.90),
        ("cough", 0.82),
        ("sore throat", 0.65),
        ("wheezing", 0.90),
        ("runny nose", 0.60),
    ],
    "Dermatologist": [
        ("rash", 0.95),
        ("hives", 0.92),
        ("itching", 0.88),
        ("skin", 0.70),
    ],
    "Neurologist": [
        ("headache", 0.82),
        ("migraine", 0.95),
        ("seizure", 0.95),
        ("dizziness", 0.75),
        ("fainting", 0.75),
        ("confusion", 0.80),
        ("blurred vision", 0.78),
    ],
    "Orthopedist": [
        ("back pain", 0.90),
        ("neck pain", 0.85),
        ("joint pain", 0.93),
        ("muscle ache", 0.80),
        ("bone", 0.75),
        ("fracture", 0.95),
        ("sprain", 0.90),
    ],
    "Gastroenterologist": [
        ("nausea", 0.78),
        ("vomiting", 0.82),
        ("diarrhea", 0.85),
        ("stomach pain", 0.88),
        ("abdominal pain", 0.90),
        ("weight loss", 0.70),
    ],
    "ENT": [
        ("ear pain", 0.95),
        ("toothache", 0.70),
        ("sore throat", 0.82),
        ("runny nose", 0.75),
    ],
    "Emergency Physician": [
        ("chest pain", 0.80),
        ("severe bleeding", 1.0),
        ("fainting", 0.90),
        ("loss of consciousness", 0.95),
        ("seizure", 0.92),
        ("shortness of breath", 0.80),
        ("confusion", 0.85),
    ],
    "General Physician": [
        ("fever", 0.85),
        ("cold", 0.80),
        ("fatigue", 0.70),
        ("weakness", 0.70),
        ("tiredness", 0.70),
    ],
}

BASELINE_SPECIALTIES: list[Specialty] = list(SYMPTOM_SPECIALTY_WEIGHTS.keys())


def match_specialties(symptoms: list[str]) -> dict[Specialty, float]:
    lowered = [s.lower() for s in (symptoms or [])]
    joined = " ".join(lowered)
    scores: dict[Specialty, float] = {s: 0.0 for s in BASELINE_SPECIALTIES}

    for specialty, rules in SYMPTOM_SPECIALTY_WEIGHTS.items():
        score = 0.0
        for keyword, weight in rules:
            if keyword in joined:
                score = max(score, weight)
        if score == 0.0:
            score = 0.35  # General fallback — consult GP first
        scores[specialty] = round(min(score, 1.0), 2)

    scores["General Physician"] = round(max(scores["General Physician"], 0.65), 2)
    return scores


def recommend_specialty(symptoms: list[str], triage_tier: str) -> Specialty:
    scores = match_specialties(symptoms)
    if triage_tier == "Emergency" and scores["Emergency Physician"] >= 0.80:
        return "Emergency Physician"
    best_specialty: Specialty = max(scores, key=lambda s: scores[s])  # type: ignore[arg-type]
    return best_specialty


def match_percentage(scores: dict[Specialty, float], specialty: str) -> int:
    return int(round(scores.get(specialty, 0.35) * 100))
