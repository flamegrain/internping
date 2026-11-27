import os
import sys
import logging

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VENV_SITE = os.path.join(ROOT_DIR, "venv", "lib", "python3.11", "site-packages")
for p in (ROOT_DIR, VENV_SITE):
    if os.path.exists(p) and p not in sys.path:
        sys.path.insert(0, p)

import requests
from sqlalchemy import text
from sqlmodel import Session, select

from backend.models import Internship, Subscription
from backend.database import engine
from backend.main import generate_digest_html, DEFAULT_INTERNSHIP_TYPES

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")


def send_weekly_digest(dry_run: bool = False):
    resend_api_key = os.getenv("RESEND_API_KEY")
    sender_email = os.getenv("DIGEST_FROM_EMAIL", "Internship Aggregator <digest@internship-aggregator.dev>")

    with Session(engine) as session:
        try:
            rows = session.exec(text("SELECT email FROM subscription WHERE is_active = 1")).all()
            emails = [r[0] for r in rows if r and r[0]]
        except Exception as e:
            logging.warning(f"Could not query subscription table ({e}); defaulting to 0 subscribers.")
            emails = []

        latest_20 = session.exec(
            select(Internship)
            .where(
                Internship.status == "active",
                Internship.job_type.in_(DEFAULT_INTERNSHIP_TYPES),
            )
            .order_by(Internship.first_seen_at.desc())
            .limit(20)
        ).all()

    if not latest_20:
        logging.info("No active internships found for weekly digest.")
        return

    html_content = generate_digest_html(latest_20)
    logging.info(f"Prepared digest with {len(latest_20)} verified roles for {len(emails)} active subscriber(s).")

    if dry_run or not resend_api_key:
        if not resend_api_key and not dry_run:
            logging.warning("RESEND_API_KEY not configured; running in dry-run mode.")
        logging.info(f"[dry-run] Digest HTML size: {len(html_content)} bytes. First role: {latest_20[0].company} - {latest_20[0].role}")
        return

    sent = 0
    for recipient in emails:
        try:
            resp = requests.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {resend_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": sender_email,
                    "to": [recipient],
                    "subject": f"Weekly Verified Internships Digest ({len(latest_20)} New Roles)",
                    "html": html_content,
                },
                timeout=15,
            )
            resp.raise_for_status()
            sent += 1
        except Exception as e:
            logging.error(f"Failed sending digest to {recipient}: {e}")

    logging.info(f"Weekly digest dispatch complete: {sent}/{len(emails)} sent.")


if __name__ == "__main__":
    send_weekly_digest(dry_run="--dry-run" in sys.argv)
