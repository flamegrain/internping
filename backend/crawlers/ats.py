import html
import json
import logging
import re
import requests
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
from bs4 import BeautifulSoup
from typing import List, Dict, Any, Optional, Set

try:
    from data_quality import (
        is_dedicated_job_detail_url,
        classify_job_type,
        classify_role_category,
        classify_degree_level,
        classify_visa_status,
        extract_structured_compensation,
        extract_structured_skills,
        resolve_logo_url,
        canonicalize_url,
    )
except ImportError:
    from backend.data_quality import (
        is_dedicated_job_detail_url,
        classify_job_type,
        classify_role_category,
        classify_degree_level,
        classify_visa_status,
        extract_structured_compensation,
        extract_structured_skills,
        resolve_logo_url,
        canonicalize_url,
    )


def _strip_html(raw_html: str) -> str:
    if not raw_html:
        return ""
    unescaped = html.unescape(raw_html)
    soup = BeautifulSoup(unescaped, "html.parser")
    return soup.get_text(" ", strip=True)


def crawl_greenhouse(source_config: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Fetch verified internship postings directly from a company's public Greenhouse ATS API:
    https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true
    """
    board_token = source_config.get("board_token")
    company_name = source_config.get("company") or source_config.get("name", "").replace(" (Greenhouse ATS)", "")
    industry = source_config.get("industry", "Technology")
    logo_url = resolve_logo_url(company_name, source_config.get("logo_url"))

    api_url = source_config.get("url") or f"https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true"
    if "content=true" not in api_url:
        sep = "&" if "?" in api_url else "?"
        api_url = f"{api_url}{sep}content=true"

    logging.info(f"[Greenhouse ATS] Fetching {company_name} from {api_url}")
    resp = requests.get(api_url, timeout=20, headers={"Accept": "application/json"})
    resp.raise_for_status()
    payload = resp.json()
    jobs = payload.get("jobs", [])

    internships: List[Dict[str, Any]] = []
    for job in jobs:
        title = (job.get("title") or "").strip()
        if not title:
            continue

        raw_content = job.get("content") or ""
        plain_text = _strip_html(raw_content)
        metadata_list = job.get("metadata") or []
        for meta in metadata_list:
            if isinstance(meta, dict) and meta.get("value"):
                plain_text += f" {meta.get('name', '')}: {meta.get('value')}"

        job_type = classify_job_type(title, plain_text)
        if job_type == "non_student":
            continue

        location_obj = job.get("location") or {}
        location_name = (location_obj.get("name") or "United States").strip()

        loc_lower = location_name.lower()
        non_us_markers = [
            "uk", "london", "dublin", "ireland", "germany", "berlin", "munich",
            "france", "paris", "india", "bangalore", "bengaluru", "hyderabad",
            "singapore", "tokyo", "japan", "australia", "sydney", "brazil",
            "são paulo", "sao paulo", "poland", "warsaw", "krakow", "spain",
            "madrid", "barcelona", "netherlands", "amsterdam", "israel", "tel aviv",
            "korea", "seoul", "china", "beijing", "shanghai", "taiwan", "taipei",
            "mexico", "romania", "bucharest", "serbia", "belgrade", "zurich", "switzerland",
        ]
        if any(marker in loc_lower for marker in non_us_markers) and not any(
            us_m in loc_lower for us_m in ["us", "united states", "ny", "ca", "wa", "tx", "il", "ma", "san francisco", "new york", "seattle"]
        ):
            continue

        job_url = (job.get("absolute_url") or "").strip()
        is_valid_url, _ = is_dedicated_job_detail_url(job_url)
        if not is_valid_url:
            continue

        comp = extract_structured_compensation(plain_text)
        skills = extract_structured_skills(plain_text)
        role_category, category_evidence = classify_role_category(title, plain_text)
        degree_level, degree_evidence = classify_degree_level(title, plain_text)
        visa_info = classify_visa_status(plain_text, job_url)

        evidence_dict = {}
        if comp["salary_quote"]:
            evidence_dict["salary_quote"] = comp["salary_quote"]
        if skills["required_skills_quote"]:
            evidence_dict["required_skills_quote"] = skills["required_skills_quote"]
        if skills["preferred_skills_quote"]:
            evidence_dict["preferred_skills_quote"] = skills["preferred_skills_quote"]

        # Requirement 2: Authentic employer posted_at from Greenhouse API (first_published or updated_at)
        published_str = job.get("first_published") or job.get("updated_at")
        posted_at = None
        if published_str:
            try:
                posted_at = datetime.fromisoformat(published_str.replace("Z", "+00:00")).replace(tzinfo=None)
            except Exception:
                posted_at = None

        internships.append(
            {
                "company": company_name,
                "role": title,
                "location": location_name,
                "url": job_url,
                "industry": industry,
                "job_type": job_type,
                "role_category": role_category,
                "category_evidence": category_evidence,
                "ai_label": role_category == "ai_ml",
                "degree_level": degree_level,
                "degree_evidence": degree_evidence,
                "posted_at": posted_at,
                "salary": comp["salary"],
                "salary_min": comp["salary_min"],
                "salary_max": comp["salary_max"],
                "salary_period": comp["salary_period"],
                "currency": comp["currency"],
                "requirements": skills["required_skills"],
                "required_skills": skills["required_skills"],
                "preferred_skills": skills["preferred_skills"],
                "extraction_evidence": json.dumps(evidence_dict) if evidence_dict else None,
                "visa_status": visa_info["visa_status"],
                "visa_evidence": visa_info["visa_evidence"],
                "visa_source_url": visa_info["visa_source_url"],
                "visa_verified_at": visa_info["visa_verified_at"],
                "logo_url": logo_url,
                "source": source_config.get("id", f"greenhouse_{board_token}"),
                "source_type": "public_ats",
                "status": "active",
            }
        )

    logging.info(f"[Greenhouse ATS] Found {len(internships)} verified student roles for {company_name}")
    return internships


def crawl_lever(source_config: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Fetch verified internship postings directly from a company's public Lever ATS API:
    https://api.lever.co/v0/postings/{site}?mode=json
    """
    site_token = source_config.get("site_token")
    company_name = source_config.get("company") or source_config.get("name", "").replace(" (Lever ATS)", "")
    industry = source_config.get("industry", "Technology")
    logo_url = resolve_logo_url(company_name, source_config.get("logo_url"))

    api_url = source_config.get("url") or f"https://api.lever.co/v0/postings/{site_token}?mode=json"
    logging.info(f"[Lever ATS] Fetching {company_name} from {api_url}")
    resp = requests.get(api_url, timeout=20, headers={"Accept": "application/json"})
    resp.raise_for_status()
    jobs = resp.json()
    if not isinstance(jobs, list):
        return []

    internships: List[Dict[str, Any]] = []
    for job in jobs:
        title = (job.get("text") or "").strip()
        if not title:
            continue

        desc_plain = job.get("descriptionPlain") or _strip_html(job.get("description") or "")
        lists_text = " ".join(
            f"{lst.get('text', '')}: {_strip_html(lst.get('content') or '')}"
            for lst in (job.get("lists") or [])
            if isinstance(lst, dict)
        )
        additional_plain = job.get("additionalPlain") or _strip_html(job.get("additional") or "")
        full_text = f"{desc_plain} {lists_text} {additional_plain}".strip()

        job_type = classify_job_type(title, full_text)
        if job_type == "non_student":
            continue

        categories = job.get("categories") or {}
        location_name = (categories.get("location") or job.get("country") or "United States").strip()
        job_url = (job.get("hostedUrl") or job.get("applyUrl") or "").strip()
        is_valid_url, _ = is_dedicated_job_detail_url(job_url)
        if not is_valid_url:
            continue

        comp = extract_structured_compensation(full_text, job.get("salaryRange"))
        skills = extract_structured_skills(full_text)
        role_category, category_evidence = classify_role_category(title, full_text)
        degree_level, degree_evidence = classify_degree_level(title, full_text)
        visa_info = classify_visa_status(full_text, job_url)

        evidence_dict = {}
        if comp["salary_quote"]:
            evidence_dict["salary_quote"] = comp["salary_quote"]
        if skills["required_skills_quote"]:
            evidence_dict["required_skills_quote"] = skills["required_skills_quote"]
        if skills["preferred_skills_quote"]:
            evidence_dict["preferred_skills_quote"] = skills["preferred_skills_quote"]

        created_at_ms = job.get("createdAt")
        posted_at = None
        if isinstance(created_at_ms, (int, float)) and created_at_ms > 0:
            try:
                posted_at = datetime.utcfromtimestamp(created_at_ms / 1000.0)
            except Exception:
                posted_at = None

        internships.append(
            {
                "company": company_name,
                "role": title,
                "location": location_name,
                "url": job_url,
                "industry": industry,
                "job_type": job_type,
                "role_category": role_category,
                "category_evidence": category_evidence,
                "ai_label": role_category == "ai_ml",
                "degree_level": degree_level,
                "degree_evidence": degree_evidence,
                "posted_at": posted_at,
                "salary": comp["salary"],
                "salary_min": comp["salary_min"],
                "salary_max": comp["salary_max"],
                "salary_period": comp["salary_period"],
                "currency": comp["currency"],
                "requirements": skills["required_skills"],
                "required_skills": skills["required_skills"],
                "preferred_skills": skills["preferred_skills"],
                "extraction_evidence": json.dumps(evidence_dict) if evidence_dict else None,
                "visa_status": visa_info["visa_status"],
                "visa_evidence": visa_info["visa_evidence"],
                "visa_source_url": visa_info["visa_source_url"],
                "visa_verified_at": visa_info["visa_verified_at"],
                "logo_url": logo_url,
                "source": source_config.get("id", f"lever_{site_token}"),
                "source_type": "public_ats",
                "status": "active",
            }
        )

    logging.info(f"[Lever ATS] Found {len(internships)} verified student roles for {company_name}")
    return internships


def crawl_workday(source_config: Dict[str, Any], known_urls: Optional[Set[str]] = None) -> List[Dict[str, Any]]:
    """
    Fetch verified internship postings directly from a company's public Workday CXS API:
    POST {host}/wday/cxs/{tenant}/{client_id}/jobs
    GET {host}/wday/cxs/{tenant}/{client_id}{externalPath}
    Supports Workday wd1, wd3, wd5, wd12 portals (e.g., NVIDIA, Adobe, Salesforce, Boeing, Intel, Capital One).
    """
    company_name = source_config.get("company") or source_config.get("name", "").replace(" (Workday ATS)", "")
    industry = source_config.get("industry", "Technology")
    logo_url = resolve_logo_url(company_name, source_config.get("logo_url"))

    host = (source_config.get("host") or "").rstrip("/")
    tenant = source_config.get("tenant") or ""
    client_id = source_config.get("client_id") or ""
    raw_url = source_config.get("url") or ""

    if not host or not tenant or not client_id:
        m = re.match(r"(https?://[^/]+)/wday/cxs/([^/]+)/([^/]+)", raw_url)
        if m:
            host, tenant, client_id = m.group(1), m.group(2), m.group(3)
        else:
            m2 = re.match(r"(https?://([^.]+)\.[^/]+)/?(?:[a-zA-Z-]+/)?([^/]+)?", raw_url)
            if m2:
                host = m2.group(1)
                tenant = tenant or m2.group(2)
                client_id = client_id or m2.group(3) or "External"

    if not host or not tenant or not client_id:
        logging.error(f"[Workday ATS] Invalid Workday configuration for {company_name}: host={host}, tenant={tenant}, client_id={client_id}")
        return []

    cxs_base = f"{host}/wday/cxs/{tenant}/{client_id}"
    api_jobs_url = f"{cxs_base}/jobs"
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    }

    search_terms = source_config.get("search_terms") or ["intern", "internship", "co-op", "summer"]
    logging.info(f"[Workday ATS] Fetching {company_name} from {api_jobs_url} with terms {search_terms}")

    seen_paths = set()
    raw_postings = []

    session = requests.Session()
    session.headers.update(headers)

    for term in search_terms:
        payload = {"limit": 20, "offset": 0, "searchText": term}
        try:
            resp = session.post(api_jobs_url, json=payload, timeout=20)
            if resp.status_code != 200:
                continue
            data = resp.json()
            postings = data.get("jobPostings", [])
            for p in postings:
                ext_path = p.get("externalPath")
                if ext_path and ext_path not in seen_paths:
                    seen_paths.add(ext_path)
                    raw_postings.append(p)
        except Exception as e:
            logging.warning(f"[Workday ATS] Search error for {company_name} (term={term}): {e}")

    internships: List[Dict[str, Any]] = []
    non_us_markers = [
        "uk", "london", "dublin", "ireland", "germany", "berlin", "munich",
        "france", "paris", "india", "bangalore", "bengaluru", "hyderabad",
        "singapore", "tokyo", "japan", "australia", "sydney", "brazil",
        "são paulo", "sao paulo", "poland", "warsaw", "krakow", "spain",
        "madrid", "barcelona", "netherlands", "amsterdam", "israel", "tel aviv",
        "korea", "seoul", "china", "beijing", "shanghai", "taiwan", "taipei",
        "mexico", "romania", "bucharest", "serbia", "belgrade", "zurich", "switzerland",
        "philippines", "costa rica", "malaysia",
    ]

    candidates = []
    for p in raw_postings:
        title = (p.get("title") or "").strip()
        ext_path = p.get("externalPath")
        if not title or not ext_path:
            continue

        loc_text = (p.get("locationsText") or "United States").strip()
        loc_lower = loc_text.lower()
        if any(marker in loc_lower for marker in non_us_markers) and not any(
            us_m in loc_lower for us_m in ["us", "united states", "ny", "ca", "wa", "tx", "il", "ma", "san francisco", "new york", "seattle"]
        ):
            continue

        guess_url = canonicalize_url(f"{host}/en-US/{client_id}{ext_path}")
        if known_urls and guess_url in known_urls:
            internships.append({
                "company": company_name,
                "role": title,
                "location": loc_text,
                "url": guess_url,
                "touch_only": True,
            })
            continue
        candidates.append((title, ext_path, loc_text))

    def _fetch_workday_detail(cand):
        title, ext_path, loc_text = cand
        detail_api_url = f"{cxs_base}{ext_path}"
        try:
            d_resp = session.get(detail_api_url, timeout=15)
            if d_resp.status_code != 200:
                return None
            info = d_resp.json().get("jobPostingInfo", {})
        except Exception as e:
            logging.warning(f"[Workday ATS] Error fetching detail for {title}: {e}")
            return None

        desc_html = info.get("jobDescription") or ""
        plain_text = _strip_html(desc_html)

        job_type = classify_job_type(title, plain_text)
        if job_type == "non_student":
            return None

        job_location = (info.get("location") or loc_text).strip()
        raw_job_url = info.get("externalUrl") or f"{host}/en-US/{client_id}{ext_path}"
        job_url = canonicalize_url(raw_job_url)

        is_valid_url, _ = is_dedicated_job_detail_url(job_url)
        if not is_valid_url:
            return None

        comp = extract_structured_compensation(plain_text)
        skills = extract_structured_skills(plain_text)
        role_category, category_evidence = classify_role_category(title, plain_text)
        degree_level, degree_evidence = classify_degree_level(title, plain_text)
        visa_info = classify_visa_status(plain_text, job_url)

        evidence_dict = {}
        if comp["salary_quote"]:
            evidence_dict["salary_quote"] = comp["salary_quote"]
        if skills["required_skills_quote"]:
            evidence_dict["required_skills_quote"] = skills["required_skills_quote"]
        if skills["preferred_skills_quote"]:
            evidence_dict["preferred_skills_quote"] = skills["preferred_skills_quote"]

        posted_at = None
        start_date = info.get("startDate")
        if start_date:
            try:
                posted_at = datetime.fromisoformat(start_date.replace("Z", "+00:00")).replace(tzinfo=None)
            except Exception:
                posted_at = None

        if not posted_at and info.get("postedOn"):
            posted_str = info.get("postedOn", "").strip()
            now = datetime.utcnow()
            if "today" in posted_str.lower():
                posted_at = now.replace(hour=0, minute=0, second=0, microsecond=0)
            elif "yesterday" in posted_str.lower():
                posted_at = (now - timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
            else:
                m_days = re.search(r"(\d+)\s+days?\s+ago", posted_str, re.IGNORECASE)
                if m_days:
                    posted_at = (now - timedelta(days=int(m_days.group(1)))).replace(hour=0, minute=0, second=0, microsecond=0)

        return {
            "company": company_name,
            "role": title,
            "location": job_location,
            "url": job_url,
            "industry": industry,
            "job_type": job_type,
            "role_category": role_category,
            "category_evidence": category_evidence,
            "ai_label": role_category == "ai_ml",
            "degree_level": degree_level,
            "degree_evidence": degree_evidence,
            "posted_at": posted_at,
            "salary": comp["salary"],
            "salary_min": comp["salary_min"],
            "salary_max": comp["salary_max"],
            "salary_period": comp["salary_period"],
            "currency": comp["currency"],
            "requirements": skills["required_skills"],
            "required_skills": skills["required_skills"],
            "preferred_skills": skills["preferred_skills"],
            "extraction_evidence": json.dumps(evidence_dict) if evidence_dict else None,
            "visa_status": visa_info["visa_status"],
            "visa_evidence": visa_info["visa_evidence"],
            "visa_source_url": visa_info["visa_source_url"],
            "visa_verified_at": visa_info["visa_verified_at"],
            "logo_url": logo_url,
            "source": source_config.get("id", f"workday_{tenant}"),
            "source_type": "public_ats",
            "status": "active",
        }

    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(_fetch_workday_detail, c) for c in candidates]
        for fut in as_completed(futures):
            res = fut.result()
            if res:
                internships.append(res)

    session.close()
    logging.info(f"[Workday ATS] Found {len(internships)} verified student roles for {company_name}")
    return internships


