/**
 * College ERP — Students Module (Firestore)
 * Admin: full CRUD (Auth-first account creation, role/linkedId bound to UID).
 * Faculty: read-only roster.
 * Student: sees only their own record.
 */
const StudentsModule = (() => {
  let currentUser = null;
  let allStudents = [];
  const esc = (v) => Utils.escapeHtml(v);

  async function init(user) {
    currentUser = user;
    if (user.role === 'student') {
      const actions = document.getElementById('studentActions');
      if (actions) actions.classList.add('hidden');
      await renderStudentSelf();
      return;
    }
    const actions = document.getElementById('studentActions');
    if (user.role !== 'admin' && actions) {
      const addBtn = actions.querySelector('.btn-primary');
      if (addBtn) addBtn.style.display = 'none';
    }
    setupSearch();
    setupForm();
    await refresh();
  }

  function setTableMessage(html) {
    document.getElementById('studentsTableBody').innerHTML = html;
  }

  function loadingRow() {
    return `<tr><td colspan="7">${Utils.stateHTML({ type: 'loading', title: 'Loading students…' })}</td></tr>`;
  }

  function errorRow(message) {
    return `<tr><td colspan="7">${Utils.errorState(message, 'Retry', 'onclick="StudentsModule.reload()"')}</td></tr>`;
  }

  async function renderStudentSelf() {
    const tbody = document.getElementById('studentsTableBody');
    if (tbody) tbody.innerHTML = loadingRow();
    try {
      const s = await Store.getItemById('students', currentUser.linkedId);
      if (!s) {
        setTableMessage(`<tr><td colspan="7">${Utils.emptyState('No student record found', 'Contact the administration to link your profile.')}</td></tr>`);
        return;
      }
      renderRows([s]);
    } catch (err) {
      setTableMessage(errorRow(Auth.friendlyError(err, 'Could not load your student record.')));
    }
  }

  async function refresh() {
    setTableMessage(loadingRow());
    try {
      allStudents = await Store.getItems('students');
      populateFilters();
      applyFilter();
    } catch (err) {
      setTableMessage(errorRow(Auth.friendlyError(err, 'Could not load students.')));
    }
  }

  function reload() { refresh(); }

  function renderRows(students) {
    const isAdmin = currentUser.role === 'admin';
    const tbody = document.getElementById('studentsTableBody');
    tbody.innerHTML = students.map(s => `
      <tr>
        <td>${esc(s.studentId || '—')}</td>
        <td><button type="button" class="link-btn" data-id="${esc(s.id)}" onclick="StudentsModule.viewProfile(this.dataset.id)">${esc(s.name || '—')}</button></td>
        <td>${esc(s.course || '—')}</td>
        <td>${esc(s.semester ?? '—')}</td>
        <td>${esc(s.email || '—')}</td>
        <td>${s.phone ? esc(Utils.formatPhone(s.phone)) : '—'}</td>
        <td>
          <button type="button" class="btn-icon btn-sm" data-id="${esc(s.id)}" onclick="StudentsModule.viewProfile(this.dataset.id)" title="View" aria-label="View ${esc(s.name || 'student')}">${Icons.get('eye', 15)}</button>
          ${isAdmin ? `
            <button type="button" class="btn-icon btn-sm" data-id="${esc(s.id)}" onclick="StudentsModule.openEditModal(this.dataset.id)" title="Edit" aria-label="Edit ${esc(s.name || 'student')}">${Icons.get('edit', 15)}</button>
            <button type="button" class="btn-icon btn-sm" data-id="${esc(s.id)}" onclick="StudentsModule.confirmDelete(this.dataset.id)" title="Delete" aria-label="Delete ${esc(s.name || 'student')}">${Icons.get('trash', 15)}</button>
          ` : ''}
        </td>
      </tr>
    `).join('') || `<tr><td colspan="7">${Utils.emptyState('No students found', 'Try adjusting your search or filters.')}</td></tr>`;
  }

  function populateFilters() {
    const select = document.getElementById('filterCourse');
    if (!select) return;
    const previous = select.value;
    const courses = [...new Set(allStudents.map(s => s.course).filter(Boolean))];
    select.innerHTML = '<option value="">All Courses</option>' +
      courses.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (courses.includes(previous)) select.value = previous;
    select.onchange = applyFilter;
  }

  function applyFilter() {
    const courseEl = document.getElementById('filterCourse');
    const searchEl = document.getElementById('searchStudents');
    const course = courseEl ? courseEl.value : '';
    const search = (searchEl ? searchEl.value : '').trim().toLowerCase();
    let students = allStudents;
    if (course) students = students.filter(s => s.course === course);
    if (search) students = students.filter(s => `${s.name || ''} ${s.studentId || ''} ${s.email || ''}`.toLowerCase().includes(search));
    renderRows(students);
  }

  function setupSearch() {
    const input = document.getElementById('searchStudents');
    if (input) input.addEventListener('input', Utils.debounce(applyFilter, 200));
  }

  function setupForm() {
    if (document.getElementById('adminPasswordRow')) return;
    const formRow = document.createElement('div');
    formRow.className = 'form-row';
    formRow.id = 'adminPasswordRow';
    formRow.innerHTML = `
      <div class="form-group">
        <label for="adminNewPassword">Account Password (for new student)</label>
        <input type="password" name="password" id="adminNewPassword" class="form-control" minlength="6" autocomplete="new-password">
        <div class="form-error"></div>
      </div>
      <div></div>
    `;
    const form = document.getElementById('studentForm');
    form.insertBefore(formRow, form.querySelector('.modal-footer'));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!Utils.validateForm('studentForm')) return;
      const data = Utils.getFormData('studentForm');
      const password = data.password || '';
      delete data.password;
      const editingId = data.id;
      delete data.id;

      const btn = document.querySelector('#studentForm button[type="submit"]');
      try {
        btn.disabled = true;
        data.name = String(data.name || '').trim();
        data.studentId = Auth.normalizeLoginId(data.studentId);
        data.phone = Utils.normalizePhone(data.phone);
        data.semester = String(data.semester || '');
        data.course = String(data.course || '');
        if (!data.phone || !Utils.isValidPhone(data.phone)) {
          Utils.setFieldError(document.getElementById('sf_phone'), 'Enter a valid 10-digit Indian mobile number');
          return;
        }

        if (editingId) {
          const old = await Store.getItemById('students', editingId);
          if (!old) throw new Error('Student record no longer exists.');
          // Email is tied to the Auth account; keep the stored value.
          data.email = old.email || data.email;
          const oldKey = Auth.normalizeLoginId(old.studentId);
          const newKey = Auth.normalizeLoginId(data.studentId);
          if (newKey && oldKey && newKey !== oldKey && await Auth.loginIdExists(newKey)) {
            throw new Error(`The Student ID ${newKey} is already in use.`);
          }
          data.linkedId = old.linkedId || editingId;
          await Store.updateItem('students', editingId, data);
          await Auth.syncLinkedProfile(editingId, { name: data.name, course: data.course, semester: data.semester });
          if (oldKey && newKey && oldKey !== newKey) {
            await Auth.moveLoginId(oldKey, newKey, { name: data.name, email: data.email });
          } else if (newKey) {
            await Auth.moveLoginId(newKey, newKey, { name: data.name, email: data.email });
          }
          Utils.showToast('Student updated successfully', 'success');
        } else {
          if (!password || password.length < 6) {
            Utils.setFieldError(document.getElementById('adminNewPassword'), 'Password must be at least 6 characters');
            return;
          }
          if (await Auth.loginIdExists(data.studentId)) {
            throw new Error(`The Student ID ${data.studentId} is already in use.`);
          }
          await Auth.adminCreateAccount(data.email, password, {
            name: data.name,
            role: 'student',
            loginId: data.studentId,
            record: data,
            profile: { course: data.course, semester: data.semester }
          });
          Utils.showToast('Student created successfully', 'success');
        }
        Utils.closeModal('studentModal');
        Utils.clearForm('studentForm');
        await refresh();
      } catch (err) {
        Utils.showToast(Auth.friendlyError(err, err.message || 'Error saving student'), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function openAddModal() {
    if (currentUser.role !== 'admin') return;
    document.getElementById('studentModalTitle').textContent = 'Add Student';
    Utils.clearForm('studentForm');
    const email = document.getElementById('sf_email');
    email.readOnly = false;
    document.getElementById('adminPasswordRow').style.display = 'grid';
    document.getElementById('adminNewPassword').required = true;
    Utils.openModal('studentModal');
  }

  async function openEditModal(id) {
    if (currentUser.role !== 'admin') return;
    try {
      const student = await Store.getItemById('students', id);
      if (!student) { Utils.showToast('Student not found', 'error'); return; }
      document.getElementById('studentModalTitle').textContent = 'Edit Student';
      Utils.populateForm('studentForm', { ...student, password: '' });
      const email = document.getElementById('sf_email');
      email.readOnly = true;
      email.title = 'Email is tied to the sign-in account';
      document.getElementById('adminPasswordRow').style.display = 'none';
      document.getElementById('adminNewPassword').required = false;
      Utils.openModal('studentModal');
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not load student'), 'error');
    }
  }

  async function confirmDelete(id) {
    if (currentUser.role !== 'admin') return;
    let student;
    try {
      student = await Store.getItemById('students', id);
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not load student'), 'error');
      return;
    }
    if (!student) return;
    const ok = await Utils.confirmDialog({
      title: 'Delete student?',
      message: `${student.name || 'This student'} (${student.studentId || '—'}) will be removed from the roster and their sign-in account will be disabled. This cannot be undone.`,
      confirmText: 'Delete student',
      danger: true
    });
    if (!ok) return;
    try {
      await Auth.disableLinkedAccount(id);
      await Store.deleteItem('students', id);
      if (student.studentId) {
        try { await Store.deleteItem('loginIds', Auth.normalizeLoginId(student.studentId)); } catch (_) {}
      }
      Utils.showToast('Student deleted and account disabled', 'success');
      await refresh();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not delete student'), 'error');
    }
  }

  async function _loadStudentActivity(studentId) {
    const role = currentUser.role;
    const loadCollection = async (collection) => {
      if (role === 'faculty') {
        const subjects = (currentUser.faculty && Array.isArray(currentUser.faculty.subjects))
          ? currentUser.faculty.subjects : (await _facultySubjects());
        if (!subjects.length) return [];
        const batches = await Promise.all(subjects.map(code =>
          Store.queryWhere(collection, 'subjectCode', '==', code).catch(() => [])
        ));
        return batches.flat().filter(r => r.studentId === studentId);
      }
      return Store.queryWhere(collection, 'studentId', '==', studentId);
    };

    const attendanceP = loadCollection('attendance');
    const gradesP = loadCollection('grades');
    let feesP = Promise.resolve(null);
    if (role === 'admin' || role === 'student') {
      feesP = Store.queryWhere('fees', 'studentId', '==', studentId);
    }
    const [attendance, grades, fees] = await Promise.all([attendanceP, gradesP, feesP]);
    return { attendance, grades, fees };
  }

  async function _facultySubjects() {
    try {
      const fac = await Store.getItemById('faculty', currentUser.linkedId);
      return fac && Array.isArray(fac.subjects) ? fac.subjects : [];
    } catch (_) { return []; }
  }

  async function viewProfile(id) {
    if (currentUser.role === 'student' && id !== currentUser.linkedId) {
      Utils.showToast('You can only view your own profile.', 'error');
      return;
    }
    const profileContent = document.getElementById('profileContent');
    profileContent.innerHTML = Utils.stateHTML({ type: 'loading', title: 'Loading profile…' });
    Utils.openModal('profileModal');
    try {
      const student = await Store.getItemById('students', id);
      if (!student) {
        profileContent.innerHTML = Utils.stateHTML({ type: 'error', title: 'Student not found' });
        return;
      }
      const { attendance, grades, fees } = await _loadStudentActivity(id);

      const present = attendance.filter(a => a.status === 'present').length;
      const attPct = attendance.length ? Math.round((present / attendance.length) * 100) : 0;
      const latestFee = (fees && fees.length) ? fees[fees.length - 1] : null;

      let isInactive = false;
      if (currentUser.role === 'admin') {
        try {
          const userSnapshot = await db.collection('users').where('linkedId', '==', id).get();
          const userProfile = userSnapshot.empty ? null : userSnapshot.docs[0].data();
          if (userProfile && userProfile.lastLogin) {
            const lastLoginDate = userProfile.lastLogin.toDate ? userProfile.lastLogin.toDate() : new Date(userProfile.lastLogin);
            const diffDays = Math.floor((new Date() - lastLoginDate) / (1000 * 60 * 60 * 24));
            if (diffDays >= 7) isInactive = true;
          } else if (userProfile) {
            isInactive = true; // Never logged in
          }
        } catch (_) { /* non-critical */ }
      }

      const feeBadge = latestFee
        ? `<span class="badge badge-${latestFee.status === 'paid' ? 'success' : latestFee.status === 'partial' ? 'warning' : 'danger'}">${esc(latestFee.status || '—')}</span>`
        : 'N/A';

      profileContent.innerHTML = `
        <div class="stats-grid" style="margin-bottom:16px">
          <div class="stat-card">
            <div class="stat-icon blue">${Icons.get('attendance', 20)}</div>
            <div class="stat-info"><h4>${attPct}%</h4><p>Attendance</p></div>
          </div>
          <div class="stat-card">
            <div class="stat-icon green">${Icons.get('grades', 20)}</div>
            <div class="stat-info"><h4>${grades.length}</h4><p>Grades</p></div>
          </div>
          ${fees !== null ? `
          <div class="stat-card">
            <div class="stat-icon orange">${Icons.get('fees', 20)}</div>
            <div class="stat-info"><h4>${feeBadge}</h4><p>Fee Status</p></div>
          </div>` : ''}
        </div>
        <div id="profileHeatmap" style="margin-bottom:8px"></div>
        ${isInactive ? `<p style="color:var(--danger); font-size:0.8rem; margin-bottom:16px; font-weight:500">This student has not signed in for 7+ days (or never).</p>` : ''}
        <table style="width:100%;font-size:0.85rem;margin-bottom:16px">
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Name</td><td style="padding:6px 0;font-weight:500">${esc(student.name || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Student ID</td><td style="padding:6px 0">${esc(student.studentId || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Course</td><td style="padding:6px 0">${esc(student.course || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Semester</td><td style="padding:6px 0">${esc(student.semester ?? '—')}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Email</td><td style="padding:6px 0">${esc(student.email || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Phone</td><td style="padding:6px 0">${student.phone ? esc(Utils.formatPhone(student.phone)) : '—'}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Gender</td><td style="padding:6px 0">${esc(student.gender || '—')}</td></tr>
        </table>
        ${grades.length ? `
          <h4 style="margin-bottom:8px">Grades</h4>
          <div class="table-wrapper">
            <table>
              <thead><tr><th>Subject</th><th>Exam</th><th>Marks</th><th>Grade</th></tr></thead>
              <tbody>${grades.map(g => `<tr><td>${esc(g.subjectCode)}</td><td>${esc(g.examType)}</td><td>${esc(g.marks)}</td><td><span class="badge badge-info">${esc(g.grade)}</span></td></tr>`).join('')}</tbody>
            </table>
          </div>
        ` : '<p class="small muted">No grades recorded yet.</p>'}
      `;

      if (typeof Heatmap !== 'undefined') {
        const firstName = String(student.name || 'Student').split(' ')[0];
        Heatmap.render('profileHeatmap', isInactive ? [] : attendance, {
          title: `${firstName}'s Activity`,
          weeks: 20,
          compact: true,
          cellSize: 12
        });
      }
    } catch (err) {
      profileContent.innerHTML = Utils.stateHTML({
        type: 'error', title: 'Could not load profile',
        message: Auth.friendlyError(err, 'Please try again.')
      });
    }
  }

  async function exportCSV() {
    try {
      const students = currentUser.role === 'student' ? allStudents : await Store.getItems('students');
      const rows = students.map(s => ({
        'Student ID': s.studentId || '',
        'Name': s.name || '',
        'Course': s.course || '',
        'Semester': s.semester ?? '',
        'Email': s.email || '',
        'Phone': s.phone ? Utils.formatPhone(s.phone) : '',
        'Gender': s.gender || ''
      }));
      Utils.exportToCSV(rows, 'students.csv');
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not export students'), 'error');
    }
  }

  return { init, reload, openAddModal, openEditModal, confirmDelete, viewProfile, exportCSV };
})();
