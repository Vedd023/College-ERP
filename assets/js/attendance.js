/**
 * College ERP — Attendance Module (Firestore)
 * Faculty: mark attendance for assigned subjects (batched, fixed document IDs).
 * Admin: attendance reports per subject.
 * Student: own attendance only.
 */
const AttendanceModule = (() => {
  let currentUser = null;
  const esc = (v) => Utils.escapeHtml(v);
  const attDocId = (studentId, subjectCode, date) => Store.docId(studentId, subjectCode, date);

  async function init(user) {
    currentUser = user;
    const container = document.getElementById('attendanceContent');
    if (!container) return;
    container.innerHTML = `<div class="card">${Utils.stateHTML({ type: 'loading', title: 'Loading attendance…' })}</div>`;
    try {
      if (user.role === 'faculty') await renderFacultyView(container, user);
      else if (user.role === 'admin') await renderAdminView(container);
      else if (user.role === 'student') await renderStudentView(container, user);
      else container.innerHTML = `<div class="card">${Utils.emptyState('Attendance unavailable', 'Your role cannot view attendance.')}</div>`;
    } catch (err) {
      container.innerHTML = `<div class="card">${Utils.errorState(Auth.friendlyError(err, 'Could not load attendance.'), 'Retry', 'onclick="AttendanceModule.reload()"')}</div>`;
    }
  }

  function reload() {
    if (currentUser) init(currentUser);
  }

  // ---- FACULTY: Mark Attendance ----
  async function renderFacultyView(container, user) {
    const faculty = await Store.getItemById('faculty', user.linkedId);
    const subjects = faculty && Array.isArray(faculty.subjects) ? faculty.subjects : [];
    const courses = await Store.getItems('courses');
    const mySubjects = courses.filter(c => subjects.includes(c.code));

    if (!mySubjects.length) {
      container.innerHTML = `<div class="card">${Utils.emptyState('No subjects assigned', 'Ask the administrator to assign subjects to your faculty profile before marking attendance.')}</div>`;
      return;
    }

    container.innerHTML = `
      <div class="card mb-2">
        <div class="card-header"><h3>Mark Attendance</h3></div>
        <div class="form-row mb-2">
          <div class="form-group">
            <label for="attSubject">Subject</label>
            <select id="attSubject" class="form-control">
              <option value="">Select Subject</option>
              ${mySubjects.map(s => `<option value="${esc(s.code)}">${esc(s.code)} — ${esc(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="attDate">Date</label>
            <input type="date" id="attDate" class="form-control" value="${Utils.today()}" max="${Utils.today()}">
          </div>
        </div>
        <div id="attendanceGrid" class="attendance-grid"></div>
        <div class="mt-2" id="attActions" style="display:none;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary" onclick="AttendanceModule.submitAttendance()" id="submitAttBtn">Submit Attendance</button>
          <button class="btn btn-secondary" onclick="AttendanceModule.markAllPresent()">Mark All Present</button>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>Attendance Report</h3></div>
        <div id="reportContent">${Utils.stateHTML({ type: 'empty', title: 'Select a subject and date', message: 'Choose a subject and date to load the student list.' })}</div>
      </div>
    `;

    document.getElementById('attSubject').addEventListener('change', loadStudentsForAttendance);
    document.getElementById('attDate').addEventListener('change', loadStudentsForAttendance);
  }

  async function loadStudentsForAttendance() {
    const subjectCode = document.getElementById('attSubject').value;
    const date = document.getElementById('attDate').value;
    const grid = document.getElementById('attendanceGrid');
    const actions = document.getElementById('attActions');
    const reportDiv = document.getElementById('reportContent');
    if (!subjectCode || !date) {
      grid.innerHTML = '';
      actions.style.display = 'none';
      if (reportDiv) reportDiv.innerHTML = Utils.stateHTML({ type: 'empty', title: 'Select a subject and date', message: 'Choose a subject and date to load the student list.' });
      return;
    }
    if (date > Utils.today()) {
      Utils.showToast('Attendance cannot be marked for a future date', 'error');
      document.getElementById('attDate').value = Utils.today();
      return;
    }
    grid.innerHTML = Utils.stateHTML({ type: 'loading', title: 'Loading students…' });
    actions.style.display = 'none';
    if (reportDiv) reportDiv.innerHTML = Utils.stateHTML({ type: 'loading', title: 'Loading report…' });

    try {
      const [students, allRecords] = await Promise.all([
        Store.getItems('students'),
        Store.queryWhere('attendance', 'subjectCode', '==', subjectCode)
      ]);
      const existingRecords = allRecords.filter(a => a.date === date);
      const sorted = students.slice().sort((a, b) => String(a.studentId || '').localeCompare(String(b.studentId || '')));

      if (!sorted.length) {
        grid.innerHTML = Utils.emptyState('No students found', 'Add students before marking attendance.');
        if (reportDiv) reportDiv.innerHTML = '';
        return;
      }

      grid.innerHTML = sorted.map(s => {
        const record = existingRecords.find(r => r.studentId === s.id);
        const status = record ? record.status : '';
        const label = status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Not Marked';
        return `
          <div class="attendance-student-card ${esc(status)}" data-student-id="${esc(s.id)}" role="button" tabindex="0" aria-label="${esc(s.name || 'Student')} attendance: ${esc(label)}">
            <div class="student-name">${esc(s.name || '—')}</div>
            <div class="student-id">${esc(s.studentId || '—')}</div>
            <div class="status-label">${esc(label)}</div>
          </div>
        `;
      }).join('');

      grid.querySelectorAll('.attendance-student-card').forEach(card => {
        card.addEventListener('click', () => toggleAttendance(card));
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleAttendance(card); }
        });
      });

      actions.style.display = 'flex';
      renderReport(subjectCode, sorted, allRecords);
    } catch (err) {
      grid.innerHTML = Utils.errorState(Auth.friendlyError(err, 'Could not load the attendance list.'), 'Retry', 'onclick="AttendanceModule.loadStudentsForAttendance()"');
      if (reportDiv) reportDiv.innerHTML = '';
    }
  }

  function toggleAttendance(card) {
    const label = card.querySelector('.status-label');
    if (card.classList.contains('present')) {
      card.classList.remove('present');
      card.classList.add('absent');
      label.textContent = 'Absent';
    } else if (card.classList.contains('absent')) {
      card.classList.remove('absent');
      label.textContent = 'Not Marked';
    } else {
      card.classList.add('present');
      label.textContent = 'Present';
    }
  }

  function markAllPresent() {
    document.querySelectorAll('.attendance-student-card').forEach(card => {
      card.classList.remove('absent');
      card.classList.add('present');
      card.querySelector('.status-label').textContent = 'Present';
    });
  }

  async function submitAttendance() {
    const subjectCode = document.getElementById('attSubject').value;
    const date = document.getElementById('attDate').value;
    if (!subjectCode || !date) return;
    if (date > Utils.today()) {
      Utils.showToast('Attendance cannot be marked for a future date', 'error');
      return;
    }

    const cards = Array.from(document.querySelectorAll('.attendance-student-card'));
    const marked = new Map();
    cards.forEach(card => {
      if (card.classList.contains('present')) marked.set(card.dataset.studentId, 'present');
      else if (card.classList.contains('absent')) marked.set(card.dataset.studentId, 'absent');
    });
    if (!marked.size) {
      Utils.showToast('Mark at least one student before submitting', 'warning');
      return;
    }

    const btn = document.getElementById('submitAttBtn');
    btn.disabled = true;
    btn.textContent = 'Saving…';

    try {
      const allRecords = await Store.queryWhere('attendance', 'subjectCode', '==', subjectCode);
      const existing = allRecords.filter(a => a.date === date);
      const ops = [];

      // Remove stale records: unmarked students or legacy auto-ID duplicates.
      existing.forEach(r => {
        const fixedId = attDocId(r.studentId, subjectCode, date);
        const keep = r.id === fixedId && marked.has(r.studentId);
        if (!keep) ops.push({ type: 'delete', collection: 'attendance', id: r.id });
      });

      const now = Store.timestamp();
      marked.forEach((status, studentId) => {
        const fixedId = attDocId(studentId, subjectCode, date);
        const prev = existing.find(r => r.id === fixedId);
        ops.push({
          type: 'set', collection: 'attendance', id: fixedId,
          data: {
            studentId, subjectCode, date, status,
            markedBy: currentUser.linkedId || currentUser.id || '',
            markedByName: currentUser.name || '',
            createdAt: prev && prev.createdAt ? prev.createdAt : now,
            updatedAt: now
          }
        });
      });

      await Store.batchWrite(ops);
      Utils.showToast(`Attendance saved for ${marked.size} student${marked.size === 1 ? '' : 's'}`, 'success');
      await loadStudentsForAttendance();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Error saving attendance'), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Attendance';
    }
  }

  function renderReport(subjectCode, students, records) {
    const reportDiv = document.getElementById('reportContent');
    if (!reportDiv) return;

    const studentStats = students.map(s => {
      const studentRecords = records.filter(r => r.studentId === s.id);
      const present = studentRecords.filter(r => r.status === 'present').length;
      const total = studentRecords.length;
      const pct = total ? Math.round((present / total) * 100) : 0;
      return { name: s.name || '—', id: s.studentId || '—', present, total, pct };
    }).filter(s => s.total > 0);

    reportDiv.innerHTML = studentStats.length ? `
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Student</th><th>ID</th><th>Present</th><th>Total</th><th>%</th></tr></thead>
          <tbody>${studentStats.map(s => `
            <tr>
              <td>${esc(s.name)}</td><td>${esc(s.id)}</td><td>${s.present}</td><td>${s.total}</td>
              <td><span class="badge badge-${s.pct >= 75 ? 'success' : s.pct >= 50 ? 'warning' : 'danger'}">${s.pct}%</span></td>
            </tr>
          `).join('')}</tbody>
        </table>
      </div>
    ` : Utils.emptyState('No attendance records yet', 'Saved attendance for this subject will appear here.');
  }

  // ---- ADMIN: Reports ----
  async function renderAdminView(container) {
    const courses = await Store.getItems('courses');
    container.innerHTML = `
      <div class="card mb-2">
        <div class="card-header"><h3>Attendance Reports</h3></div>
        <div class="form-row mb-2">
          <div class="form-group">
            <label for="reportSubject">Subject</label>
            <select id="reportSubject" class="form-control">
              <option value="">Select Subject</option>
              ${courses.map(c => `<option value="${esc(c.code)}">${esc(c.code)} — ${esc(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div id="adminReportContent">${Utils.stateHTML({ type: 'empty', title: 'Select a subject', message: 'Choose a subject to view student attendance percentages.' })}</div>
      </div>
    `;
    document.getElementById('reportSubject').addEventListener('change', loadAdminReport);
  }

  async function loadAdminReport() {
    const select = document.getElementById('reportSubject');
    const content = document.getElementById('adminReportContent');
    const code = select ? select.value : '';
    if (!code) {
      content.innerHTML = Utils.stateHTML({ type: 'empty', title: 'Select a subject', message: 'Choose a subject to view student attendance percentages.' });
      return;
    }
    content.innerHTML = Utils.stateHTML({ type: 'loading', title: 'Loading report…' });
    try {
      const [students, records] = await Promise.all([
        Store.getItems('students'),
        Store.queryWhere('attendance', 'subjectCode', '==', code)
      ]);
      const stats = students.map(s => {
        const sr = records.filter(r => r.studentId === s.id);
        const p = sr.filter(r => r.status === 'present').length;
        return { name: s.name || '—', id: s.studentId || '—', present: p, total: sr.length, pct: sr.length ? Math.round((p / sr.length) * 100) : 0 };
      }).filter(s => s.total > 0);

      content.innerHTML = stats.length ? `
        <div class="table-wrapper"><table>
          <thead><tr><th>Student</th><th>ID</th><th>Present</th><th>Total</th><th>%</th></tr></thead>
          <tbody>${stats.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.id)}</td><td>${s.present}</td><td>${s.total}</td>
            <td><span class="badge badge-${s.pct >= 75 ? 'success' : s.pct >= 50 ? 'warning' : 'danger'}">${s.pct}%</span></td></tr>`).join('')}</tbody>
        </table></div>
      ` : Utils.emptyState('No records found', 'No attendance has been marked for this subject yet.');
    } catch (err) {
      content.innerHTML = Utils.errorState(Auth.friendlyError(err, 'Could not load the report.'), 'Retry', 'onclick="AttendanceModule.loadAdminReport()"');
    }
  }

  // ---- STUDENT: Own Attendance ----
  async function renderStudentView(container, user) {
    const [attendance, courses] = await Promise.all([
      Store.queryWhere('attendance', 'studentId', '==', user.linkedId),
      Store.getItems('courses')
    ]);

    const bySubject = {};
    attendance.forEach(a => {
      if (!bySubject[a.subjectCode]) bySubject[a.subjectCode] = { present: 0, absent: 0, total: 0 };
      bySubject[a.subjectCode].total++;
      if (a.status === 'present') bySubject[a.subjectCode].present++;
      else bySubject[a.subjectCode].absent++;
    });

    const totalPresent = attendance.filter(a => a.status === 'present').length;
    const overallPct = attendance.length ? Math.round((totalPresent / attendance.length) * 100) : 0;

    container.innerHTML = `
      <div class="stats-grid mb-2">
        <div class="stat-card">
          <div class="stat-icon blue">${Icons.get('attendance', 20)}</div>
          <div class="stat-info"><h4>${overallPct}%</h4><p>Overall Attendance</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${Icons.get('check', 18)}</div>
          <div class="stat-info"><h4>${totalPresent}</h4><p>Classes Attended</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon red">${Icons.get('close', 18)}</div>
          <div class="stat-info"><h4>${attendance.length - totalPresent}</h4><p>Classes Missed</p></div>
        </div>
      </div>
      <div class="mb-2" id="studentHeatmap"></div>
      <div class="card mb-2">
        <div class="card-header"><h3>Subject-wise Attendance</h3></div>
        <div class="table-wrapper">
          <table>
            <thead><tr><th>Subject</th><th>Present</th><th>Absent</th><th>Total</th><th>Percentage</th></tr></thead>
            <tbody>${Object.entries(bySubject).map(([code, data]) => {
              const pct = data.total ? Math.round((data.present / data.total) * 100) : 0;
              const courseName = courses.find(c => c.code === code);
              return `<tr><td>${esc(code)}${courseName ? ' — ' + esc(courseName.name) : ''}</td><td>${data.present}</td><td>${data.absent}</td><td>${data.total}</td>
                <td><span class="badge badge-${pct >= 75 ? 'success' : pct >= 50 ? 'warning' : 'danger'}">${pct}%</span></td></tr>`;
            }).join('') || `<tr><td colspan="5">${Utils.emptyState('No attendance records yet', 'Attendance marked by your faculty will appear here.')}</td></tr>`}</tbody>
          </table>
        </div>
      </div>
      <div class="card chart-card">
        <div class="card-header"><h3>Attendance Overview</h3></div>
        <canvas id="studentAttChart"></canvas>
      </div>
    `;

    if (typeof Heatmap !== 'undefined') {
      Heatmap.render('studentHeatmap', attendance, {
        title: 'My Attendance Activity',
        weeks: 26
      });
    }

    const labels = Object.keys(bySubject);
    const pcts = labels.map(l => bySubject[l].total ? Math.round((bySubject[l].present / bySubject[l].total) * 100) : 0);
    const canvas = document.getElementById('studentAttChart');
    if (labels.length && canvas && typeof Chart !== 'undefined') {
      new Chart(canvas, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Attendance %', data: pcts, backgroundColor: '#6366f1', borderRadius: 6 }] },
        options: { responsive: true, scales: { y: { beginAtZero: true, max: 100 } }, plugins: { legend: { display: false } } }
      });
    } else if (canvas) {
      const wrap = canvas.parentElement;
      if (wrap) wrap.innerHTML = `<div class="card-header"><h3>Attendance Overview</h3></div>${Utils.emptyState('No chart data yet', 'Subject-wise attendance percentages will appear here once attendance is recorded.')}`;
    }
  }

  return { init, reload, toggleAttendance, markAllPresent, submitAttendance, loadStudentsForAttendance, loadAdminReport };
})();
