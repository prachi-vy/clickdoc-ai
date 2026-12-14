from datetime import date, datetime

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import backend.health_routes as health_routes
from backend.database import Base
from backend.healthcare import reconcile_reminder_doses
from backend.models import MedicineReminder, PatientProfile, ReminderDose, User, UserRole


def _patient_headers(client, email="test@patient.com"):
    response = client.post(
        "/auth/login",
        json={"email": email, "password": "testpass"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _create_second_patient(client):
    response = client.post(
        "/auth/register",
        json={
            "email": "second@patient.com",
            "password": "testpass",
            "role": "patient",
            "name": "Second Patient",
        },
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_medical_records_are_validated_and_patient_scoped(client, tmp_path, monkeypatch):
    monkeypatch.setattr(health_routes, "MEDICAL_RECORDS_DIR", tmp_path)
    owner = _patient_headers(client)
    other = _create_second_patient(client)

    upload = client.post(
        "/medical-records",
        data={"record_type": "lab_report"},
        files={"file": ("results.pdf", b"%PDF-1.7\nprivate test record", "application/pdf")},
        headers=owner,
    )
    assert upload.status_code == 201
    record = upload.json()
    assert record["record_type"] == "lab_report"
    assert record["original_filename"] == "results.pdf"

    assert client.get("/medical-records", headers=other).json() == []
    assert client.get(f"/medical-records/{record['id']}/download", headers=other).status_code == 404
    download = client.get(f"/medical-records/{record['id']}/download", headers=owner)
    assert download.status_code == 200
    assert download.content.startswith(b"%PDF-")
    assert "private, no-store" in download.headers["cache-control"]
    assert client.delete(f"/medical-records/{record['id']}", headers=owner).status_code == 204
    assert client.get("/medical-records", headers=owner).json() == []

    invalid = client.post(
        "/medical-records",
        data={"record_type": "prescription"},
        files={"file": ("fake.pdf", b"not a pdf", "application/pdf")},
        headers=owner,
    )
    assert invalid.status_code == 415


def test_health_metrics_calculate_bmi_and_validate_blood_pressure(client):
    owner = _patient_headers(client)
    created = client.post(
        "/health/metrics",
        json={"weight_kg": 70, "height_cm": 170, "systolic_bp": 120, "diastolic_bp": 80},
        headers=owner,
    )
    assert created.status_code == 201
    metric = created.json()
    assert metric["bmi"] == 24.2

    updated = client.put(
        f"/health/metrics/{metric['id']}",
        json={"weight_kg": 72},
        headers=owner,
    )
    assert updated.status_code == 200
    assert updated.json()["bmi"] == 24.9

    invalid = client.post(
        "/health/metrics",
        json={"systolic_bp": 125},
        headers=owner,
    )
    assert invalid.status_code == 422


def test_reminder_schedule_actions_and_patient_isolation(client, monkeypatch):
    owner = _patient_headers(client)
    other = _create_second_patient(client)
    payload = {
        "medicine_name": "Prescribed medicine",
        "dosage": "1 tablet",
        "medicine_type": "Tablet",
        "frequency": "once_daily",
        "schedule_times": ["08:00"],
        "start_date": date.today().isoformat(),
        "instructions": "After food",
        "timezone": "UTC",
    }
    created = client.post("/medicine-reminders", json=payload, headers=owner)
    assert created.status_code == 201, created.text
    reminder = created.json()
    assert client.get("/medicine-reminders/notifications", headers=owner).json() == {
        "notifications_enabled": False
    }
    assert client.put(
        "/medicine-reminders/notifications",
        json={"notifications_enabled": True},
        headers=owner,
    ).json()["notifications_enabled"] is True

    assert client.get("/medicine-reminders", headers=other).json() == []
    assert client.put(
        f"/medicine-reminders/{reminder['id']}",
        json={"status": "paused"},
        headers=other,
    ).status_code == 404
    due_time = datetime.combine(date.today(), datetime.min.time()).replace(
        hour=8,
        minute=30,
    )
    monkeypatch.setattr(health_routes, "utc_now_naive", lambda: due_time)
    assert client.get(
        f"/medicine-reminders/doses/today?on={date.today().isoformat()}",
        headers=owner,
    ).json()[0]["medicine_name"] == "Prescribed medicine"

    day_doses = client.get(
        f"/medicine-reminders/doses/today?on={date.today().isoformat()}",
        headers=owner,
    ).json()
    due = client.get("/medicine-reminders/doses/due", headers=owner).json()
    assert [dose["id"] for dose in due] == [day_doses[0]["id"]]
    notification_url = (
        f"/medicine-reminders/doses/{day_doses[0]['id']}/notification-delivered"
    )
    assert client.post(notification_url, headers=owner).json()["claimed"] is True
    assert client.post(notification_url, headers=owner).json()["claimed"] is False
    assert client.get("/medicine-reminders/doses/due", headers=owner).json() == []
    action = client.post(
        f"/medicine-reminders/doses/{day_doses[0]['id']}/action",
        json={"action": "taken"},
        headers=owner,
    )
    assert action.status_code == 200
    assert action.json()["status"] == "taken"
    history = client.get("/medicine-reminders/history?days=7", headers=owner)
    assert history.status_code == 200
    assert history.json()[0]["status"] == "taken"
    stats = client.get("/medicine-reminders/stats?days=7", headers=owner).json()
    assert stats["taken"] == 1
    assert stats["adherence_percentage"] == 100

    paused = client.put(
        f"/medicine-reminders/{reminder['id']}",
        json={"status": "paused"},
        headers=owner,
    )
    assert paused.status_code == 200
    assert client.get(
        f"/medicine-reminders/doses/today?on={date.today().isoformat()}",
        headers=owner,
    ).json() == []
    assert client.put(
        "/medicine-reminders/notifications",
        json={"notifications_enabled": False},
        headers=owner,
    ).json()["notifications_enabled"] is False
    assert client.delete(f"/medicine-reminders/{reminder['id']}", headers=owner).status_code == 204


def test_medicine_orders_are_saved_and_reflected_in_dashboard(client):
    owner = _patient_headers(client)
    other = _create_second_patient(client)
    created = client.post(
        "/medicine-orders",
        json={
            "items": [
                {
                    "product_id": "demo-1",
                    "name": "Paracetamol 500 mg",
                    "brand": "Cipla",
                    "quantity": 2,
                    "unit_price": 27,
                    "image": "/images/medicines/paracetamol.png",
                }
            ],
            "delivery_inr": 40,
        },
        headers=owner,
    )
    assert created.status_code == 201
    order = created.json()
    assert order["amount_inr"] == 94
    assert order["item_count"] == 2
    assert client.get("/medicine-orders/me", headers=other).json() == []
    assert client.get(f"/medicine-orders/{order['id']}", headers=other).status_code == 404

    dashboard = client.get("/health/dashboard", headers=owner)
    assert dashboard.status_code == 200
    assert dashboard.json()["summary"]["medicine_orders"] == 1
    assert dashboard.json()["recent_orders"][0]["id"] == order["id"]


def test_signed_prescription_endpoint_only_returns_patient_records(client):
    patient = _patient_headers(client)
    doctor_login = client.post(
        "/auth/login",
        json={"email": "test@doctor.com", "password": "testpass"},
    )
    doctor = {"Authorization": f"Bearer {doctor_login.json()['access_token']}"}
    listed_doctors = client.get("/doctors").json()
    appointment = client.post(
        "/appointments",
        json={
            "doctor_id": listed_doctors[0]["id"],
            "date": date.today().isoformat(),
            "time": "10:00 AM",
            "reason": "Consultation",
        },
        headers=patient,
    )
    assert appointment.status_code == 200
    prescription = client.post(
        "/prescriptions",
        json={
            "appointment_id": appointment.json()["id"],
            "signed": True,
            "medicines": [{"name": "Verified medicine", "dosage": "1 tablet"}],
        },
        headers=doctor,
    )
    assert prescription.status_code == 200
    patient_prescriptions = client.get(
        "/medicine-reminders/prescriptions",
        headers=patient,
    )
    assert patient_prescriptions.status_code == 200
    assert patient_prescriptions.json()[0]["medicines"][0]["name"] == "Verified medicine"
    assert client.get(
        "/medicine-reminders/prescriptions",
        headers=doctor,
    ).status_code == 403


def test_backend_reconciler_materializes_and_marks_overdue_doses():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine)()
    user = User(
        email="scheduler@test.com",
        hashed_password="unused",
        role=UserRole.patient,
    )
    session.add(user)
    session.flush()
    patient = PatientProfile(user_id=user.id, name="Scheduler Test")
    session.add(patient)
    session.flush()
    reminder = MedicineReminder(
        patient_id=patient.id,
        medicine_name="Scheduled medicine",
        dosage="1 tablet",
        medicine_type="Tablet",
        frequency="once_daily",
        schedule_times=["08:00"],
        start_date=date(2025, 1, 1),
        instructions="With food",
        timezone="UTC",
        status="active",
    )
    session.add(reminder)
    session.commit()

    reconcile_reminder_doses(session, datetime(2025, 1, 1, 11, 0))

    dose = session.query(ReminderDose).one()
    assert dose.scheduled_date == date(2025, 1, 1)
    assert dose.scheduled_time == "08:00"
    assert dose.status == "missed"
    session.close()
    engine.dispose()
