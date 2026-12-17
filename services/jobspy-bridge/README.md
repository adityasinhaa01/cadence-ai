# Cadence JobSpy Bridge

Optional local FastAPI microservice that uses `python-jobspy` to fetch fresher & internship listings from **Indeed**, **Naukri**, **Google Jobs**, and **Glassdoor** into Cadence.

## Setup & Run

```bash
cd services/jobspy-bridge
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

Once running, Cadence's **Scrape Fresh Roles** button automatically queries `http://127.0.0.1:8000/jobs/search` (configurable via `LOCAL_JOB_SCRAPER_URL` in `.env`).
