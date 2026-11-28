# Gradebook

Web app that records student grades. Python (Flask) REST API, SQLite (SQL) database, HTML/CSS/JavaScript front end.

## Run
Needs Python 3.9 or newer.

    python -m pip install -r requirements.txt
    python app.py

Open http://127.0.0.1:5000. The database `gradebook.db` is created with sample data on first run.
Delete that file to reset.

## Test

    python -m unittest -v

## Host on GitHub Pages

The root `index.html` and relative asset paths support project Pages URLs such as `https://username.github.io/repository/`. If Pages is set to deploy the `main` branch from `/(root)`, pushing these files publishes the app automatically.

GitHub Pages cannot run Flask or SQLite. The Pages version stores grades in each visitor's browser using local storage; data does not sync between people or devices, and clearing that site's browser data removes it. The Flask version continues to use the API and SQLite when run locally.

## Requirements covered
| Requirement | Where |
|---|---|
| CRUD for mst_student | Students screen, `/api/students` |
| CRUD for mst_subject | Subjects screen, `/api/subjects` |
| Remarks = PASS if grade >= 75, else FAIL | Generated column in `schema.sql` |
| Remarks not manually entered | Read-only field; API rejects it; database blocks writes |
| Gradebook dashboard and view | Summary metrics and student, subject, grade, and remarks from `vw_gradebook` |
| Search by student name | Search box (case-insensitive, partial match) |
| Filter All / Pass / Fail | Filter buttons, works together with search |

## Assumptions
- Tables follow the specification: each `mst_student` row holds one subject and one grade.
- Grades are whole numbers from 0 to 100.
- A subject that has grade records cannot be deleted.
- No login, as none was requested. Intended to run locally.
