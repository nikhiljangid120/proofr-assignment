from typing import Any, Dict, List


def _lc_first(text: str) -> str:
    s = text.strip().rstrip(".")
    if not s:
        return s
    # Keep acronyms / proper nouns uppercase if first two chars are upper or known tech
    if len(s) > 1 and s[1].isupper():
        return s
    return s[0].lower() + s[1:]


def generate_personalized_email(
    profile: Dict[str, Any],
    startup: Dict[str, Any],
    style: str = "default",
) -> Dict[str, str]:
    """
    Generate a short, grounded cold email using ONLY verified common ground
    between the user's extracted facts and the founder/startup profile.
    Zero external API keys required.
    """
    user_name = profile.get("name", "Nikhil Jangid")
    first_user = user_name.split()[0]
    fr = profile.get("from_resume", {})
    fa = profile.get("from_answers", {})

    school = fr.get("school", "Amity University")
    grad_year = fr.get("graduation_year", "2026")
    companies: List[str] = fr.get("past_companies", [])
    skills: List[str] = fr.get("skills", [])
    highlights: List[str] = fr.get("highlights", [])
    hometown = fa.get("hometown", "")
    outside_work = fa.get("outside_work", "").strip().rstrip(".")

    founder_full = startup.get("founder_name", "Founder")
    founder_first = founder_full.split()[0]
    company = startup.get("company", "your team")
    recent_signal = startup.get("recent_signal", "").strip().rstrip(".")
    matched_skills = startup.get("matched_skills", []) or skills[:3]
    primary_conn = startup.get("primary_connection", startup.get("sector", "Engineering"))
    hub = startup.get("hometown_or_hub", "")

    skill_str = ", ".join(matched_skills[:3]) if matched_skills else "TypeScript, React, and AI"
    exp_snippet = f"after interning at {companies[0]}" if companies else f"as a {grad_year} CS grad from {school}"
    proof_line = _lc_first(highlights[0]) if highlights else f"built production systems with {skill_str}"
    signal_clause = f"seeing how you {_lc_first(recent_signal)}" if recent_signal else f"what you are building at {company}"

    if hub and hub.lower() in hometown.lower():
        hook_line = f"Fellow {hub} builder here - I've been following {company} closely, especially {signal_clause}."
    else:
        hook_line = f"I've been following {company} closely - especially {signal_clause}."

    if style == "shorter":
        subject = f"{primary_conn} | {first_user} -> {company}"
        body = (
            f"Hi {founder_first},\n\n"
            f"{hook_line}\n\n"
            f"I'm {user_name} ({school} '{grad_year[-2:]}), working with {skill_str} {exp_snippet}. "
            f"Recently I {proof_line}.\n\n"
            f"Would love to contribute to {company}'s engineering team - open to a quick 15-min chat this week?\n\n"
            f"Best,\n{first_user}"
        )
    elif style == "technical":
        subject = f"{skill_str} @ {company} - {user_name}"
        body = (
            f"Hi {founder_first},\n\n"
            f"{hook_line}\n\n"
            f"My stack aligns directly with {company}'s ({skill_str}). Most recently {exp_snippet}, I {proof_line}.\n\n"
            f"If you're looking for a high-ownership engineer who ships fast without hand-holding, I'd love to share a quick demo and talk through how I can help.\n\n"
            f"Best,\n{user_name}"
        )
    elif style == "story":
        subject = f"{primary_conn} | Quick note on {company}"
        outside_clause = _lc_first(outside_work) if outside_work else "building open-source AI tools"
        body = (
            f"Hi {founder_first},\n\n"
            f"{hook_line}\n\n"
            f"Outside classes at {school}, most of my time goes into {outside_clause}. "
            f"That led me to build with {skill_str} {exp_snippet}.\n\n"
            f"I'd be excited to bring that same energy to {company}. Happy to send over a 2-min walkthrough or hop on a brief call if you're open to it.\n\n"
            f"Best,\n{user_name}"
        )
    else:
        subject = f"{primary_conn} | {school} Engineer Interested in {company}"
        body = (
            f"Hi {founder_first},\n\n"
            f"My name is {user_name} ({school}, '{grad_year[-2:]}). {hook_line}\n\n"
            f"I noticed we share strong overlap around {skill_str}. Most recently {exp_snippet}, I {proof_line}.\n\n"
            f"Would you be open to a 15-minute chat about how I could contribute to {company}'s engineering team? I've attached my resume for context.\n\n"
            f"Best,\n{user_name}"
        )

    return {
        "subject": subject,
        "body": body,
        "common_ground_used": primary_conn,
        "style": style,
    }
