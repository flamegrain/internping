from fastapi import FastAPI, Depends, Query, APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel
from sqlmodel import Session, select, func
from sqlalchemy import case, or_
from typing import List, Optional, Dict, Any
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from xml.sax.saxutils import escape as xml_escape
import hashlib
import json
import os
import statistics
import requests
from .database import create_db_and_tables, get_session
from .models import Internship, Subscription, CrawlerAlert, ClosedReport
from .email_service import is_valid_email, generate_digest_html, send_digest_email
from .h1b_sponsor_data import lookup_company_h1b_history
from .check_dead_links import verify_url_liveness
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

DEFAULT_INTERNSHIP_TYPES = ["internship", "co-op", "fellowship"]

# Degree eligibility mapping: hides postings whose explicit degree target conflicts with student's level
DEGREE_ELIGIBILITY_MAP: Dict[str, List[str]] = {
    "bachelors": ["bachelors", "bs_ms", "bs_ms_phd"],
    "masters": ["masters", "bs_ms", "ms_phd", "bs_ms_phd"],
    "phd": ["phd", "ms_phd", "bs_ms_phd"],
    "underclassmen": ["underclassmen", "bachelors", "bs_ms", "bs_ms_phd"],
}

DEGREE_EXACT_MAP: Dict[str, List[str]] = {
    "phd_only": ["phd", "ms_phd"],
    "masters_only": ["masters", "bs_ms", "ms_phd"],
    "undergrad_only": ["bachelors", "bs_ms", "underclassmen"],
    "underclassmen_only": ["underclassmen"],
}

DEGREE_DISPLAY_LABELS: Dict[str, str] = {
    "underclassmen": "Underclassmen (Fr/So)",
    "bachelors": "BS / Undergrad",
    "masters": "MS / Master's",
    "phd": "PhD",
    "bs_ms": "BS / MS",
    "ms_phd": "MS / PhD",
    "bs_ms_phd": "BS / MS / PhD",
}

