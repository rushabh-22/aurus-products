import os
import time
from sqlalchemy import text
from sqlalchemy.orm import Session

def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name, str(default))
    try:
        return max(1, int(raw))
    except (TypeError, ValueError):
        return default


MAX_CONCURRENT = _int_env("MAX_CONCURRENT_DOC_TASKS", 6)  # cap concurrency to control memory pressure
WAIT_INTERVAL = _int_env("DOC_TASK_SLOT_WAIT_SECONDS", 1)  # seconds between retries when all slots are busy


def acquire_slot(db: Session, wait_interval: int = WAIT_INTERVAL) -> int:
    """
    Acquire one of MAX_CONCURRENT advisory lock slots.
    Returns the acquired slot_id (0..MAX_CONCURRENT-1).
    Blocks until a slot is available.
    """
    while True:
        for slot_id in range(MAX_CONCURRENT):
            result = db.execute(
                text("SELECT pg_try_advisory_lock(:slot_id)"),
                {"slot_id": slot_id},
            ).scalar()
            if result:
                return slot_id
        # No slot available, wait and retry
        time.sleep(wait_interval)


def release_slot(db: Session, slot_id: int):
    """
    Release the advisory lock slot.
    """
    db.execute(text("SELECT pg_advisory_unlock(:slot_id)"), {"slot_id": slot_id})
    # Commit not required, but safe
    db.commit()
