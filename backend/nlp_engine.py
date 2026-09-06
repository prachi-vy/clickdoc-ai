import re
from typing import Optional

try:
    import spacy  # type: ignore

    _SPACY_AVAILABLE = True
    try:
        _nlp = spacy.load("en_core_web_sm")
    except Exception:  # pragma: no cover - model may not be downloaded
        _nlp = None
        _SPACY_AVAILABLE = False
except Exception:  # pragma: no cover - spacy optional
    _SPACY_AVAILABLE = False
    _nlp = None


SYMPTOM_KEYWORDS = [
    "chest pain",
    "chest tightness",
    "shortness of breath",
    "difficulty breathing",
    "fever",
    "high temperature",
    "headache",
    "migraine",
    "rash",
    "hives",
    "itching",
    "cough",
    "sore throat",
    "runny nose",
    "cold",
    "back pain",
    "neck pain",
    "joint pain",
    "muscle ache",
    "nausea",
    "vomiting",
    "diarrhea",
    "stomach pain",
    "abdominal pain",
    "dizziness",
    "fainting",
    "loss of consciousness",
    "severe bleeding",
    "bleeding",
    "fatigue",
    "tiredness",
    "weakness",
    "weight loss",
    "sweating",
    "palpitations",
    "anxiety",
    "depression",
    "seizure",
    "confusion",
    "blurred vision",
    "ear pain",
    "toothache",
    "urinary pain",
]

ALLERGY_KEYWORDS = [
    "penicillin",
    "peanut",
    "nuts",
    "egg",
    "milk",
    "wheat",
    "soy",
    "shellfish",
    "fish",
    "aspirin",
    "ibuprofen",
    "sulfa",
    "latex",
    "pollen",
    "dust",
]

MEDICATION_KEYWORDS = [
    "paracetamol",
    "acetaminophen",
    "ibuprofen",
    "aspirin",
    "metformin",
    "amlodipine",
    "atorvastatin",
    "omeprazole",
    "amoxicillin",
    "azithromycin",
    "cetirizine",
    "loratadine",
    "dolo",
    "crocin",
    "insulin",
    "levocetirizine",
    "montelukast",
]


def _title_case_preserve(matches: list[str]) -> list[str]:
    return [m.strip().title() for m in matches if m and m.strip()]


def extract_entities(text: str) -> dict:
    text_lc = text.lower() if text else ""

    symptoms: list[str] = []
    for kw in SYMPTOM_KEYWORDS:
        if kw in text_lc and kw.title() not in symptoms:
            symptoms.append(kw.title())
    if not symptoms and _SPACY_AVAILABLE and _nlp is not None:
        doc = _nlp(text)
        for chunk in doc.noun_chunks:
            chunk_lc = chunk.text.lower()
            if any(
                w in chunk_lc
                for w in ("pain", "ache", "fever", "cough", "rash", "nausea", "dizziness")
            ):
                t = chunk.text.strip().title()
                if t not in symptoms:
                    symptoms.append(t)
    if not symptoms:
        symptoms = ["Unspecified Symptom"]

    severity: int = 5
    sev_match = re.search(
        r"(\b[1-9]\b|10)\s*(?:out of 10|/10|on a scale of 10|scale)",
        text,
        re.IGNORECASE,
    )
    if sev_match:
        severity = int(sev_match.group(1))
    else:
        if re.search(r"\b(severe|excruciating|unbearable|worst ever)\b", text, re.IGNORECASE):
            severity = 9
        elif re.search(r"\b(moderate|pretty bad|significant)\b", text, re.IGNORECASE):
            severity = 6
        elif re.search(r"\b(mild|slight|minor|little)\b", text, re.IGNORECASE):
            severity = 3

    duration: str = "Not specified"
    dur_match = re.search(
        r"(\d+)\s*(day|days|week|weeks|month|months|hour|hours|hr|hrs|minute|minutes|min)\b",
        text,
        re.IGNORECASE,
    )
    if dur_match:
        unit = dur_match.group(2).lower()
        if unit in ("hr", "hrs"):
            unit = "hours"
        elif unit in ("min", "minutes", "minute"):
            unit = "minutes"
        duration = f"{dur_match.group(1)} {unit}"

    allergies: list[str] = []
    allergy_context = re.search(
        r"(?:allerg(?:y|ies) to|allergic to|no known allergies|nka)\s*[:\-]?\s*([^\.]*?)(?:\.|$)",
        text,
        re.IGNORECASE,
    )
    if allergy_context:
        ctx = allergy_context.group(1).lower()
        allergies.extend(kw.title() for kw in ALLERGY_KEYWORDS if kw in ctx)
    if not allergies:
        allergies = [kw.title() for kw in ALLERGY_KEYWORDS if kw in text_lc]
    allergies = list(dict.fromkeys(allergies))

    medications: list[str] = []
    med_context = re.search(
        r"(?:(?:currently\s+)?(?:taking|on|medications?|medicine)\s*(?:include|are|is)?)\s*[:\-]?\s*([^\.]*?)(?:\.|$)",
        text,
        re.IGNORECASE,
    )
    if med_context:
        ctx = med_context.group(1).lower()
        medications.extend(kw.title() for kw in MEDICATION_KEYWORDS if kw in ctx)
    if not medications:
        medications = [kw.title() for kw in MEDICATION_KEYWORDS if kw in text_lc]
    medications = list(dict.fromkeys(medications))

    return {
        "symptoms": symptoms,
        "severity": severity,
        "duration": duration,
        "allergies": allergies,
        "medications": medications,
    }
