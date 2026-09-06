import math
from typing import TypedDict


class NoShowInput(TypedDict):
    lead_time_days: int
    day_of_week: int
    previous_cancellations: int
    triage_urgency_level: int


class NoShowPrediction(TypedDict):
    no_show_probability: float
    is_high_risk: bool


HIGH_RISK_THRESHOLD = 0.45


def _sigmoid(x: float) -> float:
    if x >= 0:
        return 1.0 / (1.0 + math.exp(-x))
    exp_x = math.exp(x)
    return exp_x / (1.0 + exp_x)


def predict_noshow(
    lead_time_days: int,
    day_of_week: int,
    previous_cancellations: int,
    triage_urgency_level: int,
) -> NoShowPrediction:
    lead = max(0, int(lead_time_days))
    dow = int(day_of_week) % 7
    cancels = max(0, int(previous_cancellations))
    urgency = max(1, min(4, int(triage_urgency_level)))

    weekend_penalty = 0.15 if dow >= 5 else 0.0

    logit = (
        lead * 0.045
        + cancels * 0.55
        + weekend_penalty
        - urgency * 0.18
        - 0.30
    )

    probability = round(_sigmoid(logit), 2)
    return {
        "no_show_probability": probability,
        "is_high_risk": bool(probability > HIGH_RISK_THRESHOLD),
    }
