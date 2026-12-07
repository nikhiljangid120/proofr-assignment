import re
from typing import Any, Dict, List
import fitz  # PyMuPDF

SKILL_TAXONOMY = [
    "TypeScript", "JavaScript", "Python", "Go", "Rust", "C++", "Java", "SQL",
    "React", "React.js", "Next.js", "Tailwind CSS", "Zustand", "HTML5", "CSS3",
    "Node.js", "NestJS", "Express.js", "FastAPI", "Django", "Flask",
    "PostgreSQL", "pgvector", "MySQL", "MongoDB", "Redis", "Prisma", "TypeORM",
    "Docker", "Kubernetes", "K3s", "Azure", "AWS", "GCP", "Linux", "Render",
    "RAG", "RAG Pipelines", "MCP", "Model Context Protocol", "LLM Tool Calling",
    "LLM", "Agentic AI", "Hybrid Search", "BM25", "Vector Search", "SSE",
    "REST APIs", "GraphQL", "JWT", "WebSockets", "Git", "GitHub",
    "Open Source", "DSA", "AI Agents", "NLP", "Machine Learning",
]

CANONICAL_MAP = {
    "react.js": "React",
    "model context protocol": "MCP",
    "rag pipelines": "RAG",
    "k3s": "Kubernetes",
}


def extract_text_from_pdf(file_bytes: bytes) -> str:
    """Extract clean plain text from an uploaded PDF using PyMuPDF (zero API keys)."""
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    pages = [page.get_text("text") for page in doc]
    doc.close()
    return "\n".join(pages).strip()


def _extract_skills(text: str) -> List[str]:
    lower = text.lower()
    found: List[str] = []
    seen = set()
    for skill in SKILL_TAXONOMY:
        pattern = r"(?<![a-z0-9])" + re.escape(skill.lower()) + r"(?![a-z0-9])"
        if re.search(pattern, lower):
            canon = CANONICAL_MAP.get(skill.lower(), skill)
            if canon.lower() not in seen:
                seen.add(canon.lower())
                found.append(canon)
    return found


def _extract_education(text: str) -> Dict[str, str]:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    school = ""
    degree = ""
    cgpa = ""
    grad_year = ""

    for i, ln in enumerate(lines):
        if any(k in ln.lower() for k in ["university", "institute", "iit ", "nit ", "bits ", "college"]):
            if not school and len(ln) < 140:
                school = re.split(r"\s{2,}|\t|-|Aug|May|Jun|20\d{2}", ln)[0].strip(" -–|,")
                if i + 1 < len(lines) and any(d in lines[i + 1].lower() for d in ["b.tech", "b.e", "bachelor", "m.tech", "master", "b.s", "b.sc"]):
                    degree = re.split(r"CGPA|GPA|\d\.\d", lines[i + 1])[0].strip(" -–|,")
        if "b.tech" in ln.lower() or "bachelor" in ln.lower() or "computer science" in ln.lower():
            if not degree and len(ln) < 100:
                degree = re.split(r"CGPA|GPA", ln)[0].strip(" -–|,")
        m_cgpa = re.search(r"CGPA[:\s]+(\d+\.\d+)", ln, re.I)
        if m_cgpa:
            cgpa = m_cgpa.group(1)
        m_year = re.search(r"(202[4-9]|2030)", ln)
        if m_year and ("grad" in ln.lower() or "aug" in ln.lower() or "jun" in ln.lower() or "b.tech" in ln.lower() or "cse" in ln.lower()):
            grad_year = m_year.group(1)

    return {
        "school": school or "University / Engineering",
        "degree": degree or "B.Tech Computer Science",
        "cgpa": cgpa,
        "graduation_year": grad_year or "2026",
    }


def _extract_companies(text: str) -> List[str]:
    companies: List[str] = []
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    in_exp = False
    for i, ln in enumerate(lines):
        low = ln.lower()
        if low in ("experience", "work experience", "internships"):
            in_exp = True
            continue
        if in_exp and low in ("projects", "education", "skills", "technical skills", "achievements", "achievements & publications"):
            break
        if in_exp:
            if any(k in low for k in ["pvt", "ltd", "labs", "technologies", "inc", "corp", "studio", "ai", "solutions", "systems"]):
                clean = re.split(r"\s{2,}|\t|Jaipur|Bengaluru|Mumbai|Remote|Delhi", ln)[0].strip(" -–|,")
                if "|" in clean:
                    parts = [p.strip() for p in clean.split("|") if p.strip()]
                    clean = next((p for p in parts if not any(r in p.lower() for r in ["intern", "engineer", "developer"])), parts[-1])
                if 3 < len(clean) < 55 and not re.search(r"^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+20\d{2}", clean, re.I) and clean not in companies:
                    companies.append(clean)
            elif any(role in low for role in ["intern", "engineer", "developer"]) and i + 1 < len(lines):
                nxt = re.split(r"\s{2,}|\t|Jaipur|Bengaluru|Mumbai|Remote|Delhi", lines[i + 1])[0].strip(" -–|,")
                if 3 < len(nxt) < 55 and not nxt.startswith("•") and not re.search(r"^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+20\d{2}", nxt, re.I) and nxt not in companies:
                    companies.append(nxt)
    return companies[:5]


def _extract_highlights(text: str) -> List[str]:
    highlights: List[str] = []
    for ln in text.splitlines():
        s = ln.strip("•- \t")
        if any(k in s.lower() for k in ["ieee", "hackathon", "500+", "leetcode", "gssoc", "open source", "mcp gateway", "rag chatbot", "5,000+"]):
            if 12 < len(s) < 130:
                highlights.append(s)
    return highlights[:4]


def parse_user_profile(
    resume_text: str,
    name: str = "",
    hometown: str = "",
    outside_work: str = "",
    interests_text: str = "",
) -> Dict[str, Any]:
    """Build structured Mapped-style facts from resume text + user answers."""
    lines = [ln.strip() for ln in resume_text.splitlines() if ln.strip()]
    detected_name = name.strip() or (lines[0].title() if lines and len(lines[0]) < 45 else "Candidate")

    email_match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", resume_text)
    detected_email = email_match.group(0) if email_match else ""

    skills = _extract_skills(resume_text + "\n" + outside_work + "\n" + interests_text)
    education = _extract_education(resume_text)
    companies = _extract_companies(resume_text)
    highlights = _extract_highlights(resume_text)

    interest_tokens = [
        t.strip()
        for t in re.split(r"[,;\n]+", interests_text)
        if t.strip()
    ]

    return {
        "name": detected_name,
        "email": detected_email,
        "from_resume": {
            "school": education["school"],
            "degree": education["degree"],
            "graduation_year": education["graduation_year"],
            "cgpa": education["cgpa"],
            "past_companies": companies,
            "skills": skills,
            "highlights": highlights,
        },
        "from_answers": {
            "hometown": hometown.strip() or "Jaipur, Rajasthan",
            "outside_work": outside_work.strip() or "Building agentic AI tools, solving 500+ DSA problems, and shipping open-source projects",
            "interests": interest_tokens or ["Agentic AI", "Developer Tools", "Full-Stack TypeScript", "RAG Pipelines"],
        },
        "raw_text": resume_text,
    }
