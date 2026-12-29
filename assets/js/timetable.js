/**
 * College ERP — Timetable Module (Firestore)
 * Admin: manage all slots. Faculty: manage slots for their assigned subjects only.
 * Students: read-only view of their own course + semester.
 */
const TimetableModule = (() => {
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const SLOTS = ['09:00-10:00', '10:00-11:00', '11:00-12:00', '12:00-01:00', '02:00-03:00', '03:00-04:00', '04:00-05:00', '05:00-06:00'];
  const DEFAULT_COURSES = ['B.Tech CSE', 'B.Tech ECE', 'BBA', 'MBA', 'B.Sc'];

  let currentUser = null;
  let allCourses = [];
  let allFaculty = [];
  let allStudents = [];
  let mySubjects = [];
  let myFacultyName = '';
  let schedule = [];
  let studentContextMissing = false;
  let formBound = false;

  const esc = (v) => Utils.escapeHtml(v);
  const isAdmin = () => currentUser && currentUser.role === 'admin';
  const isFaculty = () => currentUser && currentUser.role === 'faculty';
  const isStudent = () => currentUser && currentUser.role === 'student';
  const canEditRole = () => isAdmin() || isFaculty();
  const canEditEntry = (entry) => isAdmin() || (isFaculty() && entry && mySubjects.includes(entry.subjectCode));
  const canAdd = () => isAdmin() || (isFaculty() && mySubjects.length > 0);

  function courseOptions() {
    const set = new Set(DEFAULT_COURSES);
    allStudents.forEach(s => { if (s.course) set.add(String(s.course)); });
    schedule.forEach(t => { if (t.course) set.add(String(t.course)); });
    return Array.from(set);
  }

  async function init(user) {
    currentUser = user;
    formBound = false;
    await loadReference();
    bindForm();
    await renderGrid();
  }

  async function loadReference() {
    const [courses, faculty, students] = await Promise.all([
      Store.getItems('courses'),
      Store.getItems('faculty'),
      // Only staff may list the students collection; students only need the grid.
      canEditRole() ? Store.getItems('students') : Promise.resolve([])
    ]);
    allCourses = courses;
    allFaculty = faculty;
    allStudents = students;
    if (isFaculty()) {
      const fac = await Store.getItemById('faculty', currentUser.linkedId);
      mySubjects = fac && Array.isArray(fac.subjects) ? fac.subjects : [];
      myFacultyName = fac && fac.name ? fac.name : (currentUser.name || '');
    } else {
      mySubjects = [];
    }
  }

  async function fetchSchedule() {
    studentContextMissing = false;
    if (isStudent()) {
      const course = String(currentUser.course || '').trim();
      const semester = String(currentUser.semester || '').trim();
      if (!course || !semester) {
        studentContextMissing = true;
        return [];
      }
      return Store.queryWheres('timetable', [['course', '==', course], ['semester', '==', semester]]);
    }
    return Store.getItems('timetable');
  }

  function reload() {
    if (currentUser) init(currentUser);
  }

  async function renderGrid() {
    const container = document.getElementById('timetableContent');
    if (!container) return;
    container.innerHTML = `<div class="card">${Utils.stateHTML({ type: 'loading', title: 'Loading timetable…' })}</div>`;
    try {
      schedule = await fetchSchedule();
    } catch (err) {
      container.innerHTML = `<div class="card">${Utils.errorState(
        Auth.friendlyError(err, 'Could not load the timetable.'),
        'Retry',
        'onclick="TimetableModule.reload()"'
      )}</div>`;
      return;
    }

    if (isStudent() && studentContextMissing) {
      container.innerHTML = `<div class="card">${Utils.emptyState(
        'Complete your student profile',
        'Your course and semester are missing. Ask the administration to update your profile to see your timetable.'
      )}</div>`;
      return;
    }

    const facultyById = new Map(allFaculty.map(f => [f.id, f]));
    const addBtn = canAdd()
      ? `<button type="button" class="btn btn-primary btn-sm" onclick="TimetableModule.openAddModal()">+ Add Slot</button>`
      : '';
    const scopeLabel = isStudent()
      ? `${esc(currentUser.course)} · Semester ${esc(currentUser.semester)}`
      : 'All courses';

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-left">
          <div><h3 style="margin:0">Weekly Schedule</h3><p class="small muted" style="margin:2px 0 0">${scopeLabel}</p></div>
        </div>
        <div class="toolbar-right">${addBtn}</div>
      </div>
      <div class="card" style="overflow-x:auto">
        ${(isStudent() && !schedule.length)
          ? Utils.emptyState('No timetable published yet', `No classes have been scheduled for ${esc(currentUser.course)}, Semester ${esc(currentUser.semester)} yet.`)
          : `<div class="timetable-grid">
          <div class="timetable-cell header">Time</div>
          ${DAYS.map(d => `<div class="timetable-cell header">${esc(d)}</div>`).join('')}
          ${SLOTS.map(slot => {
            let html = `<div class="timetable-cell time">${esc(slot)}</div>`;
            DAYS.forEach(day => {
              const entries = schedule.filter(t => t.day === day && t.slot === slot);
              if (entries.length) {
                html += `<div class="timetable-cell">` + entries.map(entry => {
                  const fac = facultyById.get(entry.facultyId);
                  const facName = fac ? fac.name : '';
                  const editable = canEditEntry(entry);
                  const meta = [facName, entry.room].filter(Boolean).map(esc).join(' · ');
                  const scope = [entry.course, entry.semester ? 'Sem ' + entry.semester : ''].filter(Boolean).map(esc).join(' · ');
                  const inner = `<strong>${esc(entry.subjectCode || '—')}</strong><small>${meta || '—'}</small>${scope ? `<small>${scope}</small>` : ''}`;
                  if (editable) {
                    return `<button type="button" class="slot" style="font-family:inherit" data-id="${esc(entry.id)}" onclick="TimetableModule.openEditModal(this.dataset.id)" aria-label="Edit ${esc(entry.subjectCode || 'slot')} on ${esc(day)} ${esc(slot)}">${inner}</button>`;
                  }
                  return `<div class="slot" style="cursor:default">${inner}</div>`;
                }).join('') + `</div>`;
              } else {
                html += `<div class="timetable-cell">${canAdd() ? `<button type="button" class="btn btn-sm btn-secondary" style="font-size:0.65rem" data-day="${esc(day)}" data-slot="${esc(slot)}" onclick="TimetableModule.openAddModalWith(this.dataset.day, this.dataset.slot)" aria-label="Add slot on ${esc(day)} at ${esc(slot)}">+</button>` : ''}</div>`;
              }
            });
            return html;
          }).join('')}
        </div>`}
      </div>
    `;
  }

  function populateFormSelects(entry = null) {
    const courseSelect = document.getElementById('slotCourseSelect');
    const subjectSelect = document.getElementById('slotSubjectSelect');
    const facultySelect = document.getElementById('slotFacultySelect');
    if (!courseSelect || !subjectSelect || !facultySelect) return;

    const courseList = courseOptions();
    if (entry && entry.course && !courseList.includes(entry.course)) courseList.push(entry.course);
    courseSelect.innerHTML = '<option value="">Select Course</option>' +
      courseList.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');

    let subjects = allCourses;
    if (isFaculty()) {
      subjects = allCourses.filter(c => mySubjects.includes(c.code));
      if (entry && entry.subjectCode && !subjects.some(c => c.code === entry.subjectCode) && mySubjects.includes(entry.subjectCode)) {
        subjects = subjects.concat([{ code: entry.subjectCode, name: '' }]);
      }
    } else if (entry && entry.subjectCode && !subjects.some(c => c.code === entry.subjectCode)) {
      subjects = subjects.concat([{ code: entry.subjectCode, name: '' }]);
    }
    subjectSelect.innerHTML = '<option value="">Select Subject</option>' +
      subjects.map(c => `<option value="${esc(c.code)}">${esc(c.code)}${c.name ? ' — ' + esc(c.name) : ''}</option>`).join('');

    if (isFaculty()) {
      const id = currentUser.linkedId;
      facultySelect.innerHTML = `<option value="${esc(id)}">${esc(myFacultyName || currentUser.name || 'Me')}</option>`;
      facultySelect.value = id;
    } else {
      let facultyList = allFaculty;
      if (entry && entry.facultyId && !facultyList.some(f => f.id === entry.facultyId)) {
        facultySelect.innerHTML = '<option value="">Select</option>' +
          facultyList.map(f => `<option value="${esc(f.id)}">${esc(f.name || f.facultyId || 'Faculty')}</option>`).join('') +
          `<option value="${esc(entry.facultyId)}">Unknown faculty (${esc(entry.facultyId)})</option>`;
      } else {
        facultySelect.innerHTML = '<option value="">Select</option>' +
          facultyList.map(f => `<option value="${esc(f.id)}">${esc(f.name || f.facultyId || 'Faculty')}</option>`).join('');
      }
    }
  }

  function openAddModal() {
    if (!canAdd()) {
      if (isFaculty()) Utils.showToast('No subjects are assigned to your profile.', 'warning');
      return;
    }
    const form = document.getElementById('slotForm');
    if (!form) return;
    Utils.clearForm('slotForm');
    populateFormSelects();
    document.getElementById('slotModalTitle').textContent = 'Add Slot';
    document.getElementById('deleteSlotBtn')?.remove();
    Utils.openModal('slotModal');
  }

  function openAddModalWith(day, slot) {
    if (!canAdd()) return;
    openAddModal();
    const form = document.getElementById('slotForm');
    if (form) {
      if (form.day) form.day.value = day;
      if (form.slot) form.slot.value = slot;
    }
  }

  async function openEditModal(id) {
    if (!canEditRole()) return;
    try {
      const entry = await Store.getItemById('timetable', id);
      if (!entry) {
        Utils.showToast('Timetable slot not found', 'error');
        return;
      }
      if (!canEditEntry(entry)) {
        Utils.showToast('You can only edit slots for your assigned subjects.', 'error');
        return;
      }
      const form = document.getElementById('slotForm');
      if (!form) return;
      Utils.clearForm('slotForm');
      populateFormSelects(entry);
      Utils.populateForm('slotForm', {
        id: entry.id,
        day: entry.day || '',
        slot: entry.slot || '',
        course: entry.course || '',
        semester: entry.semester !== undefined && entry.semester !== null ? String(entry.semester) : '',
        subjectCode: entry.subjectCode || '',
        facultyId: isFaculty() ? currentUser.linkedId : (entry.facultyId || ''),
        room: entry.room || ''
      });
      document.getElementById('slotModalTitle').textContent = 'Edit Slot';
      ensureDeleteButton();
      Utils.openModal('slotModal');
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not load the slot'), 'error');
    }
  }

  function ensureDeleteButton() {
    const footer = document.querySelector('#slotModal .modal-footer');
    if (!footer) return;
    let delBtn = document.getElementById('deleteSlotBtn');
    if (!delBtn) {
      delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-secondary';
      delBtn.id = 'deleteSlotBtn';
      delBtn.style.color = 'var(--danger)';
      delBtn.textContent = 'Delete Slot';
      delBtn.addEventListener('click', () => {
        const id = document.querySelector('#slotForm [name="id"]').value;
        if (id) deleteSlot(id);
      });
      footer.insertBefore(delBtn, footer.firstChild);
    }
    delBtn.style.display = 'inline-flex';
  }

  function bindForm() {
    if (formBound) return;
    const form = document.getElementById('slotForm');
    if (!form) return;
    formBound = true;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!canEditRole()) return;
      if (!Utils.validateForm('slotForm')) return;
      const data = Utils.getFormData('slotForm');
      data.room = String(data.room || '').trim();
      data.course = String(data.course || '').trim();
      data.semester = String(data.semester || '').trim();
      if (!data.course || !data.semester) {
        Utils.showToast('Select a course and semester', 'error');
        return;
      }
      if (isFaculty()) {
        if (!mySubjects.includes(data.subjectCode)) {
          Utils.showToast('You can only create slots for your assigned subjects.', 'error');
          return;
        }
        data.facultyId = currentUser.linkedId;
      }
      if (!data.facultyId) {
        Utils.showToast('Select a faculty member', 'error');
        return;
      }

      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        // Clash blocking: room, faculty, and class (course+semester) cannot have two entries at the same day+slot.
        const fresh = await Store.getItems('timetable');
        const editId = data.id || '';
        const roomClash = fresh.find(t => t.id !== editId && t.day === data.day && t.slot === data.slot && String(t.room || '').trim() && String(t.room || '').trim() === String(data.room || '').trim());
        const facultyClash = fresh.find(t => t.id !== editId && t.day === data.day && t.slot === data.slot && t.facultyId === data.facultyId);
        const classClash = fresh.find(t => t.id !== editId && t.day === data.day && t.slot === data.slot && String(t.course || '').trim() === String(data.course || '').trim() && String(t.semester || '').trim() === String(data.semester || '').trim());

        if (roomClash) {
          Utils.showToast(`${data.day} ${data.slot}: Room "${esc(data.room)}" is already booked for ${esc(roomClash.subjectCode || 'a class')}.`, 'error');
          return;
        }
        if (facultyClash) {
          Utils.showToast(`${data.day} ${data.slot}: Faculty is already assigned to ${esc(facultyClash.subjectCode || 'a class')} at this time.`, 'error');
          return;
        }
        if (classClash) {
          Utils.showToast(`${data.day} ${data.slot}: ${esc(data.course)} Semester ${esc(data.semester)} already has a class (${esc(classClash.subjectCode || '—')}) scheduled at this time.`, 'error');
          return;
        }
        if (editId) {
          await Store.updateItem('timetable', editId, data);
          Utils.showToast('Slot updated', 'success');
        } else {
          delete data.id;
          await Store.createItem('timetable', data);
          Utils.showToast('Slot added', 'success');
        }
        Utils.closeModal('slotModal');
        Utils.clearForm('slotForm');
        await renderGrid();
      } catch (err) {
        Utils.showToast(Auth.friendlyError(err, 'Could not save the slot'), 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  async function deleteSlot(id) {
    if (!canEditRole()) return;
    let entry;
    try {
      entry = await Store.getItemById('timetable', id);
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not load the slot'), 'error');
      return;
    }
    if (!entry) return;
    if (!canEditEntry(entry)) {
      Utils.showToast('You can only delete slots for your assigned subjects.', 'error');
      return;
    }
    const ok = await Utils.confirmDialog({
      title: 'Delete timetable slot?',
      message: `${entry.subjectCode || 'This class'} on ${entry.day || '—'} at ${entry.slot || '—'} will be removed from the timetable.`,
      confirmText: 'Delete slot',
      danger: true
    });
    if (!ok) return;
    try {
      await Store.deleteItem('timetable', id);
      Utils.closeModal('slotModal');
      Utils.showToast('Slot removed', 'success');
      await renderGrid();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not delete the slot'), 'error');
    }
  }

  return { init, reload, openAddModal, openAddModalWith, openEditModal, deleteSlot };
})();
