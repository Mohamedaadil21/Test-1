"""Gradebook: Flask REST API + SQLite."""
import os
import sqlite3
from pathlib import Path

from flask import Flask, g, jsonify, request, send_file

BASE = Path(__file__).parent
app = Flask(__name__)
app.config["DATABASE"] = os.environ.get("GRADEBOOK_DB", str(BASE / "gradebook.db"))

SEED_SUBJECTS = ["Mathematics", "Science", "English", "History"]
SEED_STUDENTS = [  # (key, name, subject, grade)
    (1001, "Aarav Mehta", "Mathematics", 88),
    (1002, "Priya Nair", "Science", 72),
    (1003, "Daniel Okafor", "English", 91),
    (1004, "Mei Lin Chen", "History", 64),
    (1005, "Sofia Rossi", "Mathematics", 75),
    (1006, "Lucas Fernandez", "Science", 59),
]


def connect():
    con = sqlite3.connect(app.config["DATABASE"])
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init_db():
    """Create tables; add sample data only when the database file is new."""
    is_new = not Path(app.config["DATABASE"]).exists()
    con = connect()
    with con:
        con.executescript((BASE / "schema.sql").read_text())
        if is_new:
            con.executemany("INSERT INTO mst_subject (subject_name) VALUES (?)",
                            [(n,) for n in SEED_SUBJECTS])
            con.executemany(
                "INSERT INTO mst_student (student_key, student_name, subject_key, grade) "
                "VALUES (?, ?, (SELECT subject_key FROM mst_subject WHERE subject_name = ?), ?)",
                SEED_STUDENTS)
    con.close()


def db():
    if "db" not in g:
        g.db = connect()
    return g.db


@app.teardown_appcontext
def close_db(_error):
    con = g.pop("db", None)
    if con:
        con.close()


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message, self.status = message, status


@app.errorhandler(ApiError)
def handle_api_error(error):
    return jsonify(error=error.message), error.status


# ---------- validation ----------
def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Request body must be a JSON object.")
    return data


def required_name(data, field, label):
    value = data.get(field)
    if not isinstance(value, str) or not value.strip():
        raise ApiError(f"{label} is required.")
    if len(value.strip()) > 100:
        raise ApiError(f"{label} must be 100 characters or fewer.")
    return value.strip()


def student_fields():
    data = body()
    if "remarks" in data:
        raise ApiError("Remarks is calculated from the grade and cannot be entered.")
    name = required_name(data, "student_name", "Student name")
    subject_key, grade = data.get("subject_key"), data.get("grade")
    if type(subject_key) is not int or not 0 < subject_key < 2**62 or not db().execute(
            "SELECT 1 FROM mst_subject WHERE subject_key = ?", (subject_key,)).fetchone():
        raise ApiError("Select a valid subject.")
    if type(grade) is not int or not 0 <= grade <= 100:
        raise ApiError("Grade must be a whole number from 0 to 100.")
    return name, subject_key, grade


def get_student_or_404(key):
    row = db().execute("SELECT * FROM vw_gradebook WHERE student_key = ?", (key,)).fetchone()
    if not row:
        raise ApiError("Student not found.", 404)
    return dict(row)


def get_subject_or_404(key):
    row = db().execute("SELECT * FROM mst_subject WHERE subject_key = ?", (key,)).fetchone()
    if not row:
        raise ApiError("Subject not found.", 404)
    return dict(row)


# ---------- pages ----------
@app.get("/")
def index():
    return send_file(BASE / "index.html")


@app.get("/config.js")
def runtime_config():
    return app.response_class(
        'window.GRADEBOOK_STORAGE_MODE = "api";',
        mimetype="application/javascript",
    )


# ---------- gradebook view: search + filter ----------
@app.get("/api/students")
def list_students():
    search = request.args.get("search", "").strip()
    remarks = request.args.get("remarks", "ALL").upper()
    if remarks not in ("ALL", "PASS", "FAIL"):
        raise ApiError("remarks filter must be ALL, PASS or FAIL.")

    sql, params = "SELECT * FROM vw_gradebook WHERE 1 = 1", []
    if search:
        # instr() treats % and _ as normal characters, unlike LIKE
        sql += " AND instr(lower(student_name), lower(?)) > 0"
        params.append(search)
    if remarks != "ALL":
        sql += " AND remarks = ?"
        params.append(remarks)
    sql += " ORDER BY student_name COLLATE NOCASE, student_key"
    return jsonify([dict(r) for r in db().execute(sql, params)])


# ---------- mst_student CRUD ----------
@app.get("/api/students/<int:key>")
def read_student(key):
    return jsonify(get_student_or_404(key))


@app.post("/api/students")
def create_student():
    fields = student_fields()
    with db() as con:
        key = con.execute(
            "INSERT INTO mst_student (student_name, subject_key, grade) VALUES (?, ?, ?)",
            fields).lastrowid
    return jsonify(get_student_or_404(key)), 201


@app.put("/api/students/<int:key>")
def update_student(key):
    get_student_or_404(key)
    fields = student_fields()
    with db() as con:
        con.execute("UPDATE mst_student SET student_name = ?, subject_key = ?, grade = ? "
                    "WHERE student_key = ?", (*fields, key))
    return jsonify(get_student_or_404(key))


@app.delete("/api/students/<int:key>")
def delete_student(key):
    get_student_or_404(key)
    with db() as con:
        con.execute("DELETE FROM mst_student WHERE student_key = ?", (key,))
    return "", 204


# ---------- mst_subject CRUD ----------
@app.get("/api/subjects")
def list_subjects():
    rows = db().execute("SELECT * FROM mst_subject ORDER BY subject_name COLLATE NOCASE")
    return jsonify([dict(r) for r in rows])


@app.get("/api/subjects/<int:key>")
def read_subject(key):
    return jsonify(get_subject_or_404(key))


def save_subject(sql, params):
    try:
        with db() as con:
            return con.execute(sql, params).lastrowid
    except sqlite3.IntegrityError:
        raise ApiError("A subject with this name already exists.", 409)


@app.post("/api/subjects")
def create_subject():
    name = required_name(body(), "subject_name", "Subject name")
    key = save_subject("INSERT INTO mst_subject (subject_name) VALUES (?)", (name,))
    return jsonify(get_subject_or_404(key)), 201


@app.put("/api/subjects/<int:key>")
def update_subject(key):
    get_subject_or_404(key)
    name = required_name(body(), "subject_name", "Subject name")
    save_subject("UPDATE mst_subject SET subject_name = ? WHERE subject_key = ?", (name, key))
    return jsonify(get_subject_or_404(key))


@app.delete("/api/subjects/<int:key>")
def delete_subject(key):
    get_subject_or_404(key)
    try:
        with db() as con:
            con.execute("DELETE FROM mst_subject WHERE subject_key = ?", (key,))
    except sqlite3.IntegrityError:
        raise ApiError("This subject has grade records. Change or delete them first.", 409)
    return "", 204


init_db()

if __name__ == "__main__":
    app.run(port=int(os.environ.get("PORT", 5000)))
