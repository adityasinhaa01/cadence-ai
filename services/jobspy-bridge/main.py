import asyncio
from datetime import datetime, timezone
import multiprocessing
import os
import time
from typing import List, Optional
import math
from fastapi import FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from jobspy import scrape_jobs

app = FastAPI(title="Cadence JobSpy Bridge", version="0.3.0")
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


def _scrape_worker(
    q_out: multiprocessing.Queue,
    site_list: List[str],
    q: str,
    location: str,
    results_wanted: int,
    offset: int,
    hours_old: int,
    country: str,
    job_type: Optional[str],
) -> None:
    try:
        df = scrape_jobs(
            site_name=site_list,
            search_term=q,
            google_search_term=f"{q} {location} jobs",
            location=location,
            results_wanted=results_wanted,
            offset=offset,
            hours_old=hours_old,
            country_indeed=country,
            job_type=job_type if job_type in {"fulltime", "parttime", "internship", "contract"} else None,
        )
        rows: List[dict] = []
        if df is not None and not df.empty:
            for _, row in df.iterrows():
                title = clean_str(row.get("title"))
                company = clean_str(row.get("company"), "Unknown")
                job_url = clean_str(row.get("job_url"))
                if not title or not job_url:
                    continue
                date_posted = row.get("date_posted")
                posted_iso = (
                    clean_str(date_posted)
                    if date_posted is not None and not (isinstance(date_posted, float) and math.isnan(date_posted))
                    else ""
                )
                is_remote = bool(row.get("is_remote")) if row.get("is_remote") is not None else False
                loc = clean_str(row.get("location"), location)
                if is_remote and "remote" not in loc.lower():
                    loc = f"{loc} (Remote)"
                desc = clean_str(row.get("description"))[:6000]
                min_amt = clean_str(row.get("min_amount"))
                max_amt = clean_str(row.get("max_amount"))
                curr = clean_str(row.get("currency"))
                salary = f"{curr} {min_amt}-{max_amt}".strip() if (min_amt or max_amt) else ""
                rows.append(
                    {
                        "sourceJobId": clean_str(row.get("id")),
                        "title": title,
                        "company": company,
                        "location": loc,
                        "url": job_url,
                        "applyUrl": clean_str(row.get("job_url_direct")) or job_url,
                        "description": desc,
                        "salary": salary,
                        "postedAt": posted_iso or datetime.now(timezone.utc).isoformat(),
                        "source": f"jobspy-{clean_str(row.get('site'), 'board')}",
                        "skills": [],
                    }
                )
        q_out.put({"ok": True, "jobs": rows})
    except Exception as exc:
        q_out.put({"ok": False, "jobs": [], "error": str(exc)})


def _terminate_process(proc: multiprocessing.Process) -> None:
    if not proc.is_alive():
        proc.join(timeout=0.2)
        return
    proc.terminate()
    proc.join(timeout=0.5)
    if proc.is_alive():
        proc.kill()
        proc.join(timeout=0.5)


@app.get("/health")
def health():
    return {"status": "ok", "service": "cadence-jobspy-bridge", "version": "0.3.0"}


@app.get("/jobs/search")
async def search_jobs(
    request: Request,
    q: str = Query("software intern", description="Search query"),
    location: str = Query("India", description="Target location"),
    country: str = Query("India", description="country_indeed value"),
    job_type: Optional[str] = Query("internship", description="internship | fulltime"),
    hours_old: int = Query(168, ge=1, le=720),
    results_wanted: int = Query(50, ge=5, le=100),
    offset: int = Query(0, ge=0, le=500),
    sites: Optional[str] = Query("indeed,google,naukri,glassdoor", description="Comma-separated sites"),
):
    if await request.is_disconnected():
        return {"jobs": [], "total": 0, "warnings": ["Client disconnected before scrape"]}

    site_list = [s.strip() for s in (sites or "indeed,google,naukri,glassdoor").split(",") if s.strip()]
    ctx = multiprocessing.get_context("fork" if os.name != "nt" else "spawn")
    q_out: multiprocessing.Queue = ctx.Queue(maxsize=1)
    proc = ctx.Process(
        target=_scrape_worker,
        args=(q_out, site_list, q, location, results_wanted, offset, hours_old, country, job_type),
        daemon=True,
    )
    proc.start()

    deadline = time.monotonic() + 25.0
    try:
        while proc.is_alive():
            if await request.is_disconnected():
                _terminate_process(proc)
                return {"jobs": [], "total": 0, "warnings": ["Cancelled on client disconnect"]}
            if time.monotonic() >= deadline:
                _terminate_process(proc)
                return {"jobs": [], "total": 0, "error": "JobSpy subprocess timed out after 25s", "warnings": ["Timeout"]}
            await asyncio.sleep(0.2)

        proc.join(timeout=0.5)
        if not q_out.empty():
            payload = q_out.get_nowait()
            jobs = payload.get("jobs", [])
            err = payload.get("error")
            return {
                "jobs": jobs,
                "total": len(jobs),
                "error": err,
                "warnings": [err] if err else [],
            }
        return {"jobs": [], "total": 0, "warnings": []}
    finally:
        if proc.is_alive():
            _terminate_process(proc)
