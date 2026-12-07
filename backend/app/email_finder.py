import re
from typing import Any, Dict, List
import dns.resolver

_MX_CACHE: Dict[str, Dict[str, Any]] = {}


def _detect_provider(mx_hosts: List[str]) -> str:
    joined = " ".join(mx_hosts).lower()
    if "google" in joined or "aspmx" in joined:
        return "Google Workspace"
    if "outlook" in joined or "protection.outlook" in joined:
        return "Microsoft 365"
    if "zoho" in joined:
        return "Zoho Mail"
    if "proton" in joined:
        return "Proton Mail"
    if "mimecast" in joined or "pphosted" in joined:
        return "Enterprise Gateway (Mimecast/Proofpoint)"
    return "Custom SMTP / MX" if mx_hosts else "No MX Found"


def generate_email_candidates(founder_name: str, domain: str) -> List[str]:
    clean_name = re.sub(r"\([^)]*\)|/.*", "", founder_name).strip()
    parts = [re.sub(r"[^a-z]", "", p.lower()) for p in clean_name.split() if re.sub(r"[^a-z]", "", p.lower())]
    if not parts:
        return [f"founders@{domain}"]
    first = parts[0]
    last = parts[-1] if len(parts) > 1 else ""
    candidates = [f"{first}@{domain}"]
    if last:
        candidates.extend([
            f"{first}.{last}@{domain}",
            f"{first[0]}{last}@{domain}",
            f"{first[0]}.{last}@{domain}",
        ])
    return candidates


def verify_domain_and_find_email(founder_name: str, domain: str) -> Dict[str, Any]:
    """
    Generate canonical founder email patterns and perform live DNS MX + SPF verification
    using dnspython (zero paid API keys). Never sends any email to the founder.
    """
    candidates = generate_email_candidates(founder_name, domain)

    if domain in _MX_CACHE:
        cached = _MX_CACHE[domain]
        return {
            **cached,
            "likely_email": candidates[0],
            "candidates": candidates,
        }

    mx_hosts: List[str] = []
    mx_verified = False
    spf_present = False
    error_note = ""

    resolver = dns.resolver.Resolver()
    resolver.timeout = 2.5
    resolver.lifetime = 3.0

    try:
        answers = resolver.resolve(domain, "MX")
        mx_hosts = [str(r.exchange).rstrip(".") for r in sorted(answers, key=lambda x: x.preference)]
        mx_verified = len(mx_hosts) > 0
    except Exception as e:
        error_note = str(e)

    try:
        txt_answers = resolver.resolve(domain, "TXT")
        for r in txt_answers:
            txt_val = str(r).lower()
            if "v=spf1" in txt_val:
                spf_present = True
                break
    except Exception:
        pass

    provider = _detect_provider(mx_hosts)
    confidence = "High (MX + SPF Verified)" if (mx_verified and spf_present) else ("Medium (MX Verified)" if mx_verified else "Unverified (DNS Timeout/No MX)")

    result = {
        "domain": domain,
        "mx_verified": mx_verified,
        "mx_hosts": mx_hosts[:3],
        "mx_provider": provider,
        "spf_present": spf_present,
        "confidence": confidence,
        "note": error_note or "Pattern-inferred address; MX verified via live DNS. Never emailed during assignment.",
    }
    _MX_CACHE[domain] = result
    return {
        **result,
        "likely_email": candidates[0],
        "candidates": candidates,
    }