def crawl_smartrecruiters(source_config: Dict[str, Any], known_urls: Optional[Set[str]] = None) -> List[Dict[str, Any]]:
    """
    Fetch verified internship postings directly from a company's public SmartRecruiters API:
    https://api.smartrecruiters.com/v1/companies/{company_identifier}/postings
    https://api.smartrecruiters.com/v1/companies/{company_identifier}/postings/{posting_id}
    """
    company_name = source_config.get("company") or source_config.get("name", "").replace(" (SmartRecruiters ATS)", "")
    industry = source_config.get("industry", "Technology")
    logo_url = resolve_logo_url(company_name, source_config.get("logo_url"))

    company_id = source_config.get("company_identifier") or source_config.get("company_id")
    if not company_id and source_config.get("url"):
        m = re.search(r"/companies/([^/?#]+)", source_config["url"])
        if m:
            company_id = m.group(1)

    if not company_id:
        logging.error(f"[SmartRecruiters ATS] Missing company_identifier for {company_name}")
        return []

    headers = {
        "Accept": "application/json",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    }

    base_api = f"https://api.smartrecruiters.com/v1/companies/{company_id}/postings"
    logging.info(f"[SmartRecruiters ATS] Fetching {company_name} from {base_api}")

    raw_jobs = []
    seen_ids = set()
    session = requests.Session()
    session.headers.update(headers)

    for query_param in ["?limit=100&q=intern", "?limit=100&q=co-op", "?limit=100&q=summer"]:
        try:
            resp = session.get(f"{base_api}{query_param}", timeout=20)
            if resp.status_code == 200:
                data = resp.json()
                for j in data.get("content", []):
                    j_id = j.get("id")
                    if j_id and j_id not in seen_ids:
                        seen_ids.add(j_id)
                        raw_jobs.append(j)
        except Exception as e:
            logging.warning(f"[SmartRecruiters ATS] Error fetching list for {company_name}: {e}")

    internships: List[Dict[str, Any]] = []
    candidates = []

    for job in raw_jobs:
        title = (job.get("name") or "").strip()
        job_id = job.get("id")
        if not title or not job_id:
            continue

        # Fast pre-filter: skip obvious non-student titles before making detail HTTP calls
        if classify_job_type(title) == "non_student":
            continue

        loc_obj = job.get("location") or {}
        country_code = (loc_obj.get("country") or "").lower()
        full_loc = loc_obj.get("fullLocation") or f"{loc_obj.get('city', '')}, {loc_obj.get('region', '')}, {country_code}".strip(", ")
        loc_lower = full_loc.lower()

        if country_code not in ("us", "usa", "") and not any(
            us_m in loc_lower for us_m in ["us", "united states", "ny", "ca", "wa", "tx", "il", "ma", "san francisco", "new york", "seattle"]
        ):
            continue

        job_url = canonicalize_url(f"https://jobs.smartrecruiters.com/{company_id}/{job_id}")
        is_valid_url, _ = is_dedicated_job_detail_url(job_url)
        if not is_valid_url:
            continue

        if known_urls and job_url in known_urls:
            internships.append({
                "company": company_name,
                "role": title,
                "location": full_loc or "United States",
                "url": job_url,
                "touch_only": True,
            })
            continue

        candidates.append((title, job_id, full_loc, job_url))

    def _fetch_sr_detail(cand):
        title, job_id, full_loc, job_url = cand
        detail_url = f"{base_api}/{job_id}"
        try:
            d_resp = session.get(detail_url, timeout=15)
            if d_resp.status_code != 200:
                return None
            det = d_resp.json()
        except Exception as e:
            logging.warning(f"[SmartRecruiters ATS] Error fetching detail for {title}: {e}")
            return None

        job_ad = det.get("jobAd") or {}
        sections = job_ad.get("sections") or {}
        plain_sections = []
        qualifications_plain = ""
        for sec_name, sec_val in sections.items():
            if isinstance(sec_val, dict) and sec_val.get("text"):
                stripped = _strip_html(sec_val.get("text"))
                plain_sections.append(stripped)
                if sec_name.lower() == "qualifications":
                    qualifications_plain = stripped

        full_plain = " ".join(plain_sections).strip()

        job_type = classify_job_type(title, full_plain)
        if job_type == "non_student":
            return None

        comp = extract_structured_compensation(full_plain)
        skills = extract_structured_skills(qualifications_plain or full_plain)
        role_category, category_evidence = classify_role_category(title, full_plain)
        degree_level, degree_evidence = classify_degree_level(title, full_plain)
        visa_info = classify_visa_status(full_plain, job_url)

        evidence_dict = {}
        if comp["salary_quote"]:
            evidence_dict["salary_quote"] = comp["salary_quote"]
        if skills["required_skills_quote"]:
            evidence_dict["required_skills_quote"] = skills["required_skills_quote"]
        if skills["preferred_skills_quote"]:
            evidence_dict["preferred_skills_quote"] = skills["preferred_skills_quote"]

        posted_at = None
        released_str = det.get("releasedDate")
        if released_str:
            try:
                posted_at = datetime.fromisoformat(released_str.replace("Z", "+00:00")).replace(tzinfo=None)
            except Exception:
                posted_at = None

        return {
            "company": company_name,
            "role": title,
            "location": full_loc or "United States",
            "url": job_url,
            "industry": industry,
            "job_type": job_type,
            "role_category": role_category,
            "category_evidence": category_evidence,
            "ai_label": role_category == "ai_ml",
            "degree_level": degree_level,
            "degree_evidence": degree_evidence,
            "posted_at": posted_at,
            "salary": comp["salary"],
            "salary_min": comp["salary_min"],
            "salary_max": comp["salary_max"],
            "salary_period": comp["salary_period"],
            "currency": comp["currency"],
            "requirements": skills["required_skills"],
            "required_skills": skills["required_skills"],
            "preferred_skills": skills["preferred_skills"],
            "extraction_evidence": json.dumps(evidence_dict) if evidence_dict else None,
            "visa_status": visa_info["visa_status"],
            "visa_evidence": visa_info["visa_evidence"],
            "visa_source_url": visa_info["visa_source_url"],
            "visa_verified_at": visa_info["visa_verified_at"],
            "logo_url": logo_url,
            "source": source_config.get("id", f"smartrecruiters_{company_id}"),
            "source_type": "public_ats",
            "status": "active",
        }

    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(_fetch_sr_detail, c) for c in candidates]
        for fut in as_completed(futures):
            res = fut.result()
            if res:
                internships.append(res)

    session.close()
    logging.info(f"[SmartRecruiters ATS] Found {len(internships)} verified student roles for {company_name}")
    return internships


