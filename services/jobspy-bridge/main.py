from datetime import datetime, timezone
from typing import List, Optional
import math
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from jobspy import scrape_jobs

app = FastAPI(title="Cadence JobSpy Bridge", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def clean_str(val: object, default: str = "") -> str:
    if val is None:
        return default
    if isinstance(val, float) and math.isnan(val):
        return default
    return str(val).strip() or default


@app.get("/health")
def health():
    return {"status": "ok", "service": "cadence-jobspy-bridge"}


@app.get("/jobs/search")
def search_jobs(
    q: str = Query("software intern", description="Search query"),
    location: str = Query("India", description="Target location"),
    country: str = Query("India", description="country_indeed value"),
    job_type: Optional[str] = Query("internship", description="internship | fulltime"),
    hours_old: int = Query(72, ge=1, le=720),
    results_wanted: int = Query(20, ge=5, le=50),
):
    sites = ["indeed", "google", "naukri", "glassdoor"]
    try:
        df = scrape_jobs(
            site_name=sites,
            search_term=q,
            google_search_term=f"{q} {location} jobs",
            location=location,
            results_wanted=results_wanted,
            hours_old=hours_old,
            country_indeed=country,
            job_type=job_type if job_type in {"fulltime", "parttime", "internship", "contract"} else None,
        )
    except Exception as exc:
        return {"jobs": [], "error": str(exc)}

    results: List[dict] = []
    if df is not None and not df.empty:
        for _, row in df.iterrows():
            title = clean_str(row.get("title"))
            company = clean_str(row.get("company"), "Unknown")
            job_url = clean_str(row.get("job_url"))
            if not title or not job_url:
                continue

            date_posted = row.get("date_posted")
            if date_posted is not None and not (isinstance(date_posted, float) and math.isnan(date_posted)):
                posted_iso = clean_str(date_posted)
            else:
                posted_iso = datetime.now(timezone.utc).isoformat()

            is_remote = bool(row.get("is_remote")) if row.get("is_remote") is not None else False
            loc = clean_str(row.get("location"), location)
            if is_remote and "remote" not in loc.lower():
                loc = f"{loc} (Remote)"

            skills = []
            if is_remote:
                skills.append("Remote")
            if job_type:
                skills.append(job_type.capitalize())

            results.append(
                {
                    "title": title,
                    "company": company,
                    "location": loc,
                    "url": job_url,
                    "postedAt": posted_iso,
                    "source": f"jobspy-{clean_str(row.get('site'), 'board')}",
                    "skills": skills,
                }
            )

    return results
