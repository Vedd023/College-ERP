/**
 * College ERP — Courses Module (Firestore)
 * Admin: add/edit/delete courses. Faculty/Student: read-only catalogue.
 */
const CoursesModule = (() => {
  let currentUser = null;
  let allCourses = [];
  let allFaculty = [];
  const esc = (v) => Utils.escapeHtml(v);

  async function init(user) {
    currentUser = user;
    if (user.role !== 'admin') {
      const actions = document.getElementById('courseActions');
      if (actions) actions.classList.add('hidden');
    }
    setupSearch();
    if (user.role === 'admin') setupForm();
    await refresh();
  }

  function setTableMessage(html) {
    document.getElementById('coursesTableBody').innerHTML = html;
  }

  function loadingRow() {
    return `<tr><td colspan="7">${Utils.stateHTML({ type: 'loading', title: 'Loading courses…' })}</td></tr>`;
  }

  function errorRow(message) {
    return `<tr><td colspan="7">${Utils.errorState(message, 'Retry', 'onclick="CoursesModule.reload()"')}</td></tr>`;
  }

  async function refresh() {
    setTableMessage(loadingRow());
    try {
      [allCourses, allFaculty] = await Promise.all([
        Store.getItems('courses'),
        Store.getItems('faculty')
      ]);
      populateFacultySelect();
      applyFilter();
    } catch (err) {
      setTableMessage(errorRow(Auth.friendlyError(err, 'Could not load courses.')));
    }
  }

  function reload() { refresh(); }

  function renderRows(courses) {
    const isAdmin = currentUser.role === 'admin';
    setTableMessage(courses.map(c => {
      const fac = allFaculty.find(f => f.id === c.facultyId);
      return `<tr>
        <td><span class="badge badge-neutral">${esc(c.code || '—')}</span></td>
        <td>${esc(c.name || '—')}</td>
        <td>${esc(c.credits ?? '—')}</td>
        <td>${esc(c.semester ?? '—')}</td>
        <td>${esc(c.department || '—')}</td>
        <td>${fac ? esc(fac.name) : '—'}</td>
        <td>${isAdmin ? `
          <button type="button" class="btn-icon btn-sm" data-id="${esc(c.id)}" onclick="CoursesModule.openEditModal(this.dataset.id)" title="Edit" aria-label="Edit ${esc(c.name || 'course')}">${Icons.get('edit', 15)}</button>
          <button type="button" class="btn-icon btn-sm" data-id="${esc(c.id)}" onclick="CoursesModule.deleteCourse(this.dataset.id)" title="Delete" aria-label="Delete ${esc(c.name || 'course')}">${Icons.get('trash', 15)}</button>
        ` : '—'}</td>
      </tr>`;
    }).join('') || `<tr><td colspan="7">${Utils.emptyState('No courses found', 'Try a different search or add a course.')}</td></tr>`);
  }

  function applyFilter() {
    const input = document.getElementById('searchCourses');
    const q = (input ? input.value : '').trim().toLowerCase();
    const courses = q
      ? allCourses.filter(c => `${c.name || ''} ${c.code || ''} ${c.department || ''}`.toLowerCase().includes(q))
      : allCourses;
    renderRows(courses);
  }

  function setupSearch() {
    const input = document.getElementById('searchCourses');
    if (input) input.addEventListener('input', Utils.debounce(applyFilter, 200));
  }

  function populateFacultySelect() {
    const select = document.getElementById('courseFacultySelect');
    if (!select) return;
    const previous = select.value;
    select.innerHTML = '<option value="">None</option>' +
      allFaculty.map(f => `<option value="${esc(f.id)}">${esc(f.name || f.facultyId || 'Faculty')}</option>`).join('');
    if (previous && allFaculty.some(f => f.id === previous)) select.value = previous;
  }

  function setupForm() {
    const form = document.getElementById('courseForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!Utils.validateForm('courseForm')) return;
      const data = Utils.getFormData('courseForm');
      const editingId = data.id;
      delete data.id;
      data.code = Auth.normalizeLoginId(data.code);
      data.name = String(data.name || '').trim();
      data.credits = parseInt(data.credits, 10) || 0;
      data.semester = String(data.semester || '');

      const btn = document.querySelector('#courseForm button[type="submit"]');
      try {
        btn.disabled = true;
        const duplicate = allCourses.find(c => Auth.normalizeLoginId(c.code) === data.code && c.id !== editingId);
        if (duplicate) throw new Error(`Course code ${data.code} already exists.`);
        if (editingId) {
          await Store.updateItem('courses', editingId, data);
          Utils.showToast('Course updated', 'success');
        } else {
          await Store.createItem('courses', data);
          Utils.showToast('Course added', 'success');
        }
        Utils.closeModal('courseModal');
        Utils.clearForm('courseForm');
        await refresh();
      } catch (err) {
        Utils.showToast(Auth.friendlyError(err, err.message || 'Error saving course'), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function openAddModal() {
    if (currentUser.role !== 'admin') return;
    document.getElementById('courseModalTitle').textContent = 'Add Course';
    Utils.clearForm('courseForm');
    populateFacultySelect();
    Utils.openModal('courseModal');
  }

  async function openEditModal(id) {
    if (currentUser.role !== 'admin') return;
    try {
      const course = await Store.getItemById('courses', id);
      if (!course) { Utils.showToast('Course not found', 'error'); return; }
      document.getElementById('courseModalTitle').textContent = 'Edit Course';
      populateFacultySelect();
      Utils.populateForm('courseForm', course);
      Utils.openModal('courseModal');
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not load course'), 'error');
    }
  }

  async function deleteCourse(id) {
    if (currentUser.role !== 'admin') return;
    const course = allCourses.find(c => c.id === id);
    const ok = await Utils.confirmDialog({
      title: 'Delete course?',
      message: course
        ? `${course.code || ''} — ${course.name || 'This course'} will be removed from the catalogue. Existing attendance/grades records are kept.`
        : 'This course will be removed from the catalogue.',
      confirmText: 'Delete course',
      danger: true
    });
    if (!ok) return;
    try {
      await Store.deleteItem('courses', id);
      Utils.showToast('Course deleted', 'success');
      await refresh();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not delete course'), 'error');
    }
  }

  return { init, reload, openAddModal, openEditModal, deleteCourse };
})();
