import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.auth import hash_password
from backend.database import Base, get_db
from backend.main import app
from backend.models import DoctorProfile, PatientProfile, User, UserRole


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(bind=engine)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    patient_user = User(
        email="test@patient.com",
        hashed_password=hash_password("testpass"),
        role=UserRole.patient,
    )
    doctor_user = User(
        email="test@doctor.com",
        hashed_password=hash_password("testpass"),
        role=UserRole.doctor,
    )
    db.add_all([patient_user, doctor_user])
    db.flush()

    doctor = DoctorProfile(
        user_id=doctor_user.id,
        legacy_id="DTEST",
        name="Dr. Test",
        specialization="General Physician",
        city="Delhi",
        experience_years=5,
        rating=4.5,
        available_slots=["10:00 AM"],
    )
    patient = PatientProfile(
        user_id=patient_user.id,
        legacy_id="PTEST",
        name="Test Patient",
        age=30,
        city="Delhi",
        medications=[],
        allergies=[],
    )
    db.add_all([doctor, patient])
    db.commit()
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
