/**
 * College ERP — Assignments Module (Firestore)
 * - assignments/{id}: title, desc, subjectCode, course, semester, due, link, ...
 * - submissions/{assignmentId}__{studentLinkedId}: student submission + review
 *
 * Students only see assignments for their own course + semester and manage
 * their own submissions. Faculty are scoped to their assigned subjects.
 * Admins can manage everything.
 */
const AssignmentsModule = (() => {
  let currentUser = null;
  let allCourses = [];
  let allStudents = [];
  let mySubjects = [];
  let assignments = [];
  let submissions = [];
  let missingContext = false;
  let _eventsBound = false;

  const esc = (v) => Utils.escapeHtml(v);
  const ts = () => Store.timestamp();
  const isStaff = () => currentUser && (currentUser.role === 'admin' || currentUser.role === 'faculty');
  const isAdmin = () => currentUser && currentUser.role === 'admin';
  const isFaculty = () => currentUser && currentUser.role === 'faculty';
  const isStudent = () => currentUser && currentUser.role === 'student';

  function submissionId(assignmentId, studentId) {
    return Store.docId(assignmentId, studentId);
  }

  function statusBadge(status) {
    const s = String(status || '—');
    const tone = s === 'Reviewed' ? 'success' : s === 'Resubmit' ? 'warning' : s === 'Submitted' ? 'info' : 'neutral';
    return `<span class="badge badge-${tone}">${esc(s)}</span>`;
  }

  function sortByDateDesc(records, field) {
    return records.slice().sort((a, b) => {
      const da = Utils.toDate(a[field] || a.updatedAt);
      const db = Utils.toDate(b[field] || b.updatedAt);
      return (db ? db.getTime() : 0) - (da ? da.getTime() : 0);
    });
  }

  function courseOptions() {
    const set = new Set(['B.Tech CSE', 'B.Tech ECE', 'BBA', 'MBA', 'B.Sc']);
    allStudents.forEach(s => { if (s.course) set.add(String(s.course)); });
    assignments.forEach(a => { if (a.course) set.add(String(a.course)); });
    return Array.from(set);
  }

  /* ---------------- Data loading ---------------- */
  async function loadReferenceData() {
    allCourses = await Store.getItems('courses');
    // Only staff may list the students collection; students never need the roster.
    allStudents = isStaff() ? await Store.getItems('students') : [];
    if (isFaculty()) {
      const fac = await Store.getItemById('faculty', currentUser.linkedId);
      mySubjects = fac && Array.isArray(fac.subjects) ? fac.subjects : [];
    } else {
      mySubjects = [];
    }
  }

  async function fetchAssignments() {
    missingContext = false;
    if (isAdmin()) {
      return Store.getItems('assignments');
    }
    if (isFaculty()) {
      if (!mySubjects.length) return [];
      const batches = await Promise.all(
        mySubjects.map(code => Store.queryWhere('assignments', 'subjectCode', '==', code))
      );
      const map = new Map();
      batches.flat().forEach(a => map.set(a.id, a));
      return Array.from(map.values());
    }
    // Student: must be scoped to own course + semester (required by Firestore rules).
    const course = String(currentUser.course || '').trim();
    const semester = String(currentUser.semester || '').trim();
    if (!course || !semester) {
      missingContext = true;
      return [];
    }
    return Store.queryWheres('assignments', [
      ['course', '==', course],
      ['semester', '==', semester]
    ]);
  }

  async function fetchSubmissions() {
    if (isAdmin()) return Store.getItems('submissions');
    if (isFaculty()) {
      if (!mySubjects.length) return [];
      const batches = await Promise.all(
        mySubjects.map(code => Store.queryWhere('submissions', 'subjectCode', '==', code))
      );
      const map = new Map();
      batches.flat().forEach(s => map.set(s.id, s));
      return Array.from(map.values());
    }
    return Store.queryWhere('submissions', 'studentId', '==', currentUser.linkedId);
  }

  async function init(user) {
    currentUser = user;
    eventsBoundGuard();
    renderHeader();
    await refresh();
  }

  function reload() {
    if (currentUser) refresh();
  }

  function eventsBoundGuard() {
    if (_eventsBound) return;
    _eventsBound = true;

    const submissionForm = document.getElementById('submissionForm');
    if (submissionForm) {
      submissionForm.addEventListener('submit', handleSubmitSubmission);
    }
    const createForm = document.getElementById('createAssignmentForm');
    if (createForm) {
      createForm.addEventListener('submit', handleCreateAssignment);
    }
    const reviewForm = document.getElementById('reviewForm');
    if (reviewForm) {
      reviewForm.addEventListener('submit', handleSaveReview);
    }
  }

  async function refresh() {
    const cards = document.getElementById('assignmentsContainer');
    const tbody = document.getElementById('submissionsTableBody');
    if (cards) cards.innerHTML = `<div style="grid-column:1/-1">${Utils.stateHTML({ type: 'loading', title: 'Loading assignments…' })}</div>`;
    if (tbody) tbody.innerHTML = `<tr><td colspan="8">${Utils.stateHTML({ type: 'loading', title: 'Loading submissions…' })}</td></tr>`;
    try {
      await loadReferenceData();
      const [a, s] = await Promise.all([fetchAssignments(), fetchSubmissions()]);
      assignments = sortByDateDesc(a, 'due'); // placeholder order, re-sorted below
      assignments.sort((x, y) => String(x.due || '').localeCompare(String(y.due || '')));
      submissions = sortByDateDesc(s, 'submittedAt');
      renderAssignments();
      renderSubmissions();
      populateSubmitSelect();
    } catch (err) {
      const msg = Auth.friendlyError(err, 'Could not load assignments.');
      if (cards) cards.innerHTML = `<div style="grid-column:1/-1">${Utils.errorState(msg, 'Retry', 'onclick="AssignmentsModule.reload()"')}</div>`;
      if (tbody) tbody.innerHTML = `<tr><td colspan="8">${Utils.errorState(msg, 'Retry', 'onclick="AssignmentsModule.reload()"')}</td></tr>`;
    }
  }

  function renderHeader() {
    const actions = document.getElementById('assignmentActions');
    const title = document.getElementById('roleTitle');
    if (!actions) return;
    if (isStudent()) {
      if (title) title.textContent = 'My Assignments';
      actions.innerHTML = `<button type="button" class="btn btn-primary btn-sm" onclick="AssignmentsModule.openNewSubmissionModal()">+ New Submission</button>`;
    } else {
      if (title) title.textContent = 'Assignments & Submissions';
      actions.innerHTML = `<button type="button" class="btn btn-primary btn-sm" onclick="AssignmentsModule.openCreateModal()">+ Create Assignment</button>`;
    }
  }

  /* ---------------- Assignment cards ---------------- */
  function renderAssignments() {
    const container = document.getElementById('assignmentsContainer');
    if (!container) return;

    if (isStudent() && missingContext) {
      container.innerHTML = `<div style="grid-column:1/-1">${Utils.emptyState(
        'Complete your student profile',
        'Your course and semester are missing. Ask the administration to update your profile to see assignments.'
      )}</div>`;
      return;
    }

    if (isFaculty() && !mySubjects.length) {
      container.innerHTML = `<div style="grid-column:1/-1">${Utils.emptyState(
        'No subjects assigned',
        'Ask the administrator to assign subjects to your faculty profile to view assignments.'
      )}</div>`;
      return;
    }

    if (!assignments.length) {
      const msg = isStudent()
        ? 'No assignments have been posted for your course and semester yet.'
        : 'Create an assignment to publish it to students.';
      container.innerHTML = `<div style="grid-column:1/-1">${Utils.emptyState('No assignments yet', msg)}</div>`;
      return;
    }

    const today = Utils.today();
    const courseNames = {};
    allCourses.forEach(c => { courseNames[c.code] = c.name; });

    container.innerHTML = assignments.map(a => {
      const sub = isStudent()
        ? submissions.find(s => s.assignmentId === a.id && s.studentId === currentUser.linkedId)
        : null;
      const isPastDue = a.due && a.due < today;
      const link = Utils.safeUrl(a.link);
      const subjectLabel = `${esc(a.subjectCode || '—')}${courseNames[a.subjectCode] ? ' — ' + esc(courseNames[a.subjectCode]) : ''}`;
      const meta = `${subjectLabel} · ${esc(a.course || '—')} · Sem ${esc(a.semester ?? '—')}`;

      let badge = '';
      if (isStudent()) {
        if (sub) badge = statusBadge(sub.status);
        else if (isPastDue) badge = '<span class="badge badge-danger">Past due</span>';
        else badge = '<span class="badge badge-neutral">Open</span>';
      } else {
        badge = `<span class="badge badge-neutral">Due ${esc(Utils.formatDate(a.due))}</span>`;
      }

      let subInfo = '';
      if (isStudent() && sub) {
        if (sub.status === 'Reviewed') {
          subInfo = `<div class="small" style="margin-top:4px"><strong>Marks:</strong> ${sub.marks !== null && sub.marks !== undefined ? esc(sub.marks) + ' / 100' : '—'}${sub.feedback ? `<br><span class="muted">Feedback: ${esc(sub.feedback)}</span>` : ''}</div>`;
        } else if (sub.status === 'Resubmit') {
          subInfo = `<div class="small" style="margin-top:4px;color:var(--danger)"><strong>Changes requested</strong>${sub.feedback ? `<br>${esc(sub.feedback)}` : ''}</div>`;
        } else if (sub.submittedAt) {
          subInfo = `<div class="small muted" style="margin-top:4px">Submitted ${esc(Utils.formatDateTime(sub.submittedAt))}</div>`;
        }
      }

      let actionsHtml = '';
      if (isStudent()) {
        if (!sub) {
          actionsHtml = `<button type="button" class="btn btn-primary btn-sm" data-id="${esc(a.id)}" onclick="AssignmentsModule.openSubmitModal(this.dataset.id)">Submit</button>`;
        } else if (sub.status !== 'Reviewed') {
          actionsHtml = `<button type="button" class="btn btn-secondary btn-sm" data-id="${esc(a.id)}" onclick="AssignmentsModule.openSubmitModal(this.dataset.id)">${sub.status === 'Resubmit' ? 'Resubmit' : 'Update link'}</button>`;
        }
      } else {
        actionsHtml = `
          <button type="button" class="btn btn-secondary btn-sm" data-id="${esc(a.id)}" onclick="AssignmentsModule.openEditModal(this.dataset.id)">Edit</button>
          ${isAdmin() ? `<button type="button" class="btn-icon btn-sm" data-id="${esc(a.id)}" onclick="AssignmentsModule.deleteAssignment(this.dataset.id)" title="Delete" aria-label="Delete assignment ${esc(a.title || '')}">${Icons.get('trash', 15)}</button>` : ''}
        `;
      }

      return `
        <div class="card" style="display:flex;flex-direction:column;gap:8px;height:100%">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
            <div>
              <h4 style="margin:0 0 2px">${esc(a.title || 'Untitled assignment')}</h4>
              <p class="small muted" style="margin:0">${meta}</p>
            </div>
            <div>${badge}</div>
          </div>
          ${a.desc ? `<p class="small" style="margin:0">${esc(a.desc)}</p>` : ''}
          <p class="small muted" style="margin:0">Due: ${esc(Utils.formatDate(a.due))}</p>
          ${link ? `<a class="small" href="${esc(link)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);display:inline-flex;align-items:center;gap:4px;width:max-content">${Icons.get('file-text', 14)} View brief</a>` : ''}
          ${subInfo}
          ${actionsHtml ? `<div style="margin-top:auto;padding-top:8px;display:flex;gap:6px;flex-wrap:wrap">${actionsHtml}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  /* ---------------- Submissions table ---------------- */
  function renderSubmissions() {
    const tbody = document.getElementById('submissionsTableBody');
    if (!tbody) return;
    const assignmentMap = new Map(assignments.map(a => [a.id, a]));

    if (!submissions.length) {
      const msg = isStudent()
        ? 'Submit an assignment above to see it here.'
        : 'Student submissions will appear here once they are submitted.';
      tbody.innerHTML = `<tr><td colspan="8">${Utils.emptyState('No submissions yet', msg)}</td></tr>`;
      return;
    }

    tbody.innerHTML = submissions.map(s => {
      const a = assignmentMap.get(s.assignmentId);
      const title = a ? a.title : (s.assignmentTitle || 'Unknown assignment');
      const link = Utils.safeUrl(s.driveLink);
      const linkHtml = link
        ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="badge badge-info" style="display:inline-flex;align-items:center;gap:4px">${Icons.get('external-link', 12)} View link</a>`
        : '—';
      const marks = s.marks !== null && s.marks !== undefined && s.marks !== '' ? esc(s.marks) : '—';
      const feedback = s.feedback ? esc(s.feedback) : '—';
      const date = s.submittedAt ? esc(Utils.formatDateTime(s.submittedAt)) : '—';
      const studentCell = `<div>${esc(s.studentName || '—')}</div>${s.studentLoginId || s.studentId ? `<div class="small muted">${esc(s.studentLoginId || s.studentId)}</div>` : ''}`;

      let actionHtml = '—';
      if (isStudent()) {
        if (s.status !== 'Reviewed' && a) {
          actionHtml = `<button type="button" class="btn btn-secondary btn-sm" data-id="${esc(s.assignmentId)}" onclick="AssignmentsModule.openSubmitModal(this.dataset.id)">${s.status === 'Resubmit' ? 'Resubmit' : 'Update link'}</button>`;
        }
      } else {
        const canReview = isAdmin() || mySubjects.includes(s.subjectCode);
        if (canReview) {
          actionHtml = `<button type="button" class="btn btn-secondary btn-sm" data-id="${esc(s.id)}" onclick="AssignmentsModule.openReviewModal(this.dataset.id)">Review</button>`;
        }
      }

      return `
        <tr>
          <td>${esc(title)}</td>
          <td>${studentCell}</td>
          <td>${linkHtml}</td>
          <td>${statusBadge(s.status)}</td>
          <td>${marks}</td>
          <td style="max-width:220px;white-space:normal">${feedback}</td>
          <td>${date}</td>
          <td>${actionHtml}</td>
        </tr>
      `;
    }).join('');
  }

  /* ---------------- Student submission flow ---------------- */
  function populateSubmitSelect() {
    const select = document.getElementById('as_assignment');
    if (!select) return;
    const pending = assignments.filter(a => {
      const sub = submissions.find(s => s.assignmentId === a.id && s.studentId === currentUser.linkedId);
      return !sub || sub.status !== 'Reviewed';
    });
    select.innerHTML = '<option value="">Select Assignment</option>' + pending.map(a =>
      `<option value="${esc(a.id)}">${esc(a.title || 'Untitled')} (${esc(a.subjectCode || '—')}) — Due ${esc(Utils.formatDate(a.due))}</option>`
    ).join('');
  }

  function openNewSubmissionModal() {
    if (!isStudent()) return;
    if (missingContext) {
      Utils.showToast('Your profile is missing course/semester. Contact the administration.', 'error');
      return;
    }
    populateSubmitSelect();
    const select = document.getElementById('as_assignment');
    if (!select || select.options.length <= 1) {
      Utils.showToast('No pending assignments available to submit.', 'info');
      return;
    }
    Utils.clearForm('submissionForm');
    select.disabled = false;
    document.getElementById('submitModalTitle').textContent = 'Submit Assignment';
    document.getElementById('submitAssignmentBtn').textContent = 'Submit Now';
    Utils.openModal('submitModal');
  }

  function openSubmitModal(assignmentId) {
    if (!isStudent()) return;
    const assignment = assignments.find(a => a.id === assignmentId);
    if (!assignment) {
      Utils.showToast('This assignment is not available.', 'error');
      return;
    }
    const existing = submissions.find(s => s.assignmentId === assignmentId && s.studentId === currentUser.linkedId);
    if (existing && existing.status === 'Reviewed') {
      Utils.showToast('This submission has already been reviewed and cannot be changed.', 'warning');
      return;
    }
    Utils.clearForm('submissionForm');
    populateSubmitSelect();
    const select = document.getElementById('as_assignment');
    if (select) {
      if (!Array.from(select.options).some(o => o.value === assignmentId)) {
        const opt = document.createElement('option');
        opt.value = assignmentId;
        opt.textContent = `${assignment.title || 'Untitled'} (${assignment.subjectCode || '—'}) — Due ${Utils.formatDate(assignment.due)}`;
        select.appendChild(opt);
      }
      select.value = assignmentId;
      select.disabled = true;
    }
    const linkEl = document.getElementById('as_link');
    if (linkEl) {
      linkEl.value = existing && existing.driveLink ? existing.driveLink : '';
      Utils.setFieldError(linkEl, '');
    }
    const titleEl = document.getElementById('submitModalTitle');
    const btnEl = document.getElementById('submitAssignmentBtn');
    if (existing) {
      const resubmit = existing.status === 'Resubmit';
      if (titleEl) titleEl.textContent = resubmit ? 'Resubmit Assignment' : 'Update Submission';
      if (btnEl) btnEl.textContent = resubmit ? 'Resubmit' : 'Update Link';
    } else {
      if (titleEl) titleEl.textContent = 'Submit Assignment';
      if (btnEl) btnEl.textContent = 'Submit Now';
    }
    Utils.openModal('submitModal');
  }

  async function handleSubmitSubmission(e) {
    e.preventDefault();
    if (!isStudent()) return;
    if (!Utils.validateForm('submissionForm')) return;
    const form = e.currentTarget;
    const assignmentId = form.assignmentId.value;
    const rawLink = form.driveLink.value.trim();
    const linkEl = document.getElementById('as_link');
    const url = Utils.safeUrl(rawLink);
    if (!url) {
      Utils.setFieldError(linkEl, 'Enter a valid https:// link');
      return;
    }
    Utils.setFieldError(linkEl, '');
    const assignment = assignments.find(a => a.id === assignmentId);
    if (!assignment) {
      Utils.showToast('Select a valid assignment.', 'error');
      return;
    }
    if (String(assignment.course || '') !== String(currentUser.course || '') ||
        String(assignment.semester || '') !== String(currentUser.semester || '')) {
      Utils.showToast('This assignment is not available for your course and semester.', 'error');
      return;
    }

    const btn = document.getElementById('submitAssignmentBtn');
    if (btn) btn.disabled = true;
    try {
      const existing = submissions.find(s => s.assignmentId === assignmentId && s.studentId === currentUser.linkedId);
      if (existing) {
        if (existing.status === 'Reviewed') throw new Error('This submission has already been reviewed.');
        if (!['Submitted', 'Resubmit'].includes(existing.status)) throw new Error('This submission cannot be updated.');
        await Store.updateItem('submissions', existing.id, {
          driveLink: url,
          status: 'Submitted',
          resubmittedAt: ts()
        });
        Utils.showToast('Submission updated and sent for review', 'success');
      } else {
        const now = ts();
        await Store.setItem('submissions', submissionId(assignmentId, currentUser.linkedId), {
          assignmentId,
          studentId: currentUser.linkedId,
          studentName: currentUser.name || '',
          studentLoginId: (currentUser.student && currentUser.student.studentId) || currentUser.studentIdLabel || '',
          subjectCode: assignment.subjectCode,
          course: assignment.course,
          semester: String(assignment.semester),
          driveLink: url,
          status: 'Submitted',
          submittedAt: now,
          updatedAt: now
        });
        Utils.showToast('Assignment submitted successfully', 'success');
      }
      Utils.closeModal('submitModal');
      Utils.clearForm('submissionForm');
      const select = document.getElementById('as_assignment');
      if (select) select.disabled = false;
      await refresh();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not submit the assignment'), 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---------------- Create / edit assignment (faculty/admin) ---------------- */
  function populateCreateSelects() {
    const subjectSelect = document.getElementById('ca_subject');
    const courseSelect = document.getElementById('ca_course');
    if (subjectSelect) {
      const allowed = isFaculty()
        ? allCourses.filter(c => mySubjects.includes(c.code))
        : allCourses;
      subjectSelect.innerHTML = '<option value="">Select Subject</option>' +
        allowed.map(c => `<option value="${esc(c.code)}">${esc(c.code)} — ${esc(c.name)}</option>`).join('');
    }
    if (courseSelect) {
      courseSelect.innerHTML = '<option value="">Select Course</option>' +
        courseOptions().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    }
  }

  function openCreateModal() {
    if (!isStaff()) return;
    if (!allCourses.length) {
      Utils.showToast('No courses available. Add courses first.', 'warning');
      return;
    }
    const form = document.getElementById('createAssignmentForm');
    Utils.clearForm('createAssignmentForm');
    populateCreateSelects();
    if (form) delete form.dataset.editId;
    document.getElementById('createModalTitle').textContent = 'Create New Assignment';
    document.getElementById('createAssignmentBtn').textContent = 'Create Assignment';
    Utils.openModal('createModal');
  }

  function openEditModal(id) {
    if (!isStaff()) return;
    const a = assignments.find(x => x.id === id);
    if (!a) {
      Utils.showToast('Assignment not found', 'error');
      return;
    }
    if (isFaculty() && !mySubjects.includes(a.subjectCode)) {
      Utils.showToast('You can only edit assignments for your assigned subjects.', 'error');
      return;
    }
    Utils.clearForm('createAssignmentForm');
    populateCreateSelects();
    const form = document.getElementById('createAssignmentForm');
    const subjectSelect = document.getElementById('ca_subject');
    if (subjectSelect && a.subjectCode && !Array.from(subjectSelect.options).some(o => o.value === a.subjectCode)) {
      const opt = document.createElement('option');
      opt.value = a.subjectCode;
      opt.textContent = a.subjectCode;
      subjectSelect.appendChild(opt);
    }
    const courseSelect = document.getElementById('ca_course');
    if (courseSelect && a.course && !Array.from(courseSelect.options).some(o => o.value === a.course)) {
      const opt = document.createElement('option');
      opt.value = a.course;
      opt.textContent = a.course;
      courseSelect.appendChild(opt);
    }
    Utils.populateForm('createAssignmentForm', {
      title: a.title || '',
      subjectCode: a.subjectCode || '',
      course: a.course || '',
      semester: a.semester !== undefined && a.semester !== null ? String(a.semester) : '',
      due: a.due || '',
      link: a.link || '',
      desc: a.desc || ''
    });
    if (form) form.dataset.editId = a.id;
    document.getElementById('createModalTitle').textContent = 'Edit Assignment';
    document.getElementById('createAssignmentBtn').textContent = 'Update Assignment';
    Utils.openModal('createModal');
  }

  async function handleCreateAssignment(e) {
    e.preventDefault();
    if (!isStaff()) return;
    if (!Utils.validateForm('createAssignmentForm')) return;
    const form = e.currentTarget;
    const data = Utils.getFormData('createAssignmentForm');
    const title = String(data.title || '').trim();
    const subjectCode = String(data.subjectCode || '').trim();
    const course = String(data.course || '').trim();
    const semester = String(data.semester || '').trim();
    const due = String(data.due || '').trim();
    const linkRaw = String(data.link || '').trim();
    const desc = String(data.desc || '').trim();
    const editId = form.dataset.editId || '';

    if (!title) { Utils.showToast('Enter an assignment title', 'error'); return; }
    if (!subjectCode) { Utils.showToast('Select a subject', 'error'); return; }
    if (!course) { Utils.showToast('Select a target course', 'error'); return; }
    if (!semester) { Utils.showToast('Select a semester', 'error'); return; }
    if (!due) { Utils.showToast('Select a due date', 'error'); return; }
    if (isFaculty() && !mySubjects.includes(subjectCode)) {
      Utils.showToast('You can only create assignments for your assigned subjects.', 'error');
      return;
    }
    let link = '';
    if (linkRaw) {
      link = Utils.safeUrl(linkRaw);
      if (!link) {
        const linkEl = document.getElementById('ca_link');
        Utils.setFieldError(linkEl, 'Only https:// links are allowed');
        return;
      }
    }

    const payload = { title, desc, subjectCode, course, semester, due, link };
    const btn = document.getElementById('createAssignmentBtn');
    if (btn) btn.disabled = true;
    try {
      if (editId) {
        await Store.updateItem('assignments', editId, payload);
        Utils.showToast('Assignment updated', 'success');
      } else {
        await Store.createItem('assignments', {
          ...payload,
          createdBy: currentUser.id || currentUser.linkedId || '',
          createdByName: currentUser.name || ''
        });
        Utils.showToast('Assignment created', 'success');
      }
      Utils.closeModal('createModal');
      Utils.clearForm('createAssignmentForm');
      delete form.dataset.editId;
      await refresh();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not save the assignment'), 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function deleteAssignment(id) {
    if (!isAdmin()) return;
    const a = assignments.find(x => x.id === id);
    if (!a) return;
    const ok = await Utils.confirmDialog({
      title: 'Delete assignment?',
      message: `"${a.title || 'This assignment'}" and all of its student submissions will be permanently deleted.`,
      confirmText: 'Delete assignment',
      danger: true
    });
    if (!ok) return;
    try {
      const ops = [{ type: 'delete', collection: 'assignments', id }];
      submissions.filter(s => s.assignmentId === id).forEach(s => {
        ops.push({ type: 'delete', collection: 'submissions', id: s.id });
      });
      await Store.batchWrite(ops);
      Utils.showToast('Assignment deleted', 'success');
      await refresh();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not delete the assignment'), 'error');
    }
  }

  /* ---------------- Review flow (faculty/admin) ---------------- */
  function openReviewModal(submissionIdValue) {
    if (!isStaff()) return;
    const sub = submissions.find(s => s.id === submissionIdValue);
    if (!sub) {
      Utils.showToast('Submission not found', 'error');
      return;
    }
    if (isFaculty() && !mySubjects.includes(sub.subjectCode)) {
      Utils.showToast('You can only review submissions for your assigned subjects.', 'error');
      return;
    }
    const a = assignments.find(x => x.id === sub.assignmentId);
    const link = Utils.safeUrl(sub.driveLink);
    Utils.clearForm('reviewForm');
    const form = document.getElementById('reviewForm');
    form.submissionId.value = sub.id;
    form.status.value = sub.status === 'Resubmit' ? 'Resubmit' : 'Reviewed';
    form.marks.value = sub.marks !== null && sub.marks !== undefined ? sub.marks : '';
    form.feedback.value = sub.feedback || '';
    document.getElementById('reviewSummary').innerHTML = `
      <div style="padding:12px;border:1px solid var(--border);border-radius:12px;display:grid;gap:4px">
        <div><strong>${esc(a ? a.title : (sub.assignmentTitle || 'Assignment'))}</strong></div>
        <div class="muted">${esc(sub.subjectCode || '—')} · ${esc(sub.course || '—')} · Sem ${esc(sub.semester ?? '—')}</div>
        <div>Student: ${esc(sub.studentName || '—')}${sub.studentLoginId ? ` (${esc(sub.studentLoginId)})` : ''}</div>
        <div>Submitted: ${esc(sub.submittedAt ? Utils.formatDateTime(sub.submittedAt) : '—')}</div>
        <div>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary)">Open submission link</a>` : 'No valid submission link'}</div>
      </div>`;
    Utils.openModal('reviewModal');
  }

  async function handleSaveReview(e) {
    e.preventDefault();
    if (!isStaff()) return;
    const form = e.currentTarget;
    const submissionIdValue = form.submissionId.value;
    const sub = submissions.find(s => s.id === submissionIdValue);
    if (!sub) {
      Utils.showToast('Submission not found', 'error');
      return;
    }
    if (isFaculty() && !mySubjects.includes(sub.subjectCode)) {
      Utils.showToast('You can only review submissions for your assigned subjects.', 'error');
      return;
    }
    const status = form.status.value;
    if (!['Reviewed', 'Resubmit'].includes(status)) {
      Utils.showToast('Select a valid status', 'error');
      return;
    }
    const marksEl = document.getElementById('rv_marks');
    const feedbackEl = document.getElementById('rv_feedback');
    const marksRaw = String(marksEl.value || '').trim();
    let marks = null;
    if (marksRaw !== '') {
      const n = Number(marksRaw);
      if (!Number.isFinite(n) || n < 0 || n > 100 || !Number.isInteger(n)) {
        Utils.setFieldError(marksEl, 'Enter whole-number marks between 0 and 100');
        return;
      }
      marks = n;
    }
    Utils.setFieldError(marksEl, '');
    if (status === 'Reviewed' && marks === null) {
      Utils.setFieldError(marksEl, 'Marks are required when marking as Reviewed');
      return;
    }
    const feedback = String(feedbackEl.value || '').trim();
    if (status === 'Resubmit' && !feedback) {
      Utils.setFieldError(feedbackEl, 'Add feedback explaining what needs to be resubmitted');
      return;
    }
    Utils.setFieldError(feedbackEl, '');

    const btn = document.getElementById('saveReviewBtn');
    if (btn) btn.disabled = true;
    try {
      await Store.updateItem('submissions', sub.id, {
        status,
        marks,
        feedback,
        reviewedAt: ts(),
        reviewedBy: currentUser.id || currentUser.linkedId || '',
        reviewedByName: currentUser.name || ''
      });
      Utils.showToast(status === 'Reviewed' ? 'Review saved' : 'Resubmission requested', 'success');
      Utils.closeModal('reviewModal');
      Utils.clearForm('reviewForm');
      await refresh();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not save the review'), 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  return {
    init, reload, openNewSubmissionModal, openSubmitModal, openCreateModal,
    openEditModal, deleteAssignment, openReviewModal
  };
})();