def crawl_ashby(source_config: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Fetch verified internship postings directly from a company's public Ashby Job Board API:
    https://api.ashbyhq.com/posting-api/job-board/{board_name}?includeCompensation=true
    """
    board_name = source_config.get("board_name") or source_config.get("board_token")
    if not board_name and source_config.get("url"):
        m = re.search(r"job-board/([^/?#]+)", source_config["url"])
        if m:
            board_name = m.group(1)

    company_name = source_config.get("company") or source_config.get("name", "").replace(" (Ashby ATS)", "")
    industry = source_config.get("industry", "Technology")
    logo_url = resolve_logo_url(company_name, source_config.get("logo_url"))

    if not board_name:
        logging.error(f"[Ashby ATS] Missing board_name for {company_name}")
        return []

    api_url = f"https://api.ashbyhq.com/posting-api/job-board/{board_name}?includeCompensation=true"
    logging.info(f"[Ashby ATS] Fetching {company_name} from {api_url}")

    resp = requests.get(api_url, timeout=25)
    resp.raise_for_status()
    data = resp.json()
    raw_jobs = data.get("jobs", [])

    non_us_markers = [
        "uk", "london", "dublin", "ireland", "germany", "berlin", "munich",
        "france", "paris", "india", "bangalore", "bengaluru", "hyderabad",
        "singapore", "tokyo", "japan", "australia", "sydney", "brazil",
        "poland", "warsaw", "spain", "madrid", "netherlands", "amsterdam",
        "israel", "tel aviv", "korea", "seoul", "china", "beijing", "shanghai",
        "taiwan", "mexico", "romania", "zurich", "switzerland", "canada", "toronto",
    ]

    internships: List[Dict[str, Any]] = []
    for job in raw_jobs:
        if not job.get("isListed", True):
            continue

        title = (job.get("title") or "").strip()
        if not title:
            continue

        loc_name = (job.get("location") or "United States").strip()
        loc_lower = loc_name.lower()
        if any(m in loc_lower for m in non_us_markers) and not any(
            us_m in loc_lower for us_m in ["us", "united states", "ny", "ca", "wa", "tx", "il", "ma", "san francisco", "new york", "seattle", "remote"]
        ):
            continue

        plain_text = (job.get("descriptionPlain") or "").strip()
        if not plain_text and job.get("descriptionHtml"):
            plain_text = _strip_html(job.get("descriptionHtml"))

        emp_type = (job.get("employmentType") or "").lower()
        job_type = classify_job_type(title, plain_text)
        if job_type == "non_student":
            if emp_type == "intern":
                job_type = "internship"
            else:
                continue

        raw_job_url = job.get("jobUrl") or f"https://jobs.ashbyhq.com/{board_name}/{job.get('id')}"
        job_url = canonicalize_url(raw_job_url)
        is_valid_url, _ = is_dedicated_job_detail_url(job_url)
        if not is_valid_url:
            continue

        comp = extract_structured_compensation(plain_text)
        if comp["salary"] is None and isinstance(job.get("compensation"), dict):
            comp_obj = job["compensation"]
            summary = comp_obj.get("compensationTierSummary")
            for sc in comp_obj.get("summaryComponents") or []:
                if sc.get("compensationType") == "Salary" and sc.get("minValue"):
                    s_min = float(sc["minValue"])
                    s_max = float(sc.get("maxValue") or s_min)
                    interval = (sc.get("interval") or "").upper()
                    period = "hour" if "HOUR" in interval else ("month" if "MONTH" in interval else "year")
                    curr = sc.get("currencyCode") or "USD"
                    if period == "hour":
                        sal_fmt = f"${int(round(s_min))} - ${int(round(s_max))} / hr" if s_max > s_min else f"${int(round(s_min))} / hr"
                    elif period == "month":
                        sal_fmt = f"${int(round(s_min)):,} - ${int(round(s_max)):,} / mo" if s_max > s_min else f"${int(round(s_min)):,} / mo"
                    else:
                        sal_fmt = f"${int(round(s_min)):,} - ${int(round(s_max)):,} / yr" if s_max > s_min else f"${int(round(s_min)):,} / yr"
                    comp["salary"] = sal_fmt
                    comp["salary_min"] = s_min
                    comp["salary_max"] = s_max
                    comp["salary_period"] = period
                    comp["currency"] = curr
                    comp["salary_quote"] = f"{summary} (${int(round(s_min)):,})" if summary else f"${int(round(s_min)):,} / {period}"
                    break

        skills = extract_structured_skills(plain_text)
        role_category, category_evidence = classify_role_category(title, plain_text)
        degree_level, degree_evidence = classify_degree_level(title, plain_text)
        visa_info = classify_visa_status(plain_text, job_url)

        evidence_dict = {}
        if comp["salary_quote"]:
            evidence_dict["salary_quote"] = comp["salary_quote"]
        if skills["required_skills_quote"]:
            evidence_dict["required_skills_quote"] = skills["required_skills_quote"]
        if skills["preferred_skills_quote"]:
            evidence_dict["preferred_skills_quote"] = skills["preferred_skills_quote"]

        posted_at = None
        pub_str = job.get("publishedAt")
        if pub_str:
            try:
                posted_at = datetime.fromisoformat(pub_str.replace("Z", "+00:00")).replace(tzinfo=None)
            except Exception:
                posted_at = None

        internships.append(
            {
                "company": company_name,
                "role": title,
                "location": loc_name,
                "url": job_url,
                "industry": industry,
                "job_type": job_type,
                "role_category": role_category,
                "category_evidence": category_evidence,
                "ai_label": role_category == "ai_ml",
                "degree_level": degree_level,
                "degree_evidence": degree_evidence,
                "posted_at": posted_at,
                "salary": comp["salary"],
                "salary_min": comp["salary_min"],
                "salary_max": comp["salary_max"],
                "salary_period": comp["salary_period"],
                "currency": comp["currency"],
                "requirements": skills["required_skills"],
                "required_skills": skills["required_skills"],
                "preferred_skills": skills["preferred_skills"],
                "extraction_evidence": json.dumps(evidence_dict) if evidence_dict else None,
                "visa_status": visa_info["visa_status"],
                "visa_evidence": visa_info["visa_evidence"],
                "visa_source_url": visa_info["visa_source_url"],
                "visa_verified_at": visa_info["visa_verified_at"],
                "logo_url": logo_url,
                "source": source_config.get("id", f"ashby_{board_name}"),
                "source_type": "public_ats",
                "status": "active",
            }
        )

    logging.info(f"[Ashby ATS] Found {len(internships)} verified student roles for {company_name}")
    return internships
