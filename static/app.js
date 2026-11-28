const $ = (id) => document.getElementById(id);
const state = { page: "gradebook", search: "", remarks: "ALL", loadId: 0 };
const TITLES = { gradebook: "Gradebook", students: "Students", subjects: "Subjects" };
const DESCRIPTIONS = {
  gradebook: "A clear view of student progress, all in one place.",
  students: "Manage student names, subjects, and grade records.",
  subjects: "Add and update the subjects taught in your class.",
};
const LOCAL_STORAGE_KEY = "gradebook.data.v1";
const LOCAL_SEED = {
  subjects: [
    { subject_key: 1, subject_name: "Mathematics" },
    { subject_key: 2, subject_name: "Science" },
    { subject_key: 3, subject_name: "English" },
    { subject_key: 4, subject_name: "History" },
  ],
  students: [
    { student_key: 1001, student_name: "Aarav Mehta", subject_key: 1, grade: 88 },
    { student_key: 1002, student_name: "Priya Nair", subject_key: 2, grade: 72 },
    { student_key: 1003, student_name: "Daniel Okafor", subject_key: 3, grade: 91 },
    { student_key: 1004, student_name: "Mei Lin Chen", subject_key: 4, grade: 64 },
    { student_key: 1005, student_name: "Sofia Rossi", subject_key: 1, grade: 75 },
    { student_key: 1006, student_name: "Lucas Fernandez", subject_key: 2, grade: 59 },
  ],
  next_student_key: 1007,
  next_subject_key: 5,
};
let saveForm = null;
let toastTimer;

function saveLocalStore(store) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
  } catch (error) {
    throw new Error(`Could not save gradebook data in this browser: ${error.message}`);
  }
}

function readLocalStore() {
  let serialized;
  try {
    serialized = localStorage.getItem(LOCAL_STORAGE_KEY);
  } catch (error) {
    throw new Error(`Could not access this browser's storage: ${error.message}`);
  }
  if (serialized === null) {
    const initial = JSON.parse(JSON.stringify(LOCAL_SEED));
    saveLocalStore(initial);
    return initial;
  }

  let store;
  try {
    store = JSON.parse(serialized);
  } catch {
    throw new Error("Saved gradebook data is invalid. Clear this site's browser data to reset it.");
  }
  if (!store || !Array.isArray(store.students) || !Array.isArray(store.subjects)
    || !Number.isInteger(store.next_student_key) || !Number.isInteger(store.next_subject_key)) {
    throw new Error("Saved gradebook data has an unexpected format. Clear this site's browser data to reset it.");
  }
  return store;
}

function localStudentView(store, student) {
  const subject = store.subjects.find((item) => item.subject_key === student.subject_key);
  if (!subject) throw new Error("A grade record refers to a missing subject.");
  return {
    ...student,
    subject_name: subject.subject_name,
    remarks: student.grade >= 75 ? "PASS" : "FAIL",
  };
}

function localStudentFields(data, store) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Request body must be an object.");
  }
  if (Object.hasOwn(data, "remarks")) {
    throw new Error("Remarks is calculated from the grade and cannot be entered.");
  }
  const studentName = data.student_name;
  if (typeof studentName !== "string" || !studentName.trim()) {
    throw new Error("Student name is required.");
  }
  if (studentName.trim().length > 100) throw new Error("Student name must be 100 characters or fewer.");
  if (!Number.isInteger(data.subject_key)
    || !store.subjects.some((subject) => subject.subject_key === data.subject_key)) {
    throw new Error("Select a valid subject.");
  }
  if (!Number.isInteger(data.grade) || data.grade < 0 || data.grade > 100) {
    throw new Error("Grade must be a whole number from 0 to 100.");
  }
  return {
    student_name: studentName.trim(),
    subject_key: data.subject_key,
    grade: data.grade,
  };
}

function localSubjectName(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Request body must be an object.");
  }
  if (typeof data.subject_name !== "string" || !data.subject_name.trim()) {
    throw new Error("Subject name is required.");
  }
  if (data.subject_name.trim().length > 100) {
    throw new Error("Subject name must be 100 characters or fewer.");
  }
  return data.subject_name.trim();
}