METRO_LOCATION_ALIASES: Dict[str, List[str]] = {
    "remote": ["Remote", "Work from Home", "WFH", "Anywhere"],
    "san francisco": [
        "San Francisco", "Bay Area", "Mountain View", "Palo Alto", "Menlo Park",
        "Santa Clara", "San Jose", "Sunnyvale", "Cupertino", "Redwood City",
        "San Mateo", "Oakland", "Berkeley", "Fremont", "Milpitas", "South San Francisco",
        "Foster City", "SF;", "SF,",
    ],
    "bay_area": [
        "San Francisco", "Bay Area", "Mountain View", "Palo Alto", "Menlo Park",
        "Santa Clara", "San Jose", "Sunnyvale", "Cupertino", "Redwood City",
        "San Mateo", "Oakland", "Berkeley", "Fremont", "Milpitas", "South San Francisco",
        "Foster City", "SF;", "SF,",
    ],
    "new york": ["New York", "NYC", "Manhattan", "Brooklyn", "Jersey City", "Hoboken", ", NY"],
    "nyc": ["New York", "NYC", "Manhattan", "Brooklyn", "Jersey City", "Hoboken", ", NY"],
    "seattle": ["Seattle", "Bellevue", "Redmond", "Kirkland", "Bothell", ", WA"],
    "boston": ["Boston", "Cambridge", "Waltham", "Somerville", ", MA"],
    "austin": ["Austin", "Round Rock", "Dallas", "Plano", "Houston", ", TX"],
    "chicago": ["Chicago", "Evanston", "Naperville", "Schaumburg", ", IL"],
    "canada": ["Canada", "Toronto", "Waterloo", "Vancouver", "Montreal", "Ottawa", "Calgary", ", ON", ", BC", ", QC"],
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_db_and_tables()
    yield


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

router = APIRouter()


def load_data_sources() -> List[Dict[str, Any]]:
    try:
        json_path = os.path.join(os.path.dirname(__file__), "data_sources.json")
        with open(json_path, "r") as f:
            return json.load(f)
    except Exception as e:
        print(f"Error loading data sources: {e}")
        return []


def load_crawler_status() -> Dict[str, Any]:
    try:
        status_path = os.path.join(os.path.dirname(__file__), "crawler_status.json")
        if os.path.exists(status_path):
            with open(status_path, "r") as f:
                return json.load(f)
    except Exception as e:
        print(f"Error loading crawler status: {e}")
    return {}


def load_audit_report() -> Dict[str, Any]:
    try:
        audit_path = os.path.join(os.path.dirname(__file__), "data_quality_audit.json")
        if os.path.exists(audit_path):
            with open(audit_path, "r") as f:
                return json.load(f)
    except Exception as e:
        print(f"Error loading data quality audit report: {e}")
    return {}


def serialize_internship(job: Internship) -> Dict[str, Any]:
    data = job.model_dump() if hasattr(job, "model_dump") else job.dict()
    data["company_h1b_history"] = lookup_company_h1b_history(job.company)
    return data


def _apply_internship_filters(
    query,
    *,
    search: Optional[str] = None,
    days: Optional[int] = None,
    term: Optional[str] = None,
    exclude_restricted: Optional[bool] = None,
    source: Optional[str] = None,
    source_type: Optional[str] = None,
    company: Optional[str] = None,
    status: Optional[str] = "active",
    job_type: Optional[str] = None,
    role_category: Optional[str] = None,
    degree_level: Optional[str] = None,
    skill: Optional[str] = None,
    visa_status: Optional[str] = None,
    h1b_history: Optional[str] = None,
    exclude_defense: Optional[bool] = None,
    since: Optional[str] = None,
    location: Optional[str] = None,
    region: Optional[str] = None,
    min_hourly: Optional[float] = None,
    min_score: Optional[int] = None,
    ai_only: Optional[bool] = None,
    company_type: Optional[str] = None,
    high_salary: Optional[bool] = None,
    session: Optional[Session] = None,
):
    # Requirement 1 & 7: Only active postings by default
    if status and status != "all":
        query = query.where(Internship.status == status)

    # Requirement 3: Only verified internship / co-op / fellowship types enter default list
    if job_type:
        if job_type == "all_student":
            query = query.where(Internship.job_type != "non_student")
        else:
            query = query.where(Internship.job_type == job_type)
    else:
        query = query.where(Internship.job_type.in_(DEFAULT_INTERNSHIP_TYPES))

    if source:
        query = query.where(Internship.source == source)

    if company:
        query = query.where(func.lower(Internship.company) == company.strip().lower())

    if source_type:
        if source_type == "official_verified":
            query = query.where(
                Internship.source_type.in_(["official_api", "public_ats", "official_portal"])
            )
        else:
            query = query.where(Internship.source_type == source_type)

    # Requirement 6: Explicit role_category filter
    if role_category:
        query = query.where(Internship.role_category == role_category)
    elif ai_only:
        query = query.where(Internship.role_category == "ai_ml")

    # Degree Level filter: smart eligibility matching (hides conflicting degree targets) or exact mode
    if degree_level:
        dl = degree_level.strip().lower()
        if dl in DEGREE_ELIGIBILITY_MAP:
            allowed = DEGREE_ELIGIBILITY_MAP[dl]
            query = query.where(
                Internship.degree_level.is_(None) | Internship.degree_level.in_(allowed)
            )
        elif dl in DEGREE_EXACT_MAP:
            query = query.where(Internship.degree_level.in_(DEGREE_EXACT_MAP[dl]))
        elif dl == "unspecified":
            query = query.where(Internship.degree_level.is_(None))
        else:
            query = query.where(Internship.degree_level == dl)

    # Requirement 4: Auditable visa_status filter + persistent international student toggle
    if visa_status:
        if visa_status in ("not_restricted", "open_to_international"):
            query = query.where(Internship.visa_status != "explicitly_restricted")
        else:
            query = query.where(Internship.visa_status == visa_status)
    elif min_score is not None:
        if min_score >= 8:
            query = query.where(Internship.visa_status == "sponsorship_explicitly_supported")
        else:
            query = query.where(Internship.visa_status != "explicitly_restricted")

    if exclude_restricted and visa_status != "explicitly_restricted":
        query = query.where(Internship.visa_status != "explicitly_restricted")

    # Company-level USCIS H-1B history & Defense/ITAR exclusion (strictly separate from JD visa_status)
    if (h1b_history or exclude_defense) and session is not None:
        all_companies = session.exec(select(func.distinct(Internship.company))).all()
        if h1b_history:
            h_mode = h1b_history.strip().lower()
            allowed_tiers = ("high_volume",) if h_mode == "high_volume" else ("high_volume", "active")
            matching_h1b = [
                c for c in all_companies
                if (lookup_company_h1b_history(c) or {}).get("tier") in allowed_tiers
            ]
            if matching_h1b:
                query = query.where(Internship.company.in_(matching_h1b))
            else:
                query = query.where(Internship.id == -1)

        if exclude_defense:
            defense_companies = [
                c for c in all_companies
                if (lookup_company_h1b_history(c) or {}).get("tier") == "rare_or_restricted"
            ]
            if defense_companies:
                query = query.where(~Internship.company.in_(defense_companies))

    if days is not None and days > 0:
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        query = query.where(func.coalesce(Internship.posted_at, Internship.first_seen_at) >= cutoff)

    if since:
        try:
            since_dt = datetime.fromisoformat(since.strip().replace("Z", "+00:00"))
            if since_dt.tzinfo is None:
                since_dt = since_dt.replace(tzinfo=timezone.utc)
            else:
                since_dt = since_dt.astimezone(timezone.utc)
            query = query.where(Internship.first_seen_at >= since_dt)
        except Exception:
            pass

    if term:
        t_norm = term.strip().lower()
        if t_norm == "summer_2027":
            query = query.where(
                (Internship.season_term == "summer_2027")
                | (
                    Internship.season_term.is_(None)
                    & Internship.role.contains("2027")
                    & ~Internship.role.contains("Winter")
                    & ~Internship.role.contains("Spring")
                )
            )
        elif t_norm == "winter_spring_2027":
            query = query.where(
                (Internship.season_term == "winter_spring_2027")
                | (
                    Internship.season_term.is_(None)
                    & (
                        Internship.role.contains("Winter")
                        | Internship.role.contains("Spring")
                        | Internship.role.contains("Jan")
                    )
                )
            )
        elif t_norm in ("fall_2026", "fall_2027", "summer_2026", "rolling"):
            query = query.where(Internship.season_term == t_norm)
        else:
            query = query.where(Internship.season_term == t_norm)

    if skill:
        # Support one or comma-separated skills; match exact token boundaries in comma-separated skills columns
        requested_skills = [s.strip() for s in skill.split(",") if s.strip()]
        for sk in requested_skills:
            if sk.lower() == "go":
                query = query.where(
                    (Internship.required_skills == "Go")
                    | Internship.required_skills.startswith("Go,")
                    | Internship.required_skills.contains(", Go,")
                    | Internship.required_skills.endswith(", Go")
                    | (Internship.preferred_skills == "Go")
                    | Internship.preferred_skills.startswith("Go,")
                    | Internship.preferred_skills.contains(", Go,")
                    | Internship.preferred_skills.endswith(", Go")
                )
            else:
                query = query.where(
                    Internship.required_skills.contains(sk)
                    | Internship.preferred_skills.contains(sk)
                )

    if location:
        loc_key = location.strip().lower()
        if loc_key in METRO_LOCATION_ALIASES:
            aliases = METRO_LOCATION_ALIASES[loc_key]
            clauses = [Internship.location.contains(alias) for alias in aliases]
            if loc_key in ("san francisco", "bay_area"):
                clauses.append(Internship.location == "SF")
            query = query.where(or_(*clauses))
        else:
            query = query.where(Internship.location.contains(location))

    if region:
        reg_key = region.strip().lower()
        if reg_key == "north_america":
            query = query.where(Internship.region.in_(["us", "canada", "us_canada"]))
        elif reg_key == "us":
            query = query.where(Internship.region.in_(["us", "us_canada"]))
        elif reg_key == "canada":
            query = query.where(Internship.region.in_(["canada", "us_canada"]))
        elif reg_key == "international":
            query = query.where(Internship.region == "international")

    if company_type:
        if company_type == "big_tech":
            big_tech = ["Apple", "Google", "Meta", "Microsoft", "Amazon", "ByteDance", "Netflix", "Stripe", "Databricks", "Cloudflare"]
            query = query.where(Internship.company.in_(big_tech))
        elif company_type == "quant_finance":
            finance = [
                "Goldman Sachs", "Morgan Stanley", "JPMorgan Chase", "Bank of Montreal",
                "Optiver", "Deutsche Bank", "Citadel", "Jane Street", "Stripe", "Robinhood",
            ]
            query = query.where((Internship.company.in_(finance)) | (Internship.industry == "Finance"))
        elif company_type == "ai_ml":
            query = query.where(Internship.role_category == "ai_ml")
        elif company_type == "defense_aerospace":
            defense = [
                "NASA", "SpaceX", "General Dynamics", "General Dynamics Mission Systems",
                "Booz Allen", "CACI", "Lockheed Martin", "Northrop Grumman",
            ]
            query = query.where((Internship.company.in_(defense)) | (Internship.industry == "Aerospace"))

    # Requirement 5: Structured compensation filter (exact hourly floor or verified disclosed pay)
    if min_hourly is not None and min_hourly > 0:
        query = query.where(
            Internship.salary_min.is_not(None),
            (
                ((Internship.salary_period == "hour") & (Internship.salary_max >= min_hourly))
                | ((Internship.salary_period == "month") & (Internship.salary_max >= min_hourly * 160.0))
                | ((Internship.salary_period == "year") & (Internship.salary_max >= min_hourly * 2080.0))
            ),
        )
    elif high_salary:
        query = query.where(
            Internship.salary_min.is_not(None),
            (
                ((Internship.salary_period == "hour") & (Internship.salary_max >= 35))
                | ((Internship.salary_period == "month") & (Internship.salary_max >= 6000))
                | ((Internship.salary_period == "year") & (Internship.salary_max >= 75000))
            ),
        )

    if search:
        query = query.where(
            (Internship.company.contains(search))
            | (Internship.role.contains(search))
            | (Internship.role_zh.contains(search))
            | (Internship.industry.contains(search))
            | (Internship.location.contains(search))
            | (Internship.location_zh.contains(search))
            | (Internship.required_skills.contains(search))
            | (Internship.preferred_skills.contains(search))
        )

    return query


@router.get("/health")
def health_check():
    return {"status": "ok", "message": "Internship Aggregator API is running"}


@router.get("/data-quality/audit", response_model=Dict[str, Any])
def get_data_quality_audit():
    return load_audit_report()


@router.get("/stats", response_model=Dict[str, Any])
def get_stats(session: Session = Depends(get_session)):
    # Requirement 3: Only verified active internship/co-op/fellowship records enter default stats
    base_cond = (Internship.status == "active") & (Internship.job_type.in_(DEFAULT_INTERNSHIP_TYPES))

    total = session.exec(select(func.count(Internship.id)).where(base_cond)).one()
    latest_verified = session.exec(select(func.max(Internship.last_verified_at)).where(base_cond)).one()
    latest_first_seen = session.exec(select(func.max(Internship.first_seen_at)).where(base_cond)).one()
    latest_date = latest_verified or latest_first_seen

    companies_count = session.exec(
        select(func.count(func.distinct(Internship.company))).where(base_cond)
    ).one()

    ai_ml_count = session.exec(
        select(func.count(Internship.id)).where(base_cond, Internship.role_category == "ai_ml")
    ).one()
    swe_count = session.exec(
        select(func.count(Internship.id)).where(base_cond, Internship.role_category == "software_engineering")
    ).one()

    official_and_ats_count = session.exec(
        select(func.count(Internship.id)).where(
            base_cond,
            Internship.source_type.in_(["official_api", "public_ats", "official_portal"]),
        )
    ).one()

    verified_salary_count = session.exec(
        select(func.count(Internship.id)).where(
            base_cond,
            Internship.salary_min.is_not(None),
        )
    ).one()

    degree_tagged_count = session.exec(
        select(func.count(Internship.id)).where(
            base_cond,
            Internship.degree_level.is_not(None),
        )
    ).one()

    visa_supported_count = session.exec(
        select(func.count(Internship.id)).where(
            base_cond,
            Internship.visa_status == "sponsorship_explicitly_supported",
        )
    ).one()
    visa_restricted_count = session.exec(
        select(func.count(Internship.id)).where(
            base_cond,
            Internship.visa_status == "explicitly_restricted",
        )
    ).one()

    closed_or_expired_count = session.exec(
        select(func.count(Internship.id)).where(Internship.status != "active")
    ).one()

    audit_report = load_audit_report()
    audit_passed = bool(audit_report.get("passed_all_targets", False))
    audit_sample_size = audit_report.get("sample_size", 0)

    return {
        "total_internships": total,
        "latest_update": latest_date.isoformat() if latest_date else datetime.utcnow().isoformat(),
        "companies_count": companies_count,
        "ai_roles_count": ai_ml_count,
        "swe_roles_count": swe_count,
        "official_and_ats_count": official_and_ats_count,
        "verified_salary_count": verified_salary_count,
        "degree_tagged_count": degree_tagged_count,
        "visa_supported_count": visa_supported_count,
        "visa_restricted_count": visa_restricted_count,
        "international_friendly_count": max(0, total - visa_restricted_count),
        "closed_or_expired_count": closed_or_expired_count,
        "audit_passed": audit_passed,
        "audit_sample_size": audit_sample_size,
        "audit_summary": {
            "passed_all_targets": audit_passed,
            "sample_size": audit_sample_size,
        },
        "audit_metrics": audit_report.get("metrics", {}),
    }


@router.get("/insights", response_model=Dict[str, Any])
def get_market_insights(session: Session = Depends(get_session)):
    """
    Aggregates real-time recruiting season market insights directly from verified
    active postings (zero fabricated benchmarks).
    """
    base_cond = (Internship.status == "active") & (Internship.job_type.in_(DEFAULT_INTERNSHIP_TYPES))
    active_jobs = session.exec(select(Internship).where(base_cond)).all()

    total_active = len(active_jobs)
    now = datetime.utcnow()
    fresh_24h = 0
    fresh_7d = 0
    fresh_30d = 0

    category_counts: Dict[str, int] = {}
    degree_counts: Dict[str, int] = {}
    season_counts: Dict[str, int] = {}
    skill_counts: Dict[str, int] = {}
    source_tier_counts: Dict[str, int] = {}
    company_counts: Dict[str, int] = {}
    hourly_by_category: Dict[str, List[float]] = {}
    all_hourly: List[float] = []

    visa_supported = 0
    visa_restricted = 0
    visa_unstated = 0
    unstated_active_h1b = 0
    h1b_active_postings = 0

    for job in active_jobs:
        ts = job.posted_at or job.first_seen_at
        if ts:
            if ts.tzinfo is not None:
                ts = ts.astimezone(timezone.utc).replace(tzinfo=None)
            delta = now - ts
            if delta <= timedelta(hours=24):
                fresh_24h += 1
            if delta <= timedelta(days=7):
                fresh_7d += 1
            if delta <= timedelta(days=30):
                fresh_30d += 1

        cat = job.role_category or "unclassified"
        category_counts[cat] = category_counts.get(cat, 0) + 1

        deg = job.degree_level or "unspecified"
        degree_counts[deg] = degree_counts.get(deg, 0) + 1

        sterm = job.season_term or "rolling"
        season_counts[sterm] = season_counts.get(sterm, 0) + 1

        if job.required_skills:
            for sk in job.required_skills.split(","):
                sk_c = sk.strip()
                if sk_c:
                    skill_counts[sk_c] = skill_counts.get(sk_c, 0) + 1

        tier = job.source_type or "community_verified"
        source_tier_counts[tier] = source_tier_counts.get(tier, 0) + 1

        company_counts[job.company] = company_counts.get(job.company, 0) + 1

        # Normalize disclosed compensation to hourly USD equivalent
        if job.salary_min is not None and job.salary_max is not None and job.salary_period:
            mid = (job.salary_min + job.salary_max) / 2.0
            hourly_val = None
            if job.salary_period == "hour":
                hourly_val = mid
            elif job.salary_period == "month":
                hourly_val = mid / 160.0
            elif job.salary_period == "year":
                hourly_val = mid / 2080.0
            if hourly_val is not None and 15 <= hourly_val <= 250:
                hourly_by_category.setdefault(cat, []).append(round(hourly_val, 2))
                all_hourly.append(round(hourly_val, 2))

        h1b = lookup_company_h1b_history(job.company)
        is_h1b_active = bool(h1b and h1b.get("tier") in ("high_volume", "active"))
        if is_h1b_active:
            h1b_active_postings += 1

        if job.visa_status == "sponsorship_explicitly_supported":
            visa_supported += 1
        elif job.visa_status == "explicitly_restricted":
            visa_restricted += 1
        else:
            visa_unstated += 1
            if is_h1b_active:
                unstated_active_h1b += 1

    def _summarize_pay(vals: List[float]) -> Dict[str, Any]:
        s = sorted(vals)
        n = len(s)
        if n == 0:
            return {"count": 0, "median_hourly": None, "p25_hourly": None, "p75_hourly": None, "max_hourly": None}
        return {
            "count": n,
            "median_hourly": round(statistics.median(s), 1),
            "p25_hourly": round(s[max(0, int(0.25 * (n - 1)))], 1),
            "p75_hourly": round(s[min(n - 1, int(0.75 * (n - 1)))], 1),
            "max_hourly": round(s[-1], 1),
        }

    comp_by_cat = {
        cat: _summarize_pay(vals)
        for cat, vals in sorted(hourly_by_category.items(), key=lambda kv: len(kv[1]), reverse=True)
        if len(vals) >= 1
    }

    top_companies = []
    for comp_name, cnt in sorted(company_counts.items(), key=lambda kv: kv[1], reverse=True)[:10]:
        h1b_info = lookup_company_h1b_history(comp_name)
        top_companies.append({
            "company": comp_name,
            "count": cnt,
            "h1b_tier": h1b_info["tier"] if h1b_info else None,
            "h1b_label": h1b_info["short_label"] if h1b_info else None,
        })

    return {
        "generated_at": now.isoformat(),
        "total_active": total_active,
        "freshness": {
            "last_24h": fresh_24h,
            "last_7d": fresh_7d,
            "last_30d": fresh_30d,
        },
        "role_categories": category_counts,
        "degree_distribution": degree_counts,
        "season_distribution": season_counts,
        "top_skills": [
            {"skill": sk, "count": cnt}
            for sk, cnt in sorted(skill_counts.items(), key=lambda kv: kv[1], reverse=True)[:12]
        ],
        "source_tiers": source_tier_counts,
        "compensation_overall": _summarize_pay(all_hourly),
        "compensation_by_category": comp_by_cat,
        "visa_and_h1b_landscape": {
            "explicitly_supported": visa_supported,
            "explicitly_restricted": visa_restricted,
            "unstated": visa_unstated,
            "unstated_with_active_h1b_history": unstated_active_h1b,
            "total_active_h1b_company_postings": h1b_active_postings,
        },
        "top_companies": top_companies,
    }


@router.get("/crawler/health", response_model=Dict[str, Any])
def get_crawler_health(session: Session = Depends(get_session)):
    crawler_status = load_crawler_status()
    try:
        recent_alerts = session.exec(
            select(CrawlerAlert)
            .order_by(CrawlerAlert.created_at.desc())
            .limit(25)
        ).all()
    except Exception:
        recent_alerts = []

    unresolved_alerts = [a for a in recent_alerts if not a.resolved]

    tier_counts = {}
    for tier in ("official_api", "public_ats", "official_portal", "community_verified"):
        tier_counts[tier] = session.exec(
            select(func.count(Internship.id)).where(
                Internship.status == "active",
                Internship.job_type.in_(DEFAULT_INTERNSHIP_TYPES),
                Internship.source_type == tier,
            )
        ).one()

    closed_count = session.exec(
        select(func.count(Internship.id)).where(Internship.status != "active")
    ).one()

    return {
        "status": "degraded" if any(a.severity == "critical" for a in unresolved_alerts) else "healthy",
        "unresolved_alerts_count": len(unresolved_alerts),
        "tier_breakdown": tier_counts,
        "closed_or_expired_count": closed_count,
        "sources": list(crawler_status.values()),
        "alerts": [
            {
                "id": a.id,
                "source_id": a.source_id,
                "source_name": a.source_name,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "message": a.message,
                "created_at": a.created_at.isoformat() if a.created_at else None,
                "resolved": a.resolved,
            }
            for a in recent_alerts
        ],
    }


class SubscribeRequest(BaseModel):
    email: str


@router.post("/subscribe", response_model=Dict[str, Any])
def subscribe(body: SubscribeRequest, session: Session = Depends(get_session)):
    email = body.email.strip().lower()
    if not is_valid_email(email):
        raise HTTPException(status_code=400, detail="Invalid email format")

    try:
        existing = session.exec(select(Subscription).where(Subscription.email == email)).first()
        if existing:
            if not existing.is_active:
                existing.is_active = True
                session.add(existing)
                session.commit()
        else:
            new_sub = Subscription(email=email)
            session.add(new_sub)
            session.commit()
    except Exception as e:
        print(f"Subscription DB write handled (read-only environment): {e}")
        try:
            session.rollback()
        except Exception:
            pass

    latest_20 = session.exec(
        select(Internship)
        .where(
            Internship.status == "active",
            Internship.job_type.in_(DEFAULT_INTERNSHIP_TYPES),
        )
        .order_by(Internship.first_seen_at.desc())
        .limit(20)
    ).all()
    sent = send_digest_email(email, latest_20)

    # Persist to Resend Audience if configured (handles read-only serverless environments)
    resend_key = os.getenv("RESEND_API_KEY")
    audience_id = os.getenv("RESEND_AUDIENCE_ID")
    if resend_key and audience_id:
        try:
            requests.post(
                f"https://api.resend.com/audiences/{audience_id}/contacts",
                headers={
                    "Authorization": f"Bearer {resend_key}",
                    "Content-Type": "application/json",
                },
                json={"email": email, "unsubscribed": False},
                timeout=8,
            )
        except Exception as e:
            print(f"Resend audience sync skipped: {e}")

    msg = (
        f"Subscribed! We've sent the top 20 verified internships to {email}."
        if sent
        else f"Subscribed ({email}) to the Monday Weekly Digest! You can also preview the top 20 roles right now."
    )

    return {
        "status": "success",
        "message": msg,
        "email": email,
        "email_sent": sent,
        "count": len(latest_20),
    }


@router.get("/subscribe/preview", response_class=HTMLResponse)
def preview_newsletter(session: Session = Depends(get_session)):
    latest_20 = session.exec(
        select(Internship)
        .where(
            Internship.status == "active",
            Internship.job_type.in_(DEFAULT_INTERNSHIP_TYPES),
        )
        .order_by(Internship.first_seen_at.desc())
        .limit(20)
    ).all()
    return HTMLResponse(content=generate_digest_html(latest_20))


class ReportClosedRequest(BaseModel):
    reason: Optional[str] = "no_longer_available"
    verify_live: Optional[bool] = True


@router.post("/internships/{internship_id}/report-closed", response_model=Dict[str, Any])
def report_closed_internship(
    internship_id: int,
    request: Request,
    body: Optional[ReportClosedRequest] = None,
    session: Session = Depends(get_session),
):
    job = session.get(Internship, internship_id)
    if not job:
        raise HTTPException(status_code=404, detail="Internship posting not found")

    req_body = body or ReportClosedRequest()
    reason = (req_body.reason or "no_longer_available").strip()[:120]

    # Run fast deterministic live check when requested (checks ATS JSON or 404/closed banner)
    verified_state = "pending"
    verified_reason = "Queued for verification"
    if req_body.verify_live:
        state, why = verify_url_liveness(job.url, role=job.role, timeout=5)
        if state in ("confirmed_closed", "still_active"):
            verified_state = state
            verified_reason = why

    client_ip = request.client.host if request.client else "unknown"
    client_hash = hashlib.sha256(f"{client_ip}:{internship_id}".encode("utf-8")).hexdigest()[:16]

    closed_in_db = False
    persisted = False
    try:
        report = ClosedReport(
            internship_id=internship_id,
            url=job.url,
            reason=reason,
            client_hash=client_hash,
            verified_status=verified_state,
        )
        session.add(report)
        session.commit()
        persisted = True

        # Auto-close in DB if live check confirmed closure OR >= 3 distinct reports accumulated
        distinct_reports = session.exec(
            select(func.count(func.distinct(ClosedReport.client_hash))).where(
                ClosedReport.internship_id == internship_id
            )
        ).one()

        if verified_state == "confirmed_closed" or distinct_reports >= 3:
            job.status = "closed"
            job.last_verified_at = datetime.now(timezone.utc)
            if verified_state == "confirmed_closed":
                job.status_authority = "public_ats"
            session.add(job)
            session.commit()
            closed_in_db = True
    except Exception as e:
        print(f"ClosedReport DB write handled (read-only environment): {e}")
        try:
            session.rollback()
        except Exception:
            pass

    if verified_state == "confirmed_closed":
        msg = "Confirmed closed on employer site. Hidden from your view and flagged for removal."
    elif verified_state == "still_active":
        msg = "Thanks for reporting! Automated check saw the page still responding; hidden locally for you."
    else:
        msg = "Thanks for reporting! Hidden from your view and queued for our next link-health check."

    return {
        "status": "reported",
        "internship_id": internship_id,
        "verified_state": verified_state,
        "verified_reason": verified_reason,
        "closed_in_db": closed_in_db,
        "persisted": persisted,
        "message": msg,
    }


@router.get("/rss")
def get_rss_feed(
    request: Request,
    limit: int = Query(default=50, ge=1, le=100),
    search: Optional[str] = None,
    days: Optional[int] = None,
    term: Optional[str] = None,
    exclude_restricted: Optional[bool] = None,
    source: Optional[str] = None,
    source_type: Optional[str] = None,
    company: Optional[str] = None,
    job_type: Optional[str] = None,
    role_category: Optional[str] = None,
    degree_level: Optional[str] = None,
    skill: Optional[str] = None,
    visa_status: Optional[str] = None,
    h1b_history: Optional[str] = None,
    exclude_defense: Optional[bool] = None,
    since: Optional[str] = None,
    location: Optional[str] = None,
    region: Optional[str] = None,
    min_hourly: Optional[float] = None,
    high_salary: Optional[bool] = None,
    session: Session = Depends(get_session),
):
    """
    Standard RSS 2.0 XML feed for real-time monitoring in Discord bots, Slack,
    or RSS readers (supports full filtering by role_category, term, degree_level,
    visa_status, exclude_restricted, h1b_history, exclude_defense, company, skill, location, region, min_hourly, etc.).
    """
    query = _apply_internship_filters(
        select(Internship),
        search=search,
        days=days,
        term=term,
        exclude_restricted=exclude_restricted,
        source=source,
        source_type=source_type,
        company=company,
        status="active",
        job_type=job_type,
        role_category=role_category,
        degree_level=degree_level,
        skill=skill,
        visa_status=visa_status,
        h1b_history=h1b_history,
        exclude_defense=exclude_defense,
        since=since,
        location=location,
        region=region,
        min_hourly=min_hourly,
        high_salary=high_salary,
        session=session,
    )
    query = query.order_by(
        func.coalesce(Internship.posted_at, Internship.first_seen_at).desc(),
        Internship.id.desc(),
    ).limit(limit)
    internships = session.exec(query).all()

    base_site_url = "https://internping.com"
    self_url = str(request.url)

    filter_parts = []
    if role_category:
        filter_parts.append(role_category.upper())
    if term:
        filter_parts.append(term.replace("_", " ").title())
    if degree_level:
        filter_parts.append(DEGREE_DISPLAY_LABELS.get(degree_level, degree_level))
    if skill:
        filter_parts.append(f"Skill: {skill}")
    if exclude_restricted or visa_status == "open_to_international":
        filter_parts.append("F-1 Friendly")
    if location:
        filter_parts.append(location)
    if high_salary:
        filter_parts.append("Verified Pay")

    feed_title = "InternPing — Verified Internships"
    if filter_parts:
        feed_title += f" ({' • '.join(filter_parts)})"

    now_rfc = format_datetime(datetime.now(timezone.utc))
    items_xml: List[str] = []

    for job in internships:
        pub_dt = job.posted_at or job.first_seen_at or datetime.utcnow()
        if pub_dt.tzinfo is None:
            pub_dt = pub_dt.replace(tzinfo=timezone.utc)
        pub_rfc = format_datetime(pub_dt)

        h1b = lookup_company_h1b_history(job.company)
        desc_lines = [
            f"Company: {job.company}",
            f"Role: {job.role}",
            f"Location: {job.location}",
            f"Type: {job.job_type}",
        ]
        if job.degree_level:
            desc_lines.append(f"Degree Target: {DEGREE_DISPLAY_LABELS.get(job.degree_level, job.degree_level)}")
        if job.salary:
            desc_lines.append(f"Disclosed Pay: {job.salary}")
        if job.required_skills:
            desc_lines.append(f"Required Skills: {job.required_skills}")
        desc_lines.append(f"Work Auth (JD): {job.visa_status}")
        if h1b:
            desc_lines.append(f"Company H-1B Trend: {h1b['label']} (Historical USCIS reference only)")
        desc_lines.append(f"Source Tier: {job.source_type}")

        item_title = f"[{job.company}] {job.role} — {job.location}"
        item_desc = " | ".join(desc_lines)
        cat_tag = job.role_category or "internship"

        items_xml.append(
            f"""    <item>
      <title>{xml_escape(item_title)}</title>
      <link>{xml_escape(job.url)}</link>
      <guid isPermaLink="true">{xml_escape(job.url)}</guid>
      <pubDate>{xml_escape(pub_rfc)}</pubDate>
      <category>{xml_escape(cat_tag)}</category>
      <description>{xml_escape(item_desc)}</description>
    </item>"""
        )

    rss_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>{xml_escape(feed_title)}</title>
    <link>{xml_escape(base_site_url)}</link>
    <description>{xml_escape('Auditable, evidence-backed North America Tech, AI/ML, Quant & Research internships. Plug into Discord, Slack, or any RSS reader.')}</description>
    <language>en-us</language>
    <lastBuildDate>{xml_escape(now_rfc)}</lastBuildDate>
    <atom:link href="{xml_escape(self_url)}" rel="self" type="application/rss+xml" />
{chr(10).join(items_xml)}
  </channel>
</rss>
"""
    return Response(content=rss_xml, media_type="application/rss+xml; charset=utf-8")


@router.get("/sources", response_model=List[Dict[str, Any]])
def get_sources():
    return load_data_sources()


@router.get("/companies/featured", response_model=List[Dict[str, Any]])
def get_featured_companies(
    limit: int = Query(default=18, ge=4, le=40),
    session: Session = Depends(get_session),
):
    """
    Returns top currently hiring employers with guaranteed count > 0,
    logos, and USCIS H-1B historical tier so clicking any employer logo
    always shows real active openings (zero dead/empty channels).
    """
    base_cond = (Internship.status == "active") & (Internship.job_type.in_(DEFAULT_INTERNSHIP_TYPES))
    rows = session.exec(
        select(
            Internship.company,
            func.count(Internship.id).label("cnt"),
            func.max(Internship.logo_url).label("logo_url"),
        )
        .where(base_cond)
        .group_by(Internship.company)
        .order_by(func.count(Internship.id).desc())
        .limit(limit)
    ).all()

    featured: List[Dict[str, Any]] = []
    for comp, cnt, logo_url in rows:
        if not comp or cnt <= 0:
            continue
        h1b = lookup_company_h1b_history(comp)
        featured.append({
            "company": comp,
            "count": int(cnt),
            "logo_url": logo_url,
            "h1b_tier": h1b["tier"] if h1b else None,
        })
    return featured


@router.get("/internships", response_model=Dict[str, Any])
def read_internships(
    offset: int = 0,
    limit: int = 24,
    search: Optional[str] = None,
    sort_by_date: bool = True,
    sort_by: Optional[str] = "latest",
    days: Optional[int] = None,
    term: Optional[str] = None,
    exclude_restricted: Optional[bool] = None,
    source: Optional[str] = None,
    source_type: Optional[str] = None,
    company: Optional[str] = None,
    status: Optional[str] = "active",
    job_type: Optional[str] = None,
    role_category: Optional[str] = None,
    degree_level: Optional[str] = None,
    skill: Optional[str] = None,
    visa_status: Optional[str] = None,
    h1b_history: Optional[str] = None,
    exclude_defense: Optional[bool] = None,
    since: Optional[str] = None,
    location: Optional[str] = None,
    region: Optional[str] = None,
    min_hourly: Optional[float] = None,
    min_score: Optional[int] = None,
    ai_only: Optional[bool] = None,
    company_type: Optional[str] = None,
    high_salary: Optional[bool] = None,
    session: Session = Depends(get_session),
):
    query = _apply_internship_filters(
        select(Internship),
        search=search,
        days=days,
        term=term,
        exclude_restricted=exclude_restricted,
        source=source,
        source_type=source_type,
        company=company,
        status=status,
        job_type=job_type,
        role_category=role_category,
        degree_level=degree_level,
        skill=skill,
        visa_status=visa_status,
        h1b_history=h1b_history,
        exclude_defense=exclude_defense,
        since=since,
        location=location,
        region=region,
        min_hourly=min_hourly,
        min_score=min_score,
        ai_only=ai_only,
        company_type=company_type,
        high_salary=high_salary,
        session=session,
    )

    count_query = select(func.count()).select_from(query.subquery())
    total = session.exec(count_query).one()

    if sort_by == "posted_at":
        query = query.order_by(
            case((Internship.posted_at.is_not(None), 0), else_=1),
            Internship.posted_at.desc(),
            Internship.first_seen_at.desc(),
        )
    elif sort_by == "highest_salary":
        hourly_equiv = case(
            (Internship.salary_period == "hour", Internship.salary_max),
            (Internship.salary_period == "month", Internship.salary_max / 160.0),
            (Internship.salary_period == "year", Internship.salary_max / 2080.0),
            else_=0.0,
        )
        query = query.order_by(
            case((Internship.salary_max.is_not(None), 0), else_=1),
            hourly_equiv.desc(),
            Internship.first_seen_at.desc(),
        )
    elif sort_by == "official_first":
        tier_rank = case(
            (Internship.source_type == "official_api", 1),
            (Internship.source_type == "public_ats", 2),
            (Internship.source_type == "official_portal", 3),
            else_=4,
        )
        query = query.order_by(tier_rank.asc(), Internship.first_seen_at.desc(), Internship.id.desc())
    elif sort_by_date:
        query = query.order_by(Internship.first_seen_at.desc(), Internship.id.desc())

    query = query.offset(offset).limit(limit)
    internships = session.exec(query).all()

    return {
        "items": [serialize_internship(job) for job in internships],
        "total": total,
    }


app.include_router(router)
app.include_router(router, prefix="/api")
