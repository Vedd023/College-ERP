/**
 * College ERP — Exams Module (Firestore)
 * Admin: schedule/edit/delete any exam. Faculty: manage exams for assigned subjects only.
 * Students: read-only exams for their own course + semester, upcoming first.
 */
const ExamsModule = (() => {
  const DEFAULT_COURSES = ['B.Tech CSE', 'B.Tech ECE', 'BBA', 'MBA', 'B.Sc'];

  let currentUser = null;
  let allCourses = [];
  let allStudents = [];
  let mySubjects = [];
  let allExams = [];
  let studentContextMissing = false;
  let eventsBound = false;

  const esc = (v) => Utils.escapeHtml(v);
  const isAdmin = () => currentUser && currentUser.role === 'admin';
  const isFaculty = () => currentUser && currentUser.role === 'faculty';
  const isStudent = () => currentUser && currentUser.role === 'student';
  const canManage = () => isAdmin() || isFaculty();
  const canEditExam = (exam) => isAdmin() || (isFaculty() && exam && mySubjects.includes(exam.subjectCode));

  function courseOptions(extraCourse = '') {
    const set = new Set(DEFAULT_COURSES);
    allStudents.forEach(s => { if (s.course) set.add(String(s.course)); });
    allExams.forEach(e => { if (e.course) set.add(String(e.course)); });
    if (extraCourse) set.add(String(extraCourse));
    return Array.from(set);
  }

  async function init(user) {
    currentUser = user;
    const tbody = document.getElementById('examsTableBody');
    if (tbody) tbody.innerHTML = loadingRow();
    try {
      const [courses, students, fac] = await Promise.all([
        Store.getItems('courses'),
        // Only staff may list the students collection; students only need the schedule.
        canManage() ? Store.getItems('students') : Promise.resolve([]),
        isFaculty() ? Store.getItemById('faculty', user.linkedId) : Promise.resolve(null)
      ]);
      allCourses = courses;
      allStudents = students;
      mySubjects = isFaculty() && fac && Array.isArray(fac.subjects) ? fac.subjects : [];
      setupHeader();
      bindEvents();
      await loadExams();
    } catch (err) {
      showTableError(err);
    }
  }

  function reload() {
    if (currentUser) init(currentUser);
  }

  function setupHeader() {
    const actions = document.getElementById('examActions');
    if (!actions) return;
    const allowed = (isAdmin() || (isFaculty() && mySubjects.length > 0));
    actions.classList.toggle('hidden', !allowed);
  }

  function loadingRow() {
    return `<tr><td colspan="8">${Utils.stateHTML({ type: 'loading', title: 'Loading exams…' })}</td></tr>`;
  }

  function showTableError(err) {
    const tbody = document.getElementById('examsTableBody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="8">${Utils.errorState(
      Auth.friendlyError(err, 'Could not load exams.'),
      'Retry',
      'onclick="ExamsModule.reload()"'
    )}</td></tr>`;
  }

  async function loadExams() {
    const tbody = document.getElementById('examsTableBody');
    if (tbody) tbody.innerHTML = loadingRow();
    try {
      studentContextMissing = false;
      if (isStudent()) {
        const course = String(currentUser.course || '').trim();
        const semester = String(currentUser.semester || '').trim();
        if (!course || !semester) {
          studentContextMissing = true;
          allExams = [];
        } else {
          allExams = await Store.queryWheres('exams', [['course', '==', course], ['semester', '==', semester]]);
        }
      } else {
        allExams = await Store.getItems('exams');
      }
      renderTable();
    } catch (err) {
      showTableError(err);
    }
  }

  function renderTable() {
    const tbody = document.getElementById('examsTableBody');
    if (!tbody) return;

    if (isStudent() && studentContextMissing) {
      tbody.innerHTML = `<tr><td colspan="8">${Utils.emptyState(
        'Complete your student profile',
        'Your course and semester are missing. Ask the administration to update your profile to see your exam schedule.'
      )}</td></tr>`;
      return;
    }

    if (!allExams.length) {
      const msg = isStudent()
        ? `No exams have been scheduled for ${currentUser.course || 'your course'}, Semester ${currentUser.semester || '—'} yet.`
        : 'Schedule an exam to publish it to students.';
      tbody.innerHTML = `<tr><td colspan="8">${Utils.emptyState('No exams scheduled', msg)}</td></tr>`;
      return;
    }

    const searchEl = document.getElementById('searchExams');
    const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
    const filtered = q
      ? allExams.filter(e => `${e.subjectCode || ''} ${e.examType || ''} ${e.room || ''} ${e.course || ''} ${e.semester || ''} ${e.date || ''}`.toLowerCase().includes(q))
      : allExams.slice();

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="8">${Utils.emptyState('No exams found', 'Try a different search term.')}</td></tr>`;
      return;
    }

    const today = Utils.today();
    filtered.sort((a, b) => {
      const aDate = String(a.date || '');
      const bDate = String(b.date || '');
      const aPast = aDate < today;
      const bPast = bDate < today;
      if (aPast !== bPast) return aPast ? 1 : -1; // upcoming first
      const cmp = aDate.localeCompare(bDate);
      if (cmp !== 0) return aPast ? -cmp : cmp;
      return String(a.time || '').localeCompare(String(b.time || ''));
    });

    tbody.innerHTML = filtered.map(e => {
      const isPast = String(e.date || '') < today;
      const editable = canEditExam(e);
      return `
        <tr${isPast ? ' style="opacity:0.62"' : ''}>
          <td><span class="badge badge-neutral">${esc(e.subjectCode || '—')}</span></td>
          <td>${esc(e.examType || '—')}</td>
          <td>${esc(Utils.formatDate(e.date))}${isPast ? ' <span class="badge badge-neutral">Past</span>' : ''}</td>
          <td>${esc(Utils.formatTime(e.time))}</td>
          <td>${esc(e.course || '—')}</td>
          <td>${esc(e.semester ?? '—')}</td>
          <td>${esc(e.room || '—')}</td>
          <td>${editable ? `
            <button type="button" class="btn-icon btn-sm" data-id="${esc(e.id)}" onclick="ExamsModule.openEditModal(this.dataset.id)" title="Edit" aria-label="Edit ${esc(e.subjectCode || 'exam')} ${esc(e.examType || '')}">${Icons.get('edit', 15)}</button>
            <button type="button" class="btn-icon btn-sm" data-id="${esc(e.id)}" onclick="ExamsModule.deleteExam(this.dataset.id)" title="Delete" aria-label="Delete ${esc(e.subjectCode || 'exam')} ${esc(e.examType || '')}">${Icons.get('trash', 15)}</button>
          ` : '—'}</td>
        </tr>
      `;
    }).join('');
  }

  function bindEvents() {
    if (eventsBound) return;
    const searchEl = document.getElementById('searchExams');
    if (searchEl) {
      searchEl.addEventListener('input', Utils.debounce(() => {
        if (allExams.length || studentContextMissing) renderTable();
      }, 150));
    }
    const form = document.getElementById('examForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!canManage()) return;
        if (!Utils.validateForm('examForm')) return;
        const data = Utils.getFormData('examForm');
        const subjectCode = String(data.subjectCode || '').trim();
        const course = String(data.course || '').trim();
        const semester = String(data.semester || '').trim();
        const examType = String(data.examType || '').trim();
        const date = String(data.date || '').trim();
        const time = String(data.time || '').trim();
        const room = String(data.room || '').trim();
        if (!subjectCode || !course || !semester || !examType || !date || !time) {
          Utils.showToast('Fill in all required exam fields', 'error');
          return;
        }
        if (isFaculty() && !mySubjects.includes(subjectCode)) {
          Utils.showToast('You can only schedule exams for your assigned subjects.', 'error');
          return;
        }
        const payload = { subjectCode, examType, date, time, room, course, semester };
        const btn = document.getElementById('saveExamBtn');
        if (btn) btn.disabled = true;
        try {
          if (data.id) {
            await Store.updateItem('exams', data.id, payload);
            Utils.showToast('Exam updated', 'success');
          } else {
            await Store.createItem('exams', payload);
            Utils.showToast('Exam scheduled', 'success');
          }
          Utils.closeModal('examModal');
          Utils.clearForm('examForm');
          await loadExams();
        } catch (err) {
          Utils.showToast(Auth.friendlyError(err, 'Could not save the exam'), 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }
    eventsBound = true;
  }

  function populateFormSelects(extraCourse = '', extraSubject = '') {
    const subjectSelect = document.getElementById('examSubjectSelect');
    const courseSelect = document.getElementById('examCourseSelect');
    if (subjectSelect) {
      let subjects = allCourses;
      if (isFaculty()) subjects = allCourses.filter(c => mySubjects.includes(c.code));
      if (extraSubject && !subjects.some(c => c.code === extraSubject)) {
        subjects = subjects.concat([{ code: extraSubject, name: '' }]);
      }
      subjectSelect.innerHTML = '<option value="">Select</option>' +
        subjects.map(c => `<option value="${esc(c.code)}">${esc(c.code)}${c.name ? ' — ' + esc(c.name) : ''}</option>`).join('');
    }
    if (courseSelect) {
      courseSelect.innerHTML = '<option value="">Select Course</option>' +
        courseOptions(extraCourse).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    }
  }

  function openAddModal() {
    if (!canManage()) return;
    if (isFaculty() && !mySubjects.length) {
      Utils.showToast('No subjects are assigned to your profile.', 'warning');
      return;
    }
    const form = document.getElementById('examForm');
    if (!form) return;
    Utils.clearForm('examForm');
    populateFormSelects();
    document.getElementById('examModalTitle').textContent = 'Schedule Exam';
    Utils.openModal('examModal');
  }

  function openEditModal(id) {
    if (!canManage()) return;
    const exam = allExams.find(e => e.id === id);
    if (!exam) {
      Utils.showToast('Exam not found', 'error');
      return;
    }
    if (isFaculty() && !mySubjects.includes(exam.subjectCode)) {
      Utils.showToast('You can only edit exams for your assigned subjects.', 'error');
      return;
    }
    const form = document.getElementById('examForm');
    if (!form) return;
    Utils.clearForm('examForm');
    populateFormSelects(exam.course || '', exam.subjectCode || '');
    Utils.populateForm('examForm', {
      id: exam.id,
      subjectCode: exam.subjectCode || '',
      examType: exam.examType || 'Mid-Term',
      date: exam.date || '',
      time: exam.time || '',
      room: exam.room || '',
      course: exam.course || '',
      semester: exam.semester !== undefined && exam.semester !== null ? String(exam.semester) : ''
    });
    document.getElementById('examModalTitle').textContent = 'Edit Exam';
    Utils.openModal('examModal');
  }

  async function deleteExam(id) {
    if (!canManage()) return;
    const exam = allExams.find(e => e.id === id);
    if (!exam) return;
    if (isFaculty() && !mySubjects.includes(exam.subjectCode)) {
      Utils.showToast('You can only delete exams for your assigned subjects.', 'error');
      return;
    }
    const ok = await Utils.confirmDialog({
      title: 'Delete exam?',
      message: `${exam.subjectCode || 'This exam'} ${exam.examType || ''} on ${Utils.formatDate(exam.date)} will be removed from the schedule.`,
      confirmText: 'Delete exam',
      danger: true
    });
    if (!ok) return;
    try {
      await Store.deleteItem('exams', id);
      Utils.showToast('Exam deleted', 'success');
      await loadExams();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not delete the exam'), 'error');
    }
  }

  return { init, reload, openAddModal, openEditModal, deleteExam };
})();