function localApi(url, method, data) {
  const route = new URL(url, location.href);
  const path = route.pathname.replace(/\/+$/, "") || "/";
  const studentMatch = path.match(/^\/api\/students\/(\d+)$/);
  const subjectMatch = path.match(/^\/api\/subjects\/(\d+)$/);
  const store = readLocalStore();

  if (path === "/api/students" && method === "GET") {
    const search = (route.searchParams.get("search") || "").trim().toLowerCase();
    const remarks = (route.searchParams.get("remarks") || "ALL").toUpperCase();
    if (!["ALL", "PASS", "FAIL"].includes(remarks)) {
      throw new Error("remarks filter must be ALL, PASS or FAIL.");
    }
    return store.students
      .map((student) => localStudentView(store, student))
      .filter((student) => !search || student.student_name.toLowerCase().includes(search))
      .filter((student) => remarks === "ALL" || student.remarks === remarks)
      .sort((a, b) => a.student_name.localeCompare(b.student_name) || a.student_key - b.student_key);
  }
  if (path === "/api/students" && method === "POST") {
    const student = { student_key: store.next_student_key++, ...localStudentFields(data, store) };
    store.students.push(student);
    saveLocalStore(store);
    return localStudentView(store, student);
  }
  if (studentMatch) {
    const key = Number(studentMatch[1]);
    const index = store.students.findIndex((student) => student.student_key === key);
    if (index < 0) throw new Error("Student not found.");
    if (method === "GET") return localStudentView(store, store.students[index]);
    if (method === "PUT") {
      store.students[index] = { student_key: key, ...localStudentFields(data, store) };
      saveLocalStore(store);
      return localStudentView(store, store.students[index]);
    }
    if (method === "DELETE") {
      store.students.splice(index, 1);
      saveLocalStore(store);
      return null;
    }
  }
  if (path === "/api/subjects" && method === "GET") {
    return [...store.subjects].sort((a, b) => a.subject_name.localeCompare(b.subject_name));
  }
  if (path === "/api/subjects" && method === "POST") {
    const subjectName = localSubjectName(data);
    if (store.subjects.some((subject) => subject.subject_name.toLowerCase() === subjectName.toLowerCase())) {
      throw new Error("A subject with this name already exists.");
    }
    const subject = { subject_key: store.next_subject_key++, subject_name: subjectName };
    store.subjects.push(subject);
    saveLocalStore(store);
    return subject;
  }
  if (subjectMatch) {
    const key = Number(subjectMatch[1]);
    const index = store.subjects.findIndex((subject) => subject.subject_key === key);
    if (index < 0) throw new Error("Subject not found.");
    if (method === "GET") return store.subjects[index];
    if (method === "PUT") {
      const subjectName = localSubjectName(data);
      if (store.subjects.some((subject) => subject.subject_key !== key
        && subject.subject_name.toLowerCase() === subjectName.toLowerCase())) {
        throw new Error("A subject with this name already exists.");
      }
      store.subjects[index] = { subject_key: key, subject_name: subjectName };
      saveLocalStore(store);
      return store.subjects[index];
    }
    if (method === "DELETE") {
      if (store.students.some((student) => student.subject_key === key)) {
        throw new Error("This subject has grade records. Change or delete them first.");
      }
      store.subjects.splice(index, 1);
      saveLocalStore(store);
      return null;
    }
  }
  throw new Error("Requested gradebook resource was not found.");
}

