from typing import Any, Dict, List
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


def _build_user_corpus(profile: Dict[str, Any]) -> str:
    fr = profile.get("from_resume", {})
    fa = profile.get("from_answers", {})
    parts = [
        fr.get("school", ""),
        fr.get("degree", ""),
        " ".join(fr.get("past_companies", [])),
        " ".join(fr.get("skills", [])),
        " ".join(fr.get("highlights", [])),
        fa.get("hometown", ""),
        fa.get("outside_work", ""),
        " ".join(fa.get("interests", [])),
        profile.get("raw_text", "")[:1500],
    ]
    return " ".join(p for p in parts if p)


def _build_startup_corpus(s: Dict[str, Any]) -> str:
    exp_text = " ".join(
        f"{e.get('role', '')} {e.get('company', '')} {e.get('highlight', '')}"
        for e in s.get("experience", [])
    )
    edu = s.get("education", {})
    parts = [
        s.get("founder_name", ""),
        s.get("company", ""),
        s.get("sector", ""),
        s.get("location", ""),
        s.get("hometown_or_hub", ""),
        edu.get("school", ""),
        exp_text,
        " ".join(s.get("tech_stack", [])),
        " ".join(s.get("interests", [])),
        s.get("why_work_here", ""),
        s.get("recent_signal", ""),
    ]
    return " ".join(p for p in parts if p)


_CACHED_VECTORIZER = None
_CACHED_STARTUP_MATRIX = None
_CACHED_STARTUP_COUNT = 0


def _get_startup_tfidf(startups: List[Dict[str, Any]]):
    global _CACHED_VECTORIZER, _CACHED_STARTUP_MATRIX, _CACHED_STARTUP_COUNT
    if _CACHED_VECTORIZER is None or _CACHED_STARTUP_COUNT != len(startups):
        startup_corpora = [_build_startup_corpus(s) for s in startups]
        vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", max_features=4000)
        _CACHED_STARTUP_MATRIX = vec.fit_transform(startup_corpora)
        _CACHED_VECTORIZER = vec
        _CACHED_STARTUP_COUNT = len(startups)
    return _CACHED_VECTORIZER, _CACHED_STARTUP_MATRIX


def rank_startups(profile: Dict[str, Any], startups: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Hybrid ranking combining:
      1) Exact tech-stack & domain intersection (40%)
      2) TF-IDF bigram cosine similarity over full background vs startup signals (35%)
      3) Interests, city/hub, & builder-profile overlap (25%)
    Zero external API keys required.
    """
    user_corpus = _build_user_corpus(profile)
    vectorizer, startup_matrix = _get_startup_tfidf(startups)
    user_vec = vectorizer.transform([user_corpus])
    cos_scores = cosine_similarity(user_vec, startup_matrix).flatten()

    fr = profile.get("from_resume", {})
    fa = profile.get("from_answers", {})
    user_skills = {sk.lower(): sk for sk in fr.get("skills", [])}
    user_interests_text = (" ".join(fa.get("interests", [])) + " " + fa.get("outside_work", "")).lower()
    user_hometown = fa.get("hometown", "").lower()
    user_companies = " ".join(fr.get("past_companies", [])).lower()

    ranked: List[Dict[str, Any]] = []
    for idx, s in enumerate(startups):
        # 1) Skill overlap
        startup_skills = s.get("tech_stack", [])
        matched_skills = [sk for sk in startup_skills if sk.lower() in user_skills]
        skill_ratio = len(matched_skills) / max(len(startup_skills), 1)

        # 2) Semantic TF-IDF score
        sem_score = float(cos_scores[idx])

        # 3) Interest, city/hub, and company overlap
        matched_interests = [
            it for it in s.get("interests", [])
            if any(tok in user_interests_text or tok in user_corpus.lower() for tok in it.lower().split() if len(tok) > 2)
        ]
        city_match = False
        hub = s.get("hometown_or_hub", "").lower()
        loc = s.get("location", "").lower()
        if hub and (hub in user_hometown or hub in user_companies):
            city_match = True
        elif any(city in user_hometown for city in ["jaipur", "bengaluru", "mumbai", "delhi"] if city in loc):
            city_match = True

        company_match = s.get("company", "").lower().split()[0] in user_companies

        bonus = min(len(matched_interests) * 0.22, 0.65) + (0.25 if city_match else 0.0) + (0.25 if company_match else 0.0)
        raw_score = (0.42 * min(skill_ratio * 1.4, 1.0)) + (0.33 * min(sem_score * 2.4, 1.0)) + (0.25 * min(bonus, 1.0))
        match_pct = int(round(min(max(raw_score * 100, 42), 98)))

        # Build concise Mapped-style connection tags
        connections: List[str] = []
        if company_match:
            connections.append(f"Past Intern @ {s['company']}")
        if city_match:
            connections.append(f"{s.get('hometown_or_hub', s['location'])} Tech Roots")
        if matched_skills:
            connections.append(" + ".join(matched_skills[:3]))
        for it in matched_interests:
            if it not in connections and len(connections) < 4:
                connections.append(it)
        if not connections:
            connections.append(s.get("sector", "Indian Startup"))

        primary_connection = connections[0]

        # Build factual 1-sentence relevance reason
        reason_parts = []
        if matched_skills:
            reason_parts.append(f"shared stack ({', '.join(matched_skills[:3])})")
        if matched_interests:
            reason_parts.append(f"overlapping focus in {matched_interests[0]}")
        if city_match:
            reason_parts.append(f"common {s.get('hometown_or_hub')} roots")
        if company_match:
            reason_parts.append(f"prior experience at {s['company']}")

        if reason_parts:
            relevance_reason = f"High fit via {' and '.join(reason_parts[:2])} - {s.get('recent_signal', '')}"
        else:
            relevance_reason = f"Strong engineering alignment in {s.get('sector')} - {s.get('why_work_here', '')}"

        ranked.append({
            **s,
            "match_score": match_pct,
            "primary_connection": primary_connection,
            "shared_connections": connections[:4],
            "matched_skills": matched_skills,
            "relevance_reason": relevance_reason,
        })

    ranked.sort(key=lambda x: x["match_score"], reverse=True)
    for rank_idx, item in enumerate(ranked, start=1):
        item["rank"] = rank_idx
    return ranked
