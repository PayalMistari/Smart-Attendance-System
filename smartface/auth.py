"""Admin and student logins with expiring, role-specific bearer tokens."""
from functools import wraps
import hmac
import secrets
from threading import Lock
from time import monotonic

from flask import Blueprint, abort, current_app, g, request

from .storage import db, log_event, password_hash

auth = Blueprint("auth", __name__, url_prefix="/api")
LOCK = Lock()
SESSION_SECONDS = 8 * 60 * 60


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, "Please send a JSON object.")
    return data


def text(data, key):
    value = data.get(key, "")
    if not isinstance(value, str):
        abort(400, f"Invalid {key}.")
    return value.strip()


def start_session(role, user):
    token = secrets.token_hex(24)
    sessions = current_app.extensions["sessions"]
    now = monotonic()
    with LOCK:
        for key in [k for k, value in sessions.items() if value["expires"] <= now]:
            del sessions[key]
        sessions[token] = {"role": role, "user": user, "expires": now + SESSION_SECONDS}
    return {"ok": True, "token": token, role: user}


def require(role):
    def decorate(view):
        @wraps(view)
        def checked(*args, **kwargs):
            header = request.headers.get("Authorization", "")
            token = header[7:] if header.startswith("Bearer ") else ""
            sessions = current_app.extensions["sessions"]
            with LOCK:
                session = sessions.get(token)
                if not session or session["expires"] <= monotonic():
                    sessions.pop(token, None)
                    abort(401, "Your session has expired. Please log in again.")
                if session["role"] != role:
                    abort(403, "You do not have permission to view this page.")
                g.token, g.user = token, session["user"]
            return view(*args, **kwargs)
        return checked
    return decorate


@auth.post("/admin/login")
def admin_login():
    data = body()
    email = text(data, "email").lower()
    password = data.get("password")
    if not email or not isinstance(password, str) or not password:
        abort(400, "Both email and password are required.")
    admin = db().admins.find_one({"email": email})
    if not admin or not hmac.compare_digest(password_hash(password, admin["salt"]), admin["hash"]):
        log_event("ADMIN_LOGIN", "FAILED", "Invalid credentials", email=email)
        abort(401, "Incorrect email or password. Please try again.")
    log_event("ADMIN_LOGIN", "SUCCESS", email)
    return start_session("admin", {k: admin[k] for k in ("id", "name", "email")})


@auth.post("/student/login")
def student_login():
    data = body()
    roll, email = text(data, "rollNo"), text(data, "email").lower()
    if not roll or not email:
        abort(400, "Enter both your roll number and email.")
    student = db().students.find_one({"rollNoKey": roll.lower(), "emailKey": email})
    if not student or student.get("active") is False:
        log_event("STUDENT_LOGIN", "FAILED", "Invalid roll no / email", rollNo=roll)
        abort(401, "Check your roll number and registered email or contact an admin.")
    log_event("STUDENT_LOGIN", "SUCCESS", roll + " - " + student["name"])
    return start_session("student", {k: student[k] for k in ("id", "name", "rollNo", "className", "department")})


@auth.get("/admin/me")
@require("admin")
def admin_profile():
    return {"ok": True, "admin": g.user}


def logout():
    with LOCK:
        current_app.extensions["sessions"].pop(g.token, None)
    return {"ok": True, "message": "You have been logged out."}


@auth.post("/admin/logout")
@require("admin")
def admin_logout():
    return logout()


@auth.post("/student/logout")
@require("student")
def student_logout():
    return logout()
