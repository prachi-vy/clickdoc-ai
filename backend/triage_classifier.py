from typing import Literal

TriageTier = Literal["Emergency", "Urgent", "Routine", "Follow-up"]

TIER_ORDER: dict[str, int] = {
    "Emergency": 0,
    "Urgent": 1,
    "Routine": 2,
    "Follow-up": 3,
}

URGENCY_LEVEL: dict[str, int] = {
    "Emergency": 4,
    "Urgent": 3,
    "Routine": 2,
    "Follow-up": 1,
}

EMERGENCY_RED_FLAGS = [
    "chest pain",
    "chest tightness",
    "shortness of breath",
    "difficulty breathing",
    "severe bleeding",
    "fainting",
    "loss of consciousness",
    "seizure",
    "palpitations",
    "confusion",
]

URGENT_SYMPTOMS = [
    "fever",
    "high temperature",
    "vomiting",
    "severe bleeding".lower(),  # noqa: SIM112 - kept for clarity
    "abdominal pain",
    "stomach pain",
    "ear pain",
    "urinary pain",
]


def urgency_level_from_tier(tier: TriageTier) -> int:
    return URGENCY_LEVEL[tier]


def classify_triage(
    symptoms: list[str],
    severity: int,
    duration: str | None = None,
) -> TriageTier:
    lowered = [s.lower() for s in (symptoms or [])]

    if any(flag in " ".join(lowered) for flag in EMERGENCY_RED_FLAGS) or severity >= 8:
        return "Emergency"

    if severity >= 6 or any(s in lowered for s in URGENT_SYMPTOMS):
        return "Urgent"

    if severity <= 2:
        return "Follow-up"

    return "Routine"
