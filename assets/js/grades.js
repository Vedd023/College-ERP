/**
 * College ERP — Grades Module (Firestore)
 * Faculty: enter grades for assigned subjects only (batched, fixed document IDs).
 * Admin: enter/override grades for any subject and export CSV.
 * Student: read-only own transcript.
 */
const GradesModule = (() => {
  let currentUser = null;
  let currentSubject = '';
  let currentExam = '';
  let allCourses = [];
  let allStudents = [];

  const esc = (v) => Utils.escapeHtml(v);
  const gradeDocId = (studentId, subjectCode, examType) => Store.docId(studentId, subjectCode, examType);

  function computeGrade(marks) {
    if (marks >= 90) return 'A+';
    if (marks >= 80) return 'A';
    if (marks >= 70) return 'B';
    if (marks >= 60) return 'C';
    if (marks >= 50) return 'D';
    return 'F';
  }

  async function init(user) {
    currentUser = user;
    const container = document.getElementById('gradesContent');
    if (!container) return;
    container.innerHTML = `<div class="card">${Utils.stateHTML({ type: 'loading', title: 'Loading grades…' })}</div>`;
    try {
      if (user.role === 'student') await renderStudentGrades(container, user);
      else await renderFacultyAdminView(container, user);
    } catch (err) {
      container.innerHTML = `<div class="card">${Utils.errorState(
        Auth.friendlyError(err, 'Could not load grades.'),
        'Retry',
        'onclick="GradesModule.reload()"'
      )}</div>`;
    }
  }

  function reload() {
    if (currentUser) init(currentUser);
  }

  // ---- FACULTY & ADMIN ----
  async function renderFacultyAdminView(container, user) {
    const isFaculty = user.role === 'faculty';
    const [courses, students, fac] = await Promise.all([
      Store.getItems('courses'),
      Store.getItems('students'),
      isFaculty ? Store.getItemById('faculty', user.linkedId) : Promise.resolve(null)
    ]);

    allCourses = courses;
    allStudents = students.slice().sort((a, b) => String(a.studentId || '').localeCompare(String(b.studentId || '')));

    let validCourses = courses;
    if (isFaculty) {
      const mySubjects = fac && Array.isArray(fac.subjects) ? fac.subjects : [];
      validCourses = courses.filter(c => mySubjects.includes(c.code));
      if (!validCourses.length) {
        container.innerHTML = `<div class="card">${Utils.emptyState(
          'No subjects assigned',
          'Ask the administrator to assign subjects to your faculty profile before entering grades.'
        )}</div>`;
        return;
      }
    }

    const subjectsHtml = validCourses
      .map(c => `<option value="${esc(c.code)}">${esc(c.code)} — ${esc(c.name)}</option>`)
      .join('');

    container.innerHTML = `
      <div class="card mb-2">
        <div class="card-header"><h3>Grade Entry</h3></div>
        <div class="form-row mb-2">
          <div class="form-group">
            <label for="gradeSubject">Subject</label>
            <select id="gradeSubject" class="form-control">
              <option value="">Select Subject</option>
              ${subjectsHtml}
            </select>
          </div>
          <div class="form-group">
            <label for="gradeExam">Exam Type</label>
            <select id="gradeExam" class="form-control">
              <option value="">Select</option>
              <option value="Mid-Term">Mid-Term</option>
              <option value="End-Term">End-Term</option>
              <option value="Quiz">Quiz</option>
              <option value="Assignment">Assignment</option>
            </select>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="toolbar">
          <div class="toolbar-left"><h3 style="margin:0">Student List</h3></div>
          <div class="toolbar-right">
            <button type="button" class="btn btn-secondary btn-sm" onclick="GradesModule.exportCSV()">Export CSV</button>
            <button type="button" class="btn btn-primary btn-sm" id="saveGradesBtn" style="display:none" onclick="GradesModule.saveGrades()">Save Grades</button>
          </div>
        </div>
        <div class="table-wrapper">
          <table id="gradesTable">
            <thead><tr><th>ID</th><th>Name</th><th>Marks (0–100)</th><th>Grade</th></tr></thead>
            <tbody id="gradesTableBody">${`<tr><td colspan="4">${Utils.stateHTML({ type: 'empty', title: 'Select subject and exam type', message: 'Choose a subject and exam type to load the student list.' })}</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('gradeSubject').addEventListener('change', loadStudents);
    document.getElementById('gradeExam').addEventListener('change', loadStudents);
  }

  function messageRow(text, type = 'empty', message = '') {
    return `<tr><td colspan="4">${Utils.stateHTML({ type, title: text, message })}</td></tr>`;
  }

  async function loadStudents() {
    const subjectEl = document.getElementById('gradeSubject');
    const examEl = document.getElementById('gradeExam');
    const tbody = document.getElementById('gradesTableBody');
    const saveBtn = document.getElementById('saveGradesBtn');
    if (!subjectEl || !examEl || !tbody) return;

    currentSubject = subjectEl.value;
    currentExam = examEl.value;

    if (!currentSubject || !currentExam) {
      tbody.innerHTML = messageRow('Select subject and exam type', 'empty', 'Choose a subject and exam type to load the student list.');
      if (saveBtn) saveBtn.style.display = 'none';
      return;
    }

    tbody.innerHTML = messageRow('Loading students…', 'loading');
    if (saveBtn) saveBtn.style.display = 'none';

    try {
      const [students, allGrades] = await Promise.all([
        Store.getItems('students'),
        Store.queryWhere('grades', 'subjectCode', '==', currentSubject)
      ]);
      allStudents = students.slice().sort((a, b) => String(a.studentId || '').localeCompare(String(b.studentId || '')));
      const existingGrades = allGrades.filter(g => g.examType === currentExam);

      if (!allStudents.length) {
        tbody.innerHTML = messageRow('No students found', 'empty', 'Add students before entering grades.');
        if (saveBtn) saveBtn.style.display = 'none';
        return;
      }

      tbody.innerHTML = allStudents.map(s => {
        const g = existingGrades.find(r => r.studentId === s.id);
        const marks = g && g.marks !== undefined && g.marks !== null ? g.marks : '';
        const letter = g && g.grade ? g.grade : (marks !== '' ? computeGrade(Number(marks)) : '—');
        return `
          <tr data-student-id="${esc(s.id)}">
            <td>${esc(s.studentId || '—')}</td>
            <td>${esc(s.name || '—')}</td>
            <td style="width:160px">
              <input type="number" class="form-control" min="0" max="100" step="1" value="${esc(marks)}" placeholder="Marks" aria-label="Marks for ${esc(s.name || 'student')}" oninput="GradesModule.calcGrade(this)">
            </td>
            <td><span class="badge badge-info letter-grade">${esc(letter)}</span></td>
          </tr>
        `;
      }).join('');

      if (saveBtn) saveBtn.style.display = 'block';
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="4">${Utils.errorState(
        Auth.friendlyError(err, 'Could not load students for this subject.'),
        'Retry',
        'onclick="GradesModule.loadStudents()"'
      )}</td></tr>`;
      if (saveBtn) saveBtn.style.display = 'none';
    }
  }

  function calcGrade(input) {
    const tr = input.closest('tr');
    const badge = tr ? tr.querySelector('.letter-grade') : null;
    if (!badge) return;
    const raw = String(input.value || '').trim();
    if (raw === '') { badge.textContent = '—'; return; }
    const marks = Number(raw);
    if (!Number.isFinite(marks) || marks < 0 || marks > 100) {
      badge.textContent = 'Invalid';
      return;
    }
    badge.textContent = computeGrade(marks);
  }

  async function saveGrades() {
    if (!currentSubject || !currentExam) {
      Utils.showToast('Select a subject and exam type first', 'warning');
      return;
    }
    const btn = document.getElementById('saveGradesBtn');
    const rows = Array.from(document.querySelectorAll('#gradesTableBody tr[data-student-id]'));
    if (!rows.length) {
      Utils.showToast('No students to grade', 'warning');
      return;
    }

    // Validate entries before writing anything.
    const planned = new Map();
    for (const row of rows) {
      const input = row.querySelector('input');
      const raw = input ? String(input.value || '').trim() : '';
      if (raw === '') continue;
      const marks = Number(raw);
      const name = row.children[1] ? row.children[1].textContent : 'student';
      if (!Number.isFinite(marks) || marks < 0 || marks > 100 || !Number.isInteger(marks)) {
        Utils.showToast(`Enter whole-number marks between 0 and 100 for ${name}`, 'error');
        if (input) input.focus();
        return;
      }
      planned.set(row.dataset.studentId, marks);
    }

    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      const allGrades = await Store.queryWhere('grades', 'subjectCode', '==', currentSubject);
      const existing = allGrades.filter(g => g.examType === currentExam);
      const now = Store.timestamp();
      const ops = [];

      // Delete stale or legacy duplicate records for this subject + exam.
      existing.forEach(r => {
        const fixedId = gradeDocId(r.studentId, currentSubject, currentExam);
        if (r.id !== fixedId || !planned.has(r.studentId)) {
          ops.push({ type: 'delete', collection: 'grades', id: r.id });
        }
      });

      planned.forEach((marks, studentId) => {
        const fixedId = gradeDocId(studentId, currentSubject, currentExam);
        const prev = existing.find(r => r.id === fixedId);
        const data = {
          studentId,
          subjectCode: currentSubject,
          examType: currentExam,
          marks,
          grade: computeGrade(marks),
          markedBy: currentUser.linkedId || currentUser.id || '',
          markedByName: currentUser.name || '',
          updatedAt: now
        };
        if (prev && prev.createdAt) data.createdAt = prev.createdAt;
        else data.createdAt = now;
        ops.push({ type: 'set', collection: 'grades', id: fixedId, data });
      });

      if (!ops.length) {
        Utils.showToast('No grades to save', 'info');
        return;
      }
      await Store.batchWrite(ops);
      Utils.showToast(`Saved grades for ${planned.size} student${planned.size === 1 ? '' : 's'}`, 'success');
      await loadStudents();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Error saving grades'), 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Save Grades'; }
    }
  }

  // ---- STUDENT ----
  async function renderStudentGrades(container, user) {
    const [grades, courses] = await Promise.all([
      Store.queryWhere('grades', 'studentId', '==', user.linkedId),
      Store.getItems('courses')
    ]);

    const courseName = {};
    courses.forEach(c => { courseName[c.code] = c.name; });

    const sorted = grades.slice().sort((a, b) => {
      const s = String(a.subjectCode || '').localeCompare(String(b.subjectCode || ''));
      return s !== 0 ? s : String(a.examType || '').localeCompare(String(b.examType || ''));
    });

    const numeric = grades.map(g => Number(g.marks)).filter(n => Number.isFinite(n));
    const avg = numeric.length ? Math.round(numeric.reduce((a, b) => a + b, 0) / numeric.length) : null;

    container.innerHTML = `
      <div class="stats-grid mb-2">
        <div class="stat-card">
          <div class="stat-icon blue">${Icons.get('grades', 20)}</div>
          <div class="stat-info"><h4>${numeric.length}</h4><p>Graded Assessments</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${Icons.get('chart', 20)}</div>
          <div class="stat-info"><h4>${avg === null ? '—' : avg + '%'}</h4><p>Average Marks</p></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>My Transcript</h3></div>
        <div class="table-wrapper">
          <table>
            <thead><tr><th>Subject</th><th>Exam</th><th>Marks</th><th>Grade</th></tr></thead>
            <tbody>${sorted.map(g => {
              const name = courseName[g.subjectCode];
              const marks = Number(g.marks);
              const grade = g.grade || (Number.isFinite(marks) ? computeGrade(marks) : '—');
              return `
                <tr>
                  <td>${esc(g.subjectCode || '—')}${name ? ' — ' + esc(name) : ''}</td>
                  <td>${esc(g.examType || '—')}</td>
                  <td>${g.marks !== undefined && g.marks !== null ? esc(g.marks) : '—'}</td>
                  <td><span class="badge badge-info">${esc(grade)}</span></td>
                </tr>
              `;
            }).join('') || `<tr><td colspan="4">${Utils.emptyState('No grades published yet', 'Grades entered by your faculty will appear here.')}</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  async function exportCSV() {
    if (!currentSubject || !currentExam) {
      Utils.showToast('Select a subject and exam type first', 'error');
      return;
    }
    try {
      const [grades, students] = await Promise.all([
        Store.queryWhere('grades', 'subjectCode', '==', currentSubject),
        Store.getItems('students')
      ]);
      const studentMap = new Map(students.map(s => [s.id, s]));
      const rows = grades
        .filter(g => g.examType === currentExam)
        .map(g => {
          const s = studentMap.get(g.studentId);
          return {
            'Student ID': s ? (s.studentId || '') : g.studentId,
            'Student Name': s ? (s.name || '') : '',
            'Subject': currentSubject,
            'Exam': currentExam,
            'Marks': g.marks ?? '',
            'Grade': g.grade || (Number.isFinite(Number(g.marks)) ? computeGrade(Number(g.marks)) : '')
          };
        })
        .sort((a, b) => String(a['Student ID']).localeCompare(String(b['Student ID'])));
      Utils.exportToCSV(rows, `grades_${currentSubject}_${currentExam}.csv`);
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not export grades'), 'error');
    }
  }

  return { init, reload, loadStudents, calcGrade, saveGrades, exportCSV };
})();
