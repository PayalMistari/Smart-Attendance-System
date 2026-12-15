"""Shared MongoDB operations and first-run data import."""
from datetime import date, datetime, timezone
import hashlib
import json
from pathlib import Path
import secrets

from flask import current_app

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def db():
    return current_app.extensions["smartface_db"]


def new_id(prefix):
    return prefix + "_" + secrets.token_hex(12)


def today():
    return date.today().isoformat()


def utc_time():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def password_hash(password, salt):
    # Use the same UTF-8 salt and scrypt parameters as the original admin records.
    return hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=64).hex()


def log_event(event, result, detail, **other):
    now = datetime.now()
    db().logs.insert_one({
        "id": new_id("log"), "at": utc_time(), "date": now.date().isoformat(),
        "time": now.strftime("%H:%M:%S"), "event": event, "result": result,
        "detail": detail, **other
    })


def initialize(database):
    """Create indexes before imports so concurrent scans cannot cause duplicates."""
    for name in ("admins", "students", "attendance", "logs"):
        database[name].create_index("id", unique=True)
    database.admins.create_index("email", unique=True)
    database.students.create_index("emailKey", unique=True)
    database.students.create_index("rollNoKey", unique=True)
    database.attendance.create_index([("studentId", 1), ("date", 1)], unique=True)
    database.logs.create_index([("date", 1), ("at", -1)])

    marker = {"_id": "original-json-import"}
    if not database.smartface_meta.find_one(marker):
        for name in ("admins", "students", "attendance", "logs"):
            file = DATA / (name + ".json")
            if not file.is_file() or database[name].find_one({}, {"_id": 1}):
                continue
            rows = json.loads(file.read_text(encoding="utf-8-sig"))
            if not isinstance(rows, list):
                raise ValueError(f"{file.name} must contain a list of records.")
            if name == "students":
                for row in rows:
                    row["email"] = row["emailKey"] = row["email"].strip().lower()
                    row["rollNoKey"] = str(row["rollNo"]).strip().lower()
            if rows:
                database[name].insert_many(rows)
        database.smartface_meta.update_one(
            marker, {"$setOnInsert": {"completedAt": datetime.now(timezone.utc)}}, upsert=True
        )

    if not database.admins.find_one({}, {"_id": 1}):
        salt = secrets.token_hex(16)
        database.admins.insert_one({
            "id": new_id("adm"), "name": "System Administrator", "role": "admin",
            "email": "admin@smartface.com", "salt": salt,
            "hash": password_hash("Admin@123", salt), "createdAt": utc_time()
        })
