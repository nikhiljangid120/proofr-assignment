import json
import os
import re
import smtplib
import sqlite3
from datetime import datetime, timezone
from email.message import EmailMessage
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

from .email_finder import verify_domain_and_find_email
from .email_generator import generate_personalized_email
from .matcher import rank_startups
from .resume_parser import extract_text_from_pdf, parse_user_profile

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = BASE_DIR / "data" / "indian_startups.json"
DB_PATH = BASE_DIR / "proofr_outreach.db"
SENT_TESTS_DIR = BASE_DIR / "sent_tests"
UPLOADS_DIR = BASE_DIR / "uploads"
SENT_TESTS_DIR.mkdir(exist_ok=True)
UPLOADS_DIR.mkdir(exist_ok=True)

MAX_RESUME_BYTES = 5 * 1024 * 1024  # 5 MB upload cap
ALLOWED_STATUSES = {"Test Sent", "Follow-up Due", "Replied", "Interviewing", "Archived"}
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")

_ETHEREAL_CREDS: Optional[Dict[str, Any]] = None

app = FastAPI(title="Proofr Cold-Emailing Tool API", version="1.1.0")

cors_origins = os.environ.get(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in cors_origins if o.strip()],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type"],
)


def _get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _init_db() -> None:
    conn = _get_db()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS outreach (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            startup_id TEXT NOT NULL,
            founder_name TEXT NOT NULL,
            company TEXT NOT NULL,
            role TEXT NOT NULL,
            inferred_email TEXT NOT NULL,
            test_recipient TEXT NOT NULL,
            subject TEXT NOT NULL,
            body TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Test Sent',
            delivery_mode TEXT NOT NULL DEFAULT 'Local EML Preview',
            eml_path TEXT,
            preview_url TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    # Migrate older DBs missing preview_url column
    cols = {r[1] for r in conn.execute("PRAGMA table_info(outreach)").fetchall()}
    if "preview_url" not in cols:
        conn.execute("ALTER TABLE outreach ADD COLUMN preview_url TEXT DEFAULT ''")
    conn.commit()
    conn.close()


_init_db()


@lru_cache(maxsize=1)
def _load_startups() -> List[Dict[str, Any]]:
    with open(DATA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def _sanitize_header(value: str) -> str:
    """Prevent CRLF email header injection."""
    return re.sub(r"[\r\n]+", " ", value).strip()


def _get_ethereal_account() -> Optional[Dict[str, Any]]:
    """Auto-provision a zero-cost, zero-API-key Ethereal SMTP test inbox."""
    global _ETHEREAL_CREDS
    if _ETHEREAL_CREDS:
        return _ETHEREAL_CREDS
    try:
        resp = httpx.post(
            "https://api.nodemailer.com/user",
            json={"requestor": "foundersmap-proofr", "version": "1.1.0"},
            timeout=6.0,
        )
        if resp.status_code == 200:
            _ETHEREAL_CREDS = resp.json()
            return _ETHEREAL_CREDS
    except Exception:
        return None
    return None


SAMPLE_RESUME_TEXT = """NIKHIL JANGID
nikhiljangid343@gmail.com
SUMMARY
Full-Stack & AI Engineer (B.Tech CSE, 2026) specializing in production-ready backend systems and Agentic AI/RAG architectures using TypeScript, NestJS, React, and Kubernetes.
EXPERIENCE
SDE Intern | Wisflux Tech Labs Pvt. Ltd. | Jaipur, Rajasthan | Jun 2026 - Aug 2026
• Developed backend REST APIs using NestJS, TypeORM, and PostgreSQL
• Built a document RAG pipeline featuring PDF ingestion, 384-dim vector embeddings, pgvector retrieval
Frontend Developer Intern | Celebal Technologies | Remote | May 2025 - Jul 2025
• Built a shipment delivery web interface using React.js and Tailwind CSS
PROJECTS
Unified MCP Gateway: Agentic Tool Orchestration Platform (Kubernetes K3s, NestJS, React, PostgreSQL, Docker, MCP)
RAG Chatbot: Document Q&A System (NestJS, React, PostgreSQL, pgvector, BM25, SSE, Docker)
EDUCATION
Amity University, Rajasthan - B.Tech in Computer Science and Engineering (CGPA: 8.48, Jun 2026)
ACHIEVEMENTS
• IEEE SEISAE 2026 Research Publication
• 1st Prize Hackathon Winner
• 500+ DSA problems solved on LeetCode & GeeksforGeeks
• GSSoC 2025 Open Source Contributor
TECHNICAL SKILLS
TypeScript, JavaScript, Python, C++, SQL, React, Next.js, Tailwind CSS, Node.js, NestJS, PostgreSQL, pgvector, Docker, Kubernetes, MCP, RAG, Hybrid Search, REST APIs, SSE"""


class MatchRequest(BaseModel):
    profile: Dict[str, Any]


class EmailGenerateRequest(BaseModel):
    profile: Dict[str, Any]
    startup_id: str
    style: str = "default"
    matched_skills: Optional[List[str]] = None
    primary_connection: Optional[str] = None


class TestSendRequest(BaseModel):
    startup_id: str
    founder_name: str
    company: str
    role: str
    inferred_email: str
    test_recipient: str
    subject: str
    body: str
    attach_filename: Optional[str] = None
    smtp_user: Optional[str] = None
    smtp_app_password: Optional[str] = None


class OutreachUpdateRequest(BaseModel):
    status: Optional[str] = None
    notes: Optional[str] = None


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "startups_count": len(_load_startups()),
        "smtp_env_configured": bool(os.environ.get("SMTP_HOST") and os.environ.get("SMTP_USER")),
    }


@app.get("/api/startups")
def list_startups() -> Dict[str, Any]:
    startups = _load_startups()
    return {"count": len(startups), "startups": startups}


@app.post("/api/profile/extract")
async def extract_profile(
    resume: Optional[UploadFile] = File(default=None),
    resume_text: str = Form(default=""),
    name: str = Form(default=""),
    hometown: str = Form(default=""),
    outside_work: str = Form(default=""),
    interests: str = Form(default=""),
    use_sample: bool = Form(default=False),
) -> Dict[str, Any]:
    text = resume_text.strip()
    filename = ""
    saved_upload_name = ""

    if resume is not None and resume.filename:
        safe_name = Path(resume.filename).name
        raw_bytes = await resume.read(MAX_RESUME_BYTES + 1)
        if len(raw_bytes) > MAX_RESUME_BYTES:
            raise HTTPException(status_code=413, detail="Resume file exceeds 5 MB limit.")
        if safe_name.lower().endswith(".pdf"):
            if not raw_bytes.startswith(b"%PDF-"):
                raise HTTPException(status_code=400, detail="Invalid PDF file signature.")
            text = extract_text_from_pdf(raw_bytes)
            filename = safe_name
            saved_upload_name = f"latest_{re.sub(r'[^A-Za-z0-9._-]', '_', safe_name)}"
            (UPLOADS_DIR / saved_upload_name).write_bytes(raw_bytes)
        elif safe_name.lower().endswith(".txt"):
            text = raw_bytes.decode("utf-8", errors="ignore")
            filename = safe_name
            saved_upload_name = f"latest_{re.sub(r'[^A-Za-z0-9._-]', '_', safe_name)}"
            (UPLOADS_DIR / saved_upload_name).write_bytes(raw_bytes)
        else:
            raise HTTPException(status_code=400, detail="Only .pdf or .txt resumes are supported.")
    elif use_sample:
        text = SAMPLE_RESUME_TEXT
        filename = "Sample_FullStack_AI_Resume.pdf"
    elif not text:
        raise HTTPException(
            status_code=400,
            detail="Resume attachment is required. Upload a PDF/TXT resume or load the sample resume.",
        )

    if not text.strip():
        raise HTTPException(status_code=400, detail="Could not extract readable text from the resume.")

    profile = parse_user_profile(
        resume_text=text,
        name=name,
        hometown=hometown,
        outside_work=outside_work,
        interests_text=interests,
    )
    profile["source_filename"] = filename or "Manual Resume"
    profile["attach_filename"] = saved_upload_name
    return {"profile": profile}


@app.post("/api/match")
def match_founders(req: MatchRequest) -> Dict[str, Any]:
    if not req.profile or not req.profile.get("from_resume"):
        raise HTTPException(status_code=400, detail="A parsed resume profile is required before matching.")
    startups = _load_startups()
    ranked = rank_startups(req.profile, startups)
    return {"count": len(ranked), "ranked_founders": ranked}


@app.get("/api/email-verify/{startup_id}")
def verify_founder_email(startup_id: str) -> Dict[str, Any]:
    startups = _load_startups()
    match = next((s for s in startups if s["id"] == startup_id), None)
    if not match:
        raise HTTPException(status_code=404, detail="Startup not found")
    return verify_domain_and_find_email(match["founder_name"], match["domain"])


@app.post("/api/email/generate")
def generate_email(req: EmailGenerateRequest) -> Dict[str, Any]:
    startups = _load_startups()
    startup = next((s for s in startups if s["id"] == req.startup_id), None)
    if not startup:
        raise HTTPException(status_code=404, detail="Startup not found")

    enriched = dict(startup)
    if req.matched_skills is not None:
        enriched["matched_skills"] = req.matched_skills
    if req.primary_connection is not None:
        enriched["primary_connection"] = req.primary_connection

    draft = generate_personalized_email(req.profile, enriched, style=req.style)
    email_info = verify_domain_and_find_email(startup["founder_name"], startup["domain"])
    return {
        "draft": draft,
        "email_verification": email_info,
    }


@app.post("/api/outreach/test-send")
def test_send_email(req: TestSendRequest) -> Dict[str, Any]:
    """
    Safety-locked test send: NEVER sends to real founders.
    1) If user provides Gmail SMTP credentials (or env vars), sends directly to `test_recipient` (real inbox).
    2) Otherwise auto-provisions a free Ethereal SMTP test account (zero API keys) and sends over real SMTP,
       returning a live `preview_url` + saving a local RFC-2822 .eml archive.
    """
    recipient = _sanitize_header(req.test_recipient)
    if not EMAIL_RE.match(recipient):
        raise HTTPException(status_code=400, detail="Valid test_recipient email is required.")

    clean_subject = _sanitize_header(req.subject)
    clean_founder = _sanitize_header(req.founder_name)
    clean_inferred = _sanitize_header(req.inferred_email)

    now = datetime.now(timezone.utc).isoformat()
    msg = EmailMessage()
    msg["Subject"] = f"[TEST SEND] {clean_subject}"
    msg["To"] = recipient
    msg["X-Intended-Founder"] = f"{clean_founder} <{clean_inferred}> (NOT SENT - ASSIGNMENT SAFETY)"
    msg.set_content(
        f"[ASSIGNMENT TEST SEND - NOT SENT TO REAL FOUNDER ({clean_inferred})]\n\n"
        f"{req.body}"
    )

    # Attach uploaded resume if present
    if req.attach_filename:
        safe_attach = Path(req.attach_filename).name
        attach_path = UPLOADS_DIR / safe_attach
        if attach_path.exists() and attach_path.is_file():
            maintype, subtype = ("application", "pdf") if safe_attach.lower().endswith(".pdf") else ("text", "plain")
            msg.add_attachment(
                attach_path.read_bytes(),
                maintype=maintype,
                subtype=subtype,
                filename=safe_attach.replace("latest_", ""),
            )

    delivery_mode = "Local RFC-2822 .eml Saved"
    preview_url = ""

    # Priority 1: User-provided Gmail SMTP (in-request, never persisted) or env SMTP
    smtp_host = os.environ.get("SMTP_HOST") or ("smtp.gmail.com" if (req.smtp_user and req.smtp_app_password) else "")
    smtp_user = req.smtp_user or os.environ.get("SMTP_USER", "")
    smtp_pass = req.smtp_app_password or os.environ.get("SMTP_PASS", "")
    smtp_port = int(os.environ.get("SMTP_PORT", "587"))

    if smtp_host and smtp_user and smtp_pass:
        msg["From"] = _sanitize_header(smtp_user)
        try:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                server.starttls()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            delivery_mode = f"Delivered via Gmail/SMTP to {recipient}"
        except Exception as e:
            delivery_mode = f"SMTP Error (saved .eml locally): {str(e)[:80]}"
    else:
        # Priority 2: Free Ethereal SMTP test inbox (zero API keys, real SMTP handshake + web preview)
        eth = _get_ethereal_account()
        if eth:
            msg["From"] = eth["user"]
            try:
                with smtplib.SMTP(eth["smtp"]["host"], eth["smtp"]["port"], timeout=10) as server:
                    if not eth["smtp"].get("secure"):
                        server.starttls()
                    server.login(eth["user"], eth["pass"])
                    server.send_message(msg)
                delivery_mode = "Sent via Ethereal SMTP Test Server (Free Web Inbox)"
                preview_url = f"https://ethereal.email/login?user={eth['user']}&pass={eth['pass']}"
            except Exception as e:
                delivery_mode = f"Local .eml Saved (Ethereal fallback: {str(e)[:50]})"
        else:
            msg["From"] = "outreach-test@localhost"

    eml_filename = f"{re.sub(r'[^A-Za-z0-9_-]', '', req.startup_id)}_{int(datetime.now().timestamp())}.eml"
    eml_path = SENT_TESTS_DIR / eml_filename
    eml_path.write_bytes(msg.as_bytes())

    conn = _get_db()
    cur = conn.execute(
        """
        INSERT INTO outreach (
            startup_id, founder_name, company, role, inferred_email,
            test_recipient, subject, body, status, delivery_mode, eml_path, preview_url, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            req.startup_id,
            clean_founder,
            req.company,
            req.role,
            clean_inferred,
            recipient,
            clean_subject,
            req.body,
            "Test Sent",
            delivery_mode,
            eml_filename,
            preview_url,
            "Test send verified via safe assignment sandbox.",
            now,
            now,
        ),
    )
    conn.commit()
    new_id = cur.lastrowid
    row = conn.execute("SELECT * FROM outreach WHERE id = ?", (new_id,)).fetchone()
    conn.close()
    return {"item": dict(row)}


@app.get("/api/outreach")
def list_outreach() -> Dict[str, Any]:
    conn = _get_db()
    rows = conn.execute("SELECT * FROM outreach ORDER BY id DESC").fetchall()
    conn.close()
    return {"items": [dict(r) for r in rows]}


@app.get("/api/outreach/{item_id}/eml")
def download_eml(item_id: int):
    conn = _get_db()
    row = conn.execute("SELECT eml_path FROM outreach WHERE id = ?", (item_id,)).fetchone()
    conn.close()
    if not row or not row["eml_path"]:
        raise HTTPException(status_code=404, detail="EML file not found")
    safe_file = SENT_TESTS_DIR / Path(row["eml_path"]).name
    if not safe_file.exists():
        raise HTTPException(status_code=404, detail="EML file missing on disk")
    return FileResponse(safe_file, media_type="message/rfc822", filename=safe_file.name)


@app.patch("/api/outreach/{item_id}")
def update_outreach(item_id: int, req: OutreachUpdateRequest) -> Dict[str, Any]:
    if req.status is not None and req.status not in ALLOWED_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {sorted(ALLOWED_STATUSES)}")
    conn = _get_db()
    existing = conn.execute("SELECT * FROM outreach WHERE id = ?", (item_id,)).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=404, detail="Outreach record not found")

    new_status = req.status if req.status is not None else existing["status"]
    new_notes = req.notes if req.notes is not None else existing["notes"]
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "UPDATE outreach SET status = ?, notes = ?, updated_at = ? WHERE id = ?",
        (new_status, new_notes, now, item_id),
    )
    conn.commit()
    updated = conn.execute("SELECT * FROM outreach WHERE id = ?", (item_id,)).fetchone()
    conn.close()
    return {"item": dict(updated)}


@app.delete("/api/outreach/{item_id}")
def delete_outreach(item_id: int) -> Dict[str, Any]:
    conn = _get_db()
    conn.execute("DELETE FROM outreach WHERE id = ?", (item_id,))
    conn.commit()
    conn.close()
    return {"deleted": item_id}
