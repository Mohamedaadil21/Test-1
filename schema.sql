CREATE TABLE IF NOT EXISTS mst_subject (
    subject_key   INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_name  TEXT NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE IF NOT EXISTS mst_student (
    student_key   INTEGER PRIMARY KEY AUTOINCREMENT,
    student_name  TEXT NOT NULL,
    subject_key   INTEGER NOT NULL REFERENCES mst_subject(subject_key) ON DELETE RESTRICT,
    grade         INTEGER NOT NULL CHECK (typeof(grade) = 'integer' AND grade BETWEEN 0 AND 100),
    -- Computed by the database, so nobody can type a value into it.
    remarks       TEXT GENERATED ALWAYS AS (CASE WHEN grade >= 75 THEN 'PASS' ELSE 'FAIL' END) STORED
);

CREATE VIEW IF NOT EXISTS vw_gradebook AS
SELECT s.student_key, s.student_name, s.subject_key, j.subject_name, s.grade, s.remarks
FROM mst_student s
JOIN mst_subject j ON j.subject_key = s.subject_key;