async function api(url, method = "GET", data) {
  if (window.GRADEBOOK_STORAGE_MODE === "local") return localApi(url, method, data);
  const res = await fetch(url, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed.");
  return json;
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const code = (prefix, key) => `${prefix}-${String(key).padStart(4, "0")}`;
const badge = (remark) => el("span", { className: `badge ${remark}` },
  el("span", { className: "badge-dot", "aria-hidden": "true" }), remark);
const studentCell = (student) => el("td", { className: "student-cell" },
  el("span", { className: "student-avatar", "aria-hidden": "true",
    textContent: student.student_name.trim().charAt(0).toUpperCase() }),
  el("span", { className: "student-details" },
    el("strong", { textContent: student.student_name }),
    el("small", { textContent: code("STU", student.student_key) })));

function actions(onEdit, onDelete) {
  return el("td", { className: "row-actions" },
    el("button", { type: "button", className: "text-button", textContent: "Edit", onclick: onEdit }),
    el("button", { type: "button", className: "text-button danger", textContent: "Delete", onclick: onDelete }));
}

function renderTable(headers, rows, emptyMessage) {
  $("thead").replaceChildren(el("tr", {}, ...headers.map((header) =>
    el("th", { textContent: header.label, className: header.className || "" }))));
  $("tbody").replaceChildren(...(rows.length ? rows : [el("tr", {},
    el("td", { colSpan: headers.length, className: "empty-cell" },
      el("span", { className: "empty-icon", "aria-hidden": "true" }, "—"),
      el("strong", { textContent: emptyMessage }),
      el("small", { textContent: "Try adjusting your search or add a new record." })))]));
  $("record-count").textContent = `${rows.length} ${rows.length === 1 ? "record" : "records"}`;
}

function metric(value, label, detail, accent) {
  return el("article", { className: `metric-card ${accent}` },
    el("div", { className: "metric-topline" },
      el("span", { className: "metric-label", textContent: label }),
      el("span", { className: "metric-mark", "aria-hidden": "true" })),
    el("strong", { className: "metric-value", textContent: value }),
    el("span", { className: "metric-detail", textContent: detail }));
}

function updateMetrics(records, subjects) {
  const passed = records.filter((record) => record.remarks === "PASS").length;
  const average = records.length
    ? Math.round(records.reduce((total, record) => total + record.grade, 0) / records.length)
    : null;
  const passRate = records.length ? Math.round((passed / records.length) * 100) : 0;
  $("stats").replaceChildren(
    metric(records.length, "GRADE RECORDS", "Across all students", "violet"),
    metric(`${passRate}%`, "PASS RATE", `${passed} of ${records.length} ${records.length === 1 ? "record" : "records"} passing`, "green"),
    metric(average === null ? "—" : `${average}%`, "CLASS AVERAGE", "Average grade across records", "blue"),
    metric(subjects.length, "SUBJECTS", "Available for grade records", "amber"));
}

async function render() {
  const id = ++state.loadId;
  const page = state.page;
  const isGradebook = page === "gradebook";
  $("heading").textContent = TITLES[page];
  $("crumb").textContent = TITLES[page];
  $("page-description").textContent = DESCRIPTIONS[page];
  $("table-title").textContent = page === "subjects"
    ? "Subject list" : page === "students" ? "Student records" : "Student progress";
  $("add-label").textContent = page === "subjects" ? "Add subject" : "Add grade record";
  $("search-wrap").hidden = !isGradebook;
  $("filter").hidden = !isGradebook;
  $("stats").hidden = !isGradebook;
  $("stats").setAttribute("aria-hidden", String(!isGradebook));
  $("error").textContent = "";
  document.querySelectorAll("nav a").forEach((link) =>
    link.classList.toggle("active", link.dataset.page === page));
  $("pass-mark-note").hidden = !isGradebook;

  try {
    if (page === "subjects") {
      const subjects = await api("/api/subjects");
      if (id !== state.loadId) return;
      $("summary").textContent = `${subjects.length} ${subjects.length === 1 ? "subject" : "subjects"} in your class`;
      renderTable(
        [{ label: "SUBJECT KEY" }, { label: "SUBJECT NAME" }, { label: "", className: "actions-heading" }],
        subjects.map((subject) => el("tr", { className: "data-row" },
          el("td", {}, el("span", { className: "code-pill", textContent: code("SUB", subject.subject_key) })),
          el("td", { className: "subject-name", textContent: subject.subject_name }),
          actions(() => openSubjectForm(subject), () =>
            remove(`/api/subjects/${subject.subject_key}`, subject.subject_name)))),
        "No subjects yet");
      $("pass-mark-note").hidden = true;
      return;
    }

    const query = new URLSearchParams(isGradebook
      ? { search: state.search, remarks: state.remarks } : {});
    const [rows, records, subjects] = await Promise.all([
      api(`/api/students?${query}`),
      isGradebook ? api("/api/students") : Promise.resolve(null),
      isGradebook ? api("/api/subjects") : Promise.resolve(null),
    ]);
    if (id !== state.loadId) return;
    if (isGradebook) updateMetrics(records, subjects);

    const total = isGradebook ? records.length : rows.length;
    $("summary").textContent = isGradebook
      ? `Showing ${rows.length} of ${total} ${total === 1 ? "grade record" : "grade records"}`
      : `${rows.length} ${rows.length === 1 ? "grade record" : "grade records"} in your class`;
    renderTable(
      [{ label: "STUDENT" }, { label: "SUBJECT" }, { label: "GRADE", className: "numeric-heading" },
        { label: "REMARKS" }, { label: "", className: "actions-heading" }],
      rows.map((student) => el("tr", { className: "data-row" },
        studentCell(student),
        el("td", { className: "subject-name", textContent: student.subject_name }),
        el("td", { className: "numeric-cell" },
          el("strong", { textContent: student.grade }),
          el("span", { className: "grade-suffix", textContent: "%" })),
        el("td", {}, badge(student.remarks)),
        actions(() => openStudentForm(student), () =>
          remove(`/api/students/${student.student_key}`, student.student_name)))),
      isGradebook && (state.search || state.remarks !== "ALL") ? "No matching records" : "No grade records yet");
  } catch (error) {
    if (id === state.loadId) $("error").textContent = error.message;
  }
}

function field(label, input, hint) {
  return el("label", { className: "form-field" },
    el("span", { className: "field-label", textContent: label }),
    input,
    ...(hint ? [el("small", { className: "field-hint", textContent: hint })] : []));
}

function openForm(title, fields, onSave) {
  $("form-title").textContent = title;
  $("fields").replaceChildren(...fields);
  $("form-error").textContent = "";
  saveForm = onSave;
  $("dialog").showModal();
}

async function openStudentForm(student) {
  try {
    const subjects = await api("/api/subjects");
    const name = el("input", { name: "student_name", required: true, maxLength: 100,
      autocomplete: "name", value: student ? student.student_name : "" });
    const subject = el("select", { name: "subject_key", required: true },
      el("option", { value: "", textContent: "Choose a subject" }),
      ...subjects.map((item) => el("option", { value: item.subject_key, textContent: item.subject_name })));
    subject.value = student ? String(student.subject_key) : "";
    const grade = el("input", { name: "grade", type: "number", min: 0, max: 100, step: 1,
      required: true, inputMode: "numeric", placeholder: "e.g. 85", value: student ? student.grade : "" });
    const remarks = el("input", { readOnly: true, tabIndex: -1, placeholder: "Calculated automatically" });
    const preview = () => {
      remarks.value = grade.value === "" ? "" : Number(grade.value) >= 75 ? "PASS" : "FAIL";
      remarks.classList.toggle("remarks-pass", remarks.value === "PASS");
      remarks.classList.toggle("remarks-fail", remarks.value === "FAIL");
    };
    grade.addEventListener("input", preview);
    preview();
    openForm(student ? "Edit grade record" : "Add grade record", [
      field("Student name", name),
      field("Subject", subject),
      field("Grade", grade, "Enter a whole number from 0 to 100."),
      field("Remarks", remarks, "Pass is calculated automatically for grades of 75 or higher."),
    ], () => api(student ? `/api/students/${student.student_key}` : "/api/students",
      student ? "PUT" : "POST", {
        student_name: name.value,
        subject_key: Number(subject.value),
        grade: Number(grade.value),
      }));
  } catch (error) {
    $("error").textContent = error.message;
  }
}

function openSubjectForm(subject) {
  const name = el("input", { name: "subject_name", required: true, maxLength: 100,
    placeholder: "e.g. Biology", value: subject ? subject.subject_name : "" });
  openForm(subject ? "Edit subject" : "Add subject", [field("Subject name", name)],
    () => api(subject ? `/api/subjects/${subject.subject_key}` : "/api/subjects",
      subject ? "PUT" : "POST", { subject_name: name.value }));
}

function showToast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => $("toast").classList.remove("visible"), 2800);
}

