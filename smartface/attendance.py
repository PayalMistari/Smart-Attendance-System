"""Face scans, daily attendance, reports and the admin dashboard."""
from datetime import datetime

from flask import Blueprint, abort, request
from pymongo.errors import DuplicateKeyError

from .auth import body, require, text
from .face_match import THRESHOLD, closest_face, valid_descriptor
from .storage import db, log_event, new_id, today, utc_time

attendance = Blueprint("attendance", __name__, url_prefix="/api")


@attendance.post("/attendance/scan")
def scan():
    data = body()
    vector = data.get("descriptor")
    if not valid_descriptor(vector):
        abort(400, "Face data is invalid. Stand in front of the camera and try again.")
    gate = text(data, "gate") or "Main Entrance"
    candidates = db().students.find(
        {"faceRegistered": True, "active": {"$ne": False}}, {"faceImage": 0}
    )
    student, distance, confidence = closest_face(vector, candidates)
    if not student or distance > THRESHOLD:
        nearest = round(distance, 4) if student else None
        detail = f"Nearest distance {nearest}" if student else "No registered faces"
        log_event("FACE_SCAN", "UNKNOWN", detail, gate=gate, distance=nearest)
        return {
            "ok": True, "result": "UNKNOWN", "distance": nearest, "confidence": confidence,
            "message": "Face not recognized. Ask an admin to register your face."
        }

    now = datetime.now()
    key = {"studentId": student["id"], "date": now.date().isoformat()}
    record = {
        **key, "id": new_id("att"), "rollNo": student["rollNo"], "name": student["name"],
        "className": student["className"], "department": student["department"],
        "time": now.strftime("%H:%M:%S"), "status": "PRESENT", "method": "FACE_RECOGNITION",
        "confidence": confidence, "gate": gate, "markedAt": utc_time()
    }
    # The unique studentId + date index handles simultaneous camera requests.
    try:
        db().attendance.insert_one(record)
        result, message = "MATCH", "Attendance marked - PRESENT"
    except DuplicateKeyError:
        record = db().attendance.find_one(key)
        if not record:
            raise
        result, message = "ALREADY_MARKED", "Attendance has already been marked for today."

    log_event("FACE_SCAN", result, f"{student['name']} ({student['rollNo']})",
              studentId=student["id"], gate=gate, confidence=confidence)
    return {
        "ok": True, "result": result, "message": message, "student": {"name": student["name"]},
        "confidence": confidence, "attendance": {k: record[k] for k in ("status", "date", "time")}
    }


def stats(day, total):
    present = db().attendance.count_documents({"date": day, "status": "PRESENT"})
    return {"date": day, "total": total, "present": present, "absent": max(0, total - present),
            "percentage": int(100 * present / total + 0.5) if total else 0}


def report(total, limit):
    dates = set(db().attendance.distinct("date"))
    day = today()
    dates.discard(day)
    days = [day] + sorted(dates, reverse=True)
    return [stats(d, total) for d in days[:limit]]


def summary():
    now = stats(today(), db().students.count_documents({}))
    scans = {"event": "FACE_SCAN", "date": now["date"]}
    return {
        "date": now["date"], "totalStudents": now["total"], "presentStudents": now["present"],
        "absentStudents": now["absent"], "attendancePercentage": now["percentage"],
        "scansToday": db().logs.count_documents(scans),
        "unknownFacesToday": db().logs.count_documents({**scans, "result": "UNKNOWN"})
    }


@attendance.get("/attendance/summary")
def kiosk_summary():
    return {"ok": True, "summary": summary()}


@attendance.get("/admin/stats")
@require("admin")
def dashboard():
    data = summary()
    count = db().students.count_documents({"faceRegistered": True})
    data.update(faceRegistered=count, pendingFace=data["totalStudents"] - count)
    return {"ok": True, "stats": data, "report": report(data["totalStudents"], 7)}


@attendance.get("/attendance/today")
@attendance.get("/attendance/date/<day>")
@attendance.get("/admin/attendance")
@require("admin")
def records(day=None):
    if request.path == "/api/attendance/today":
        day = today()
    elif day is None:
        day = request.args.get("date", "").strip()
    search = request.args.get("search", "").strip().casefold()
    query = {"date": day} if day else {}
    rows = list(db().attendance.find(query, {"_id": 0}).sort([("date", -1), ("time", -1)]))
    if search:
        keys = ("name", "rollNo", "className", "department")
        rows = [r for r in rows if search in " ".join(r.get(k, "") for k in keys).casefold()]
    total = db().students.count_documents({})
    totals = stats(day, total) if day else {"present": len(rows), "total": total}
    return {"ok": True, "count": len(rows), "records": rows, "summary": totals}


@attendance.get("/admin/report")
@require("admin")
def daily_report():
    days = min(60, max(1, request.args.get("days", 14, type=int)))
    return {"ok": True, "report": report(db().students.count_documents({}), days)}


@attendance.get("/admin/logs")
@require("admin")
def logs():
    day = request.args.get("date", "").strip()
    limit = min(200, max(1, request.args.get("limit", 60, type=int)))
    rows = db().logs.find({"date": day} if day else {}, {"_id": 0}).sort("at", -1).limit(limit)
    return {"ok": True, "logs": list(rows)}
