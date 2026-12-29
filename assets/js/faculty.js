/**
 * College ERP — Faculty Module (Firestore, admin only)
 */
const FacultyModule = (() => {
  let allFaculty = [];
  const esc = (v) => Utils.escapeHtml(v);

  async function init() {
    setupSearch();
    await populateSubjectSelect();
    setupForm();
    await refresh();
  }

  function loadingRow() {
    return `<tr><td colspan="6">${Utils.stateHTML({ type: 'loading', title: 'Loading faculty…' })}</td></tr>`;
  }

  function errorRow(message) {
    return `<tr><td colspan="6">${Utils.errorState(message, 'Retry', 'onclick="FacultyModule.reload()"')}</td></tr>`;
  }

  async function refresh() {
    document.getElementById('facultyTableBody').innerHTML = loadingRow();
    try {
      allFaculty = await Store.getItems('faculty');
      applyFilter();
      await populateSubjectSelect();
      // Keep subjects already selected in an open form intact where possible.
    } catch (err) {
      document.getElementById('facultyTableBody').innerHTML = errorRow(Auth.friendlyError(err, 'Could not load faculty.'));
    }
  }

  function reload() { refresh(); }

  function renderRows(faculty) {
    const tbody = document.getElementById('facultyTableBody');
    tbody.innerHTML = faculty.map(f => `
      <tr>
        <td>${esc(f.facultyId || '—')}</td>
        <td><button type="button" class="link-btn" data-id="${esc(f.id)}" onclick="FacultyModule.viewProfile(this.dataset.id)">${esc(f.name || '—')}</button></td>
        <td>${esc(f.department || '—')}</td>
        <td>${esc(f.email || '—')}</td>
        <td>${(Array.isArray(f.subjects) && f.subjects.length)
          ? f.subjects.map(s => `<span class="badge badge-info" style="margin:2px">${esc(s)}</span>`).join(' ')
          : '—'}</td>
        <td>
          <button type="button" class="btn-icon btn-sm" data-id="${esc(f.id)}" onclick="FacultyModule.viewProfile(this.dataset.id)" title="View" aria-label="View ${esc(f.name || 'faculty')}">${Icons.get('eye', 15)}</button>
          <button type="button" class="btn-icon btn-sm" data-id="${esc(f.id)}" onclick="FacultyModule.openEditModal(this.dataset.id)" title="Edit" aria-label="Edit ${esc(f.name || 'faculty')}">${Icons.get('edit', 15)}</button>
          <button type="button" class="btn-icon btn-sm" data-id="${esc(f.id)}" onclick="FacultyModule.confirmDelete(this.dataset.id)" title="Delete" aria-label="Delete ${esc(f.name || 'faculty')}">${Icons.get('trash', 15)}</button>
        </td>
      </tr>
    `).join('') || `<tr><td colspan="6">${Utils.emptyState('No faculty found', 'Add a faculty member to get started.')}</td></tr>`;
  }

  function applyFilter() {
    const input = document.getElementById('searchFaculty');
    const q = (input ? input.value : '').trim().toLowerCase();
    const faculty = q
      ? allFaculty.filter(f => `${f.name || ''} ${f.facultyId || ''} ${f.department || ''} ${f.email || ''}`.toLowerCase().includes(q))
      : allFaculty;
    renderRows(faculty);
  }

  function setupSearch() {
    const input = document.getElementById('searchFaculty');
    if (input) input.addEventListener('input', Utils.debounce(applyFilter, 200));
  }

  async function populateSubjectSelect() {
    const select = document.getElementById('subjectSelect');
    if (!select) return;
    const selected = new Set(Array.from(select.selectedOptions).map(o => o.value));
    try {
      const courses = await Store.getItems('courses');
      select.innerHTML = courses.map(c => `<option value="${esc(c.code)}">${esc(c.code)} — ${esc(c.name)}</option>`).join('');
      Array.from(select.options).forEach(opt => { if (selected.has(opt.value)) opt.selected = true; });
    } catch (err) {
      select.innerHTML = '';
      Utils.showToast(Auth.friendlyError(err, 'Could not load subjects'), 'error');
    }
  }

  function setupForm() {
    if (document.getElementById('adminFacultyPasswordRow')) return;
    const formRow = document.createElement('div');
    formRow.className = 'form-row';
    formRow.id = 'adminFacultyPasswordRow';
    formRow.innerHTML = `
      <div class="form-group">
        <label for="adminFacultyNewPassword">Account Password (for new faculty)</label>
        <input type="password" name="password" id="adminFacultyNewPassword" class="form-control" minlength="6" autocomplete="new-password">
        <div class="form-error"></div>
      </div>
      <div></div>
    `;
    const form = document.getElementById('facultyForm');
    form.insertBefore(formRow, form.querySelector('.modal-footer'));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!Utils.validateForm('facultyForm')) return;
      const data = Utils.getFormData('facultyForm');
      const password = data.password || '';
      delete data.password;
      const editingId = data.id;
      delete data.id;
      const subjectSelect = document.getElementById('subjectSelect');
      data.subjects = Array.from(subjectSelect.selectedOptions).map(o => o.value);

      const btn = document.querySelector('#facultyForm button[type="submit"]');
      try {
        btn.disabled = true;
        data.name = String(data.name || '').trim();
        data.facultyId = Auth.normalizeLoginId(data.facultyId);
        data.phone = Utils.normalizePhone(data.phone);
        if (!data.phone || !Utils.isValidPhone(data.phone)) {
          const phoneEl = document.querySelector('#facultyForm [name="phone"]');
          Utils.setFieldError(phoneEl, 'Enter a valid 10-digit Indian mobile number');
          return;
        }
        if (!data.subjects.length) throw new Error('Assign at least one subject.');

        if (editingId) {
          const old = await Store.getItemById('faculty', editingId);
          if (!old) throw new Error('Faculty record no longer exists.');
          data.email = old.email || data.email;
          const oldKey = Auth.normalizeLoginId(old.facultyId);
          const newKey = Auth.normalizeLoginId(data.facultyId);
          if (newKey && oldKey && newKey !== oldKey && await Auth.loginIdExists(newKey)) {
            throw new Error(`The Faculty ID ${newKey} is already in use.`);
          }
          data.linkedId = old.linkedId || editingId;
          await Store.updateItem('faculty', editingId, data);
          await Auth.syncLinkedProfile(editingId, { name: data.name, department: data.department });
          if (oldKey && newKey && oldKey !== newKey) {
            await Auth.moveLoginId(oldKey, newKey, { name: data.name, email: data.email });
          } else if (newKey) {
            await Auth.moveLoginId(newKey, newKey, { name: data.name, email: data.email });
          }
          Utils.showToast('Faculty updated', 'success');
        } else {
          if (!password || password.length < 6) {
            Utils.setFieldError(document.getElementById('adminFacultyNewPassword'), 'Password must be at least 6 characters');
            return;
          }
          if (await Auth.loginIdExists(data.facultyId)) {
            throw new Error(`The Faculty ID ${data.facultyId} is already in use.`);
          }
          await Auth.adminCreateAccount(data.email, password, {
            name: data.name,
            role: 'faculty',
            loginId: data.facultyId,
            record: data,
            profile: { department: data.department }
          });
          Utils.showToast('Faculty created successfully', 'success');
        }
        Utils.closeModal('facultyModal');
        Utils.clearForm('facultyForm');
        await refresh();
      } catch (err) {
        Utils.showToast(Auth.friendlyError(err, err.message || 'Error saving faculty'), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function openAddModal() {
    document.getElementById('facultyModalTitle').textContent = 'Add Faculty';
    Utils.clearForm('facultyForm');
    const email = document.querySelector('#facultyForm [name="email"]');
    if (email) email.readOnly = false;
    Array.from(document.getElementById('subjectSelect').options).forEach(opt => { opt.selected = false; });
    document.getElementById('adminFacultyPasswordRow').style.display = 'grid';
    document.getElementById('adminFacultyNewPassword').required = true;
    Utils.openModal('facultyModal');
  }

  async function openEditModal(id) {
    try {
      const fac = await Store.getItemById('faculty', id);
      if (!fac) { Utils.showToast('Faculty member not found', 'error'); return; }
      document.getElementById('facultyModalTitle').textContent = 'Edit Faculty';
      Utils.populateForm('facultyForm', { ...fac, password: '' });
      const email = document.querySelector('#facultyForm [name="email"]');
      if (email) { email.readOnly = true; email.title = 'Email is tied to the sign-in account'; }
      const select = document.getElementById('subjectSelect');
      const assigned = Array.isArray(fac.subjects) ? fac.subjects : [];
      Array.from(select.options).forEach(opt => { opt.selected = assigned.includes(opt.value); });
      document.getElementById('adminFacultyPasswordRow').style.display = 'none';
      document.getElementById('adminFacultyNewPassword').required = false;
      Utils.openModal('facultyModal');
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not load faculty member'), 'error');
    }
  }

  async function confirmDelete(id) {
    let fac;
    try {
      fac = await Store.getItemById('faculty', id);
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not load faculty member'), 'error');
      return;
    }
    if (!fac) return;
    const ok = await Utils.confirmDialog({
      title: 'Delete faculty member?',
      message: `${fac.name || 'This faculty member'} (${fac.facultyId || '—'}) will be removed and their sign-in account will be disabled. This cannot be undone.`,
      confirmText: 'Delete faculty',
      danger: true
    });
    if (!ok) return;
    try {
      await Auth.disableLinkedAccount(id);
      await Store.deleteItem('faculty', id);
      if (fac.facultyId) {
        try { await Store.deleteItem('loginIds', Auth.normalizeLoginId(fac.facultyId)); } catch (_) {}
      }
      Utils.showToast('Faculty deleted and account disabled', 'success');
      await refresh();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not delete faculty member'), 'error');
    }
  }

  async function viewProfile(id) {
    const content = document.getElementById('facProfileContent');
    content.innerHTML = Utils.stateHTML({ type: 'loading', title: 'Loading profile…' });
    Utils.openModal('facProfileModal');
    try {
      const fac = await Store.getItemById('faculty', id);
      if (!fac) { content.innerHTML = Utils.stateHTML({ type: 'error', title: 'Faculty member not found' }); return; }
      const subjects = Array.isArray(fac.subjects) ? fac.subjects : [];
      content.innerHTML = `
        <div class="stats-grid" style="margin-bottom:16px">
          <div class="stat-card">
            <div class="stat-icon purple">${Icons.get('faculty', 20)}</div>
            <div class="stat-info"><h4>${esc(fac.facultyId || '—')}</h4><p>Faculty ID</p></div>
          </div>
          <div class="stat-card">
            <div class="stat-icon blue">${Icons.get('courses', 20)}</div>
            <div class="stat-info"><h4>${subjects.length}</h4><p>Subjects</p></div>
          </div>
          <div class="stat-card">
            <div class="stat-icon green">${Icons.get('faculty', 20)}</div>
            <div class="stat-info"><h4>${esc(fac.department || '—')}</h4><p>Dept</p></div>
          </div>
        </div>
        <table style="width:100%;font-size:0.85rem;margin-bottom:16px">
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Name</td><td style="padding:6px 0;font-weight:500">${esc(fac.name || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Email</td><td style="padding:6px 0">${esc(fac.email || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Phone</td><td style="padding:6px 0">${fac.phone ? esc(Utils.formatPhone(fac.phone)) : '—'}</td></tr>
          <tr><td style="padding:6px 0;color:var(--text-secondary)">Gender</td><td style="padding:6px 0">${esc(fac.gender || '—')}</td></tr>
        </table>
        <h4 style="margin-bottom:8px">Assigned Subjects</h4>
        <div class="tag-container" style="display:flex;flex-wrap:wrap;gap:8px">
          ${subjects.map(s => `<span class="badge badge-info">${esc(s)}</span>`).join('') || '<span class="small muted">No subjects assigned</span>'}
        </div>
      `;
    } catch (err) {
      content.innerHTML = Utils.stateHTML({
        type: 'error', title: 'Could not load profile',
        message: Auth.friendlyError(err, 'Please try again.')
      });
    }
  }

  async function exportCSV() {
    try {
      const faculty = await Store.getItems('faculty');
      const rows = faculty.map(f => ({
        'Faculty ID': f.facultyId || '',
        'Name': f.name || '',
        'Department': f.department || '',
        'Email': f.email || '',
        'Phone': f.phone ? Utils.formatPhone(f.phone) : '',
        'Gender': f.gender || '',
        'Subjects': (Array.isArray(f.subjects) ? f.subjects : []).join('; ')
      }));
      Utils.exportToCSV(rows, 'faculty.csv');
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not export faculty'), 'error');
    }
  }

  return { init, reload, openAddModal, openEditModal, confirmDelete, viewProfile, exportCSV };
})();
