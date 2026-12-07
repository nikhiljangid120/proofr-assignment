# FoundersMap - Cold-Emailing Tool for Indian Startups

A full-stack, **zero-API-key** cold outreach tool modeled on the [Mapped](https://mpped.com) workflow, adapted for **35 curated Indian startups and their founders**.

Built with **FastAPI + PyMuPDF + scikit-learn + dnspython + SQLite** on the backend and **React + TypeScript + Tailwind CSS** on the frontend.

---

## Architecture & Workflow

```text
[React + Vite UI (5173)]  ──proxy /api──▶  [FastAPI Backend (8000)]
   1. Background (PDF* + Qs)                    ├── resume_parser.py   (PyMuPDF + 5MB/magic-byte check)
   2. Ranked Founders (35)                      ├── matcher.py         (Cached TF-IDF + skill/hub ranker)
   3. Review & Safe Send                        ├── email_finder.py    (Patterns + live DNS MX/SPF)
   4. Outreach Tracker                          ├── email_generator.py (Grounded 4-style synthesis)
                                                └── main.py            (Ethereal/Gmail SMTP + SQLite + .eml)
```

### Key Features
1. **Compulsory Resume Extraction (`PyMuPDF` + Local NLP)**
   - Upload any `.pdf` or `.txt` resume (enforced 5 MB limit + `%PDF-` signature validation) or click **Load Sample Resume**.
   - Extracts school, degree, past companies, 39+ technical skills, and project highlights locally with zero external LLM APIs.
2. **Ranked Indian Startup & Founder Matching (`scikit-learn`)**
   - Ranks 35 curated Indian startups (AI Agents, Developer Tools, Fintech, SaaS, Career-Tech, DeepTech) using exact stack overlap (42%) + cached bigram TF-IDF cosine similarity (33%) + city/interest signals (25%).
3. **Founder Profile View & Live DNS Verification (`dnspython`)**
   - Split-screen **Review & Send** + **Founder Profile** view (experience timeline, education, shared connections, tech stack, and recent signals).
   - Live DNS `MX` + `SPF` lookup identifies the mail provider (`Google Workspace`, `Microsoft 365`, `Zoho Mail`) and confidence level.
4. **Grounded Email Drafting & Safe Test-Send**
   - Drafts personalized emails (`Default`, `Shorter`, `Technical`, `Story`) strictly from verified common ground.
   - **Assignment Safety Lock:** Real founders are **never** emailed.
   - **Ethereal Free SMTP (Default):** Auto-provisions a zero-API-key test inbox, sends over real TLS SMTP with your resume attached, and returns a live **Open Ethereal Inbox** link + downloadable `.eml`.
   - **Real Gmail Delivery (Optional):** Toggle **"Deliver to my real Gmail inbox"** in Step 3 with your Gmail App Password (never stored) to deliver to your own inbox.
5. **Outreach Pipeline Tracker (`SQLite`)**
   - Track status (`Test Sent`, `Follow-up Due`, `Replied`, `Interviewing`, `Archived`), download `.eml`, open Ethereal previews, and save follow-up notes.

---

## Quick Start (Local Setup)

### 1. Backend (FastAPI)
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Project Structure
```text
proofr-outreach/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI routes, SQLite tracker, Ethereal/Gmail SMTP
│   │   ├── resume_parser.py     # PyMuPDF PDF extraction & structured fact parser
│   │   ├── matcher.py           # Cached TF-IDF + skill/hub/interest ranking
│   │   ├── email_finder.py      # Pattern generator + live DNS MX/SPF lookup
│   │   └── email_generator.py   # Grounded email synthesis (4 styles)
│   ├── data/
│   │   └── indian_startups.json # 35 curated Indian startups & founders
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── App.tsx              # 4-step Mapped-inspired UI
│       └── types.ts
└── .gitignore
```
