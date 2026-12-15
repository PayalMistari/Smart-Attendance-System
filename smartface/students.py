"""Student registration, editing, deletion and the student dashboard."""
import re

from flask import Blueprint, abort, g, request

from .auth import body, require, text
from .face_match import valid_descriptor
from .storage import db, log_event, new_id, today, utc_time

students = Blueprint("students", __name__, url_prefix="/api")
REQUIRED = ("name", "rollNo", "email", "className", "department")
IMAGE = re.compile(r"data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*")


def get_student(student_id):
    student = db().students.find_one({"id": student_id})
    if not student:
        abort(404, "Student not found.")
    return student


def public_student(student):
    # The client never receives stored face descriptors or database identifiers.
    fields = REQUIRED + ("id", "phone", "faceRegistered", "active", "createdAt")
    view = {key: student.get(key) for key in fields}
    image = student.get("faceImage") or ""
    view["faceImage"] = image if isinstance(image, str) and IMAGE.fullmatch(image) else None
    return view


def registration(data, old=None):
    record = dict(old or {})
    for key in REQUIRED + ("phone",):
        if key in data:
            record[key] = text(data, key)
    if any(not record.get(key) for key in REQUIRED):
        abort(400, "Name, roll number, email, class and department are required.")
    record.setdefault("phone", "")
    record["email"] = record["email"].lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", record["email"]):
        abort(400, "Enter a valid email address.")
    record["emailKey"] = record["email"]
    record["rollNoKey"] = record["rollNo"].lower()
    for key, label in (("rollNoKey", "roll number"), ("emailKey", "email")):
        found = db().students.find_one({key: record[key]}, {"id": 1})
        if found and found["id"] != record.get("id"):
            abort(409, f"This {label} is already registered.")
    if "faceDescriptor" in data:
        descriptor = data["faceDescriptor"]
        if descriptor is not None and not valid_descriptor(descriptor):
            abort(400, "Face data is invalid. Please scan the face again.")
        record["faceDescriptor"] = descriptor
    if "faceImage" in data:
        photo = data["faceImage"]
        if photo is not None and (not isinstance(photo, str) or not IMAGE.fullmatch(photo)):
            abort(400, "Invalid camera image. Please capture a new image.")
        record["faceImage"] = photo
    record["faceRegistered"] = valid_descriptor(record.get("faceDescriptor"))
    if old is None:
        record.update(id=new_id("stu"), active=True, createdAt=utc_time())
    elif "active" in data:
        if type(data["active"]) is not bool:
            abort(400, "Invalid student status.")
        record["active"] = data["active"]
    return record


def history(student_id):
    return list(db().attendance.find({"studentId": student_id}, {"_id": 0}).sort("date", -1))


@students.get("/admin/students")
@require("admin")
def list_students():
    search = request.args.get("search", "").strip().casefold()
    present = set(db().attendance.distinct("studentId", {"date": today()}))
    result = []
    for student in db().students.find({}, {"faceDescriptor": 0}).sort("createdAt", -1):
        if search and search not in " ".join(student.get(k, "") for k in REQUIRED).casefold():
            continue
        view = public_student(student)
        view["todayStatus"] = "PRESENT" if student["id"] in present else "ABSENT"
        result.append(view)
    return {"ok": True, "students": result, "count": len(result)}


@students.post("/admin/students")
@require("admin")
def register():
    student = registration(body())
    db().students.insert_one(student)
    log_event("STUDENT_REGISTERED", "SUCCESS", f"{student['name']} ({student['rollNo']})",
              faceRegistered=student["faceRegistered"], by=g.user["email"])
    return {"ok": True, "student": public_student(student),
            "message": "Student registered successfully."}, 201


@students.get("/admin/students/<student_id>")
@require("admin")
def details(student_id):
    view = public_student(get_student(student_id))
    records = history(student_id)
    view["todayStatus"] = "PRESENT" if any(r["date"] == today() for r in records) else "ABSENT"
    return {"ok": True, "student": view, "history": records}


@students.put("/admin/students/<student_id>")
@require("admin")
def edit(student_id):
    student = registration(body(), get_student(student_id))
    db().students.replace_one({"id": student_id}, student)
    log_event("STUDENT_UPDATED", "SUCCESS", f"{student['name']} ({student['rollNo']})",
              by=g.user["email"])
    return {"ok": True, "student": public_student(student), "message": "Student details updated."}


@students.delete("/admin/students/<student_id>")
@require("admin")
def delete(student_id):
    student = get_student(student_id)
    db().students.delete_one({"id": student_id})
    db().attendance.delete_many({"studentId": student_id})
    log_event("STUDENT_DELETED", "SUCCESS", f"{student['name']} ({student['rollNo']})",
              by=g.user["email"])
    return {"ok": True, "message": student["name"] + " was deleted."}


@students.get("/student/me")
@require("student")
def student_dashboard():
    student = public_student(get_student(g.user["id"]))
    records = history(student["id"])
    day = today()
    current = next((row for row in records if row["date"] == day), {})
    present = sum(row["status"] == "PRESENT" for row in records)
    total = len(records)
    return {
        "ok": True, "student": student, "history": records[:30],
        "today": {
            "date": day, "status": "PRESENT" if current else "ABSENT",
            "time": current.get("time"), "gate": current.get("gate"),
            "message": ("Your attendance has been marked successfully." if current else
                        "Your attendance has not been marked yet today. Scan your face at the college entrance.")
        },
        "summary": {
            "totalDays": total, "presentDays": present, "absentDays": total - present,
            "percentage": int(100 * present / total + 0.5) if total else 0
        }
    }


@students.get("/student/attendance")
@require("student")
def my_records():
    return {"ok": True, "records": history(g.user["id"])}
