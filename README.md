# ClickDoc — AI Healthcare Platform

Full-stack demo: React frontend, FastAPI backend, SQLite persistence, JWT auth, and an **AI agent** that orchestrates symptom triage, doctor matching, booking, and doctor-side clinical tools.

By default it runs in **free demo mode** (no paid API). You can optionally plug in a free Groq or Gemini key.

## Architecture

```mermaid
flowchart LR
  subgraph Frontend
    UI[React + Vite]
  end
  subgraph Backend
    API[FastAPI]
    Agent[Agent Orchestrator]
    Tools[Tool Layer]
    DB[(SQLite / Postgres)]
  end
  LLM[Groq / Gemini / demo mode]

  UI -->|REST + SSE| API
  API --> Agent
  Agent -->|tool-use loop| LLM
  Agent --> Tools
  Tools --> DB
  Tools --> LLM
```

## Features

- **End-to-end patient flow**: multi-turn chat → symptom analysis → doctor recommendation → medicine suggestions → appointment booking (persisted)
- **Doctor console**: appointment insights, pre-consult briefings, prescription safety, earnings reports
- **Agentic AI**: the model (or free demo mode) decides which tools to call
- **Streaming UI**: SSE shows agent steps in real time
- **Auth**: JWT login for patient and doctor roles
- **CRUD**: profile updates, cancel/reschedule appointments, doctor slot management
- **Editable prompts**: `prompts.yaml` hot-reloaded via API

## Quick start (local)

### 1. Backend

```bash
cd clickdoc2org-main
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Works with no API key (demo mode). Optional free keys: GROQ_API_KEY or GEMINI_API_KEY
uvicorn backend.main:app --reload
```

API: http://localhost:8000/docs

**Demo accounts**

| Role    | Email                   | Password  |
|---------|-------------------------|-----------|
| Patient | patient@clickdoc.demo   | demo1234  |
| Doctor  | doctor@clickdoc.demo    | demo1234  |

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

App: http://localhost:5173 (proxies `/api` → backend)

### 3. Docker

```bash
cp .env.example .env
docker compose up --build
```

## Environment variables

| Variable | Description |
|----------|-------------|
| `LLM_PROVIDER` | `auto` (default), `mock`, `groq`, `gemini`, `ollama`, `anthropic` |
| `GROQ_API_KEY` | Optional free key from https://console.groq.com |
| `GEMINI_API_KEY` | Optional free key from Google AI Studio |
| `ANTHROPIC_API_KEY` | Optional paid Claude key |
| `DATABASE_URL` | Default `sqlite:///./clickdoc.db` |
| `JWT_SECRET` | Change in production |
| `CORS_ORIGINS` | Frontend URL(s), comma-separated |

## Tests

```bash
pytest
```

## Deploy

### Backend (Render / Railway / Fly.io)

- Build: `pip install -r requirements.txt`
- Start: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
- Set env vars from `.env.example`
- Use Postgres: `DATABASE_URL=postgresql://...`

### Frontend (Vercel / Netlify)

```bash
cd frontend && npm run build
```

Set `VITE_API_URL=https://your-backend.onrender.com`

## Project structure

```
backend/          FastAPI app, agent, tools, SQLAlchemy models
frontend/         React UI (consolidated — replaces old static HTML)
prompts.yaml      Editable agent prompts
data.json         Seed data for doctors, patients, medicines
legacy/           Old static HTML mockups (archived)
tests/            pytest suite
```

## AI agent design

The patient agent runs a **tool-use loop** (`backend/agent.py` + `backend/llm.py`):

1. User sends a message (multi-turn session stored in DB)
2. Claude chooses tools: `analyze_symptoms`, `recommend_doctor`, `suggest_medicines`, `book_appointment`, `generate_clinical_note`
3. Tool results are fed back until Claude finishes
4. Steps stream to the UI via SSE (`POST /agent/patient/stream`)

JSON outputs include retry/validation in `call_llm_json()`.

## License

MIT — demo / portfolio project.