async function remove(url, name) {
  if (!confirm(`Delete "${name}"?`)) return;
  try {
    await api(url, "DELETE");
    showToast("Record deleted.");
    await render();
  } catch (error) {
    $("error").textContent = error.message;
  }
}

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!saveForm) return;
  const submit = $("form").querySelector('[type="submit"]');
  submit.disabled = true;
  submit.textContent = "Saving…";
  try {
    await saveForm();
    $("dialog").close();
    showToast("Changes saved.");
    await render();
  } catch (error) {
    $("form-error").textContent = error.message;
  } finally {
    submit.disabled = false;
    submit.textContent = "Save changes";
  }
});

$("cancel").addEventListener("click", () => $("dialog").close());
$("close-dialog").addEventListener("click", () => $("dialog").close());
$("add").addEventListener("click", () => {
  if (state.page === "subjects") openSubjectForm();
  else openStudentForm();
});
$("search").addEventListener("input", (event) => {
  state.search = event.target.value;
  render();
});
$("filter").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-value]");
  if (!button) return;
  state.remarks = button.dataset.value;
  $("filter").querySelectorAll("button").forEach((item) => {
    const selected = item === button;
    item.classList.toggle("on", selected);
    item.setAttribute("aria-pressed", String(selected));
  });
  render();
});
window.addEventListener("keydown", (event) => {
  if (event.key === "/" && !event.ctrlKey && !event.metaKey
    && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)
    && state.page === "gradebook") {
    event.preventDefault();
    $("search").focus();
  }
});
window.addEventListener("hashchange", () => {
  const page = location.hash.slice(1);
  state.page = Object.hasOwn(TITLES, page) ? page : "gradebook";
  render();
});

document.querySelectorAll("#filter button").forEach((button) =>
  button.setAttribute("aria-pressed", String(button.dataset.value === state.remarks)));
window.dispatchEvent(new Event("hashchange"));
