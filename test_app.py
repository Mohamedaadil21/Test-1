"""Run with:  python -m unittest -v"""
import os
import tempfile
import unittest

_tmp = tempfile.TemporaryDirectory()
os.environ["GRADEBOOK_DB"] = os.path.join(_tmp.name, "import.db")
import app as gradebook  # noqa: E402


class GradebookTests(unittest.TestCase):
    def setUp(self):
        gradebook.app.config["DATABASE"] = os.path.join(_tmp.name, f"{self.id()}.db")
        gradebook.init_db()
        self.c = gradebook.app.test_client()

    def add(self, grade, name="Test Student", **extra):
        return self.c.post("/api/students", json={"student_name": name, "subject_key": 1, "grade": grade, **extra})

    def names(self, query):
        return [r["student_name"] for r in self.c.get(f"/api/students?{query}").get_json()]

    def test_web_entry_points(self):
        page = self.c.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b'href="static/style.css"', page.data)
        self.assertIn(b'src="static/app.js"', page.data)
        page.close()
        config = self.c.get("/config.js")
        self.assertEqual(config.status_code, 200)
        self.assertIn(b'GRADEBOOK_STORAGE_MODE = "api"', config.data)

    def test_remarks_boundary(self):
        for grade, expected in [(0, "FAIL"), (74, "FAIL"), (75, "PASS"), (100, "PASS")]:
            self.assertEqual(self.add(grade).get_json()["remarks"], expected)

    def test_remarks_cannot_be_entered(self):
        self.assertEqual(self.add(10, remarks="PASS").status_code, 400)
        con = gradebook.connect()
        with self.assertRaises(gradebook.sqlite3.OperationalError):
            con.execute("UPDATE mst_student SET remarks = 'PASS'")
        con.close()

    def test_invalid_input(self):
        for grade in (-1, 101, 75.5, "80", None, True):
            self.assertEqual(self.add(grade).status_code, 400, grade)
        self.assertEqual(self.add(80, name="   ").status_code, 400)
        r = self.c.post("/api/students", json={"student_name": "A", "subject_key": 999, "grade": 80})
        self.assertEqual(r.status_code, 400)

    def test_student_crud(self):
        key = self.add(60).get_json()["student_key"]
        url = f"/api/students/{key}"
        self.assertEqual(self.c.get(url).status_code, 200)
        r = self.c.put(url, json={"student_name": "Renamed", "subject_key": 2, "grade": 90})
        self.assertEqual((r.get_json()["student_name"], r.get_json()["remarks"]), ("Renamed", "PASS"))
        self.assertEqual(self.c.delete(url).status_code, 204)
        self.assertEqual(self.c.get(url).status_code, 404)

    def test_subject_crud(self):
        r = self.c.post("/api/subjects", json={"subject_name": "Physics"})
        self.assertEqual(r.status_code, 201)
        url = f"/api/subjects/{r.get_json()['subject_key']}"
        self.assertEqual(self.c.put(url, json={"subject_name": "Biology"}).get_json()["subject_name"], "Biology")
        self.assertEqual(self.c.get(url).status_code, 200)
        self.assertEqual(self.c.delete(url).status_code, 204)
        self.assertEqual(self.c.get(url).status_code, 404)

    def test_subject_rules(self):
        self.assertEqual(self.c.post("/api/subjects", json={"subject_name": "science"}).status_code, 409)
        self.assertEqual(self.c.delete("/api/subjects/1").status_code, 409)  # in use

    def test_view_search_and_filter(self):
        row = self.c.get("/api/students").get_json()[0]
        for column in ("student_name", "subject_name", "grade", "remarks"):
            self.assertIn(column, row)
        self.assertEqual(len(self.names("remarks=ALL")), 6)
        self.assertEqual(self.names("remarks=PASS"), ["Aarav Mehta", "Daniel Okafor", "Sofia Rossi"])
        self.assertEqual(self.names("remarks=FAIL"), ["Lucas Fernandez", "Mei Lin Chen", "Priya Nair"])
        self.assertEqual(self.names("search=PRIYA"), ["Priya Nair"])
        self.assertEqual(self.names("search=a&remarks=PASS"), ["Aarav Mehta", "Daniel Okafor", "Sofia Rossi"])
        self.assertEqual(self.names("search=%25"), [])


if __name__ == "__main__":
    unittest.main()
