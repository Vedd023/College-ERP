/**
 * College ERP — Fees Module (Firestore)
 * Admin: full manage + CSV export. Student: read-only own fees.
 * Faculty are not granted access to fee records.
 */
const FeesModule = (() => {
  let currentUser = null;
  let allFees = [];
  let allStudents = [];
  let studentMap = new Map();
  let eventsBound = false;

  const esc = (v) => Utils.escapeHtml(v);
  const isAdmin = () => currentUser && currentUser.role === 'admin';
  const isStudent = () => currentUser && currentUser.role === 'student';

  function derivedStatus(f) {
    const total = Number(f.totalAmount) || 0;
    const paid = Number(f.paidAmount) || 0;
    if (paid >= total && total > 0) return 'paid';
    if (paid > 0) return 'partial';
    return 'unpaid';
  }

  function statusBadge(status) {
    const s = String(status || derivedStatus({}) || 'unpaid');
    const tone = s === 'paid' ? 'success' : s === 'partial' ? 'warning' : 'danger';
    return `<span class="badge badge-${tone}">${esc(s)}</span>`;
  }

  function loadingRow() {
    return `<tr><td colspan="9">${Utils.stateHTML({ type: 'loading', title: 'Loading fee records…' })}</td></tr>`;
  }

  function errorRow(err) {
    return `<tr><td colspan="9">${Utils.errorState(
      Auth.friendlyError(err, 'Could not load fee records.'),
      'Retry',
      'onclick="FeesModule.reload()"'
    )}</td></tr>`;
  }

  function emptyRow(title, message) {
    return `<tr><td colspan="9">${Utils.emptyState(title, message)}</td></tr>`;
  }

  function setupToolbar() {
    const actions = document.getElementById('feeActions');
    if (actions) actions.classList.toggle('hidden', !isAdmin());
    const search = document.getElementById('searchFees');
    const toolbarLeft = search ? search.closest('.toolbar-left') : null;
    if (search) {
      search.value = '';
      search.placeholder = isAdmin() ? 'Search by student name or ID...' : 'Search your fees...';
    }
    if (toolbarLeft) toolbarLeft.classList.toggle('hidden', !(isAdmin() || isStudent()));
  }

  async function init(user) {
    currentUser = user;
    setupToolbar();
    bindEvents();
    await refresh();
  }

  function reload() {
    if (currentUser) init(currentUser);
    else refresh();
  }

  async function refresh() {
    const tbody = document.getElementById('feesTableBody');
    const stats = document.getElementById('feeStats');
    if (stats) stats.innerHTML = '';
    if (!tbody) return;

    if (isAdmin()) {
      tbody.innerHTML = loadingRow();
      try {
        const [fees, students] = await Promise.all([
          Store.getItems('fees'),
          Store.getItems('students')
        ]);
        allFees = fees;
        allStudents = students.slice().sort((a, b) => String(a.studentId || '').localeCompare(String(b.studentId || '')));
        studentMap = new Map(allStudents.map(s => [s.id, s]));
        populateStudentSelect();
        renderStats(allFees);
        renderAdminRows();
      } catch (err) {
        if (stats) stats.innerHTML = '';
        tbody.innerHTML = errorRow(err);
      }
      return;
    }

    if (isStudent()) {
      tbody.innerHTML = loadingRow();
      try {
        const fees = await Store.queryWhere('fees', 'studentId', '==', currentUser.linkedId);
        allFees = fees;
        renderStats(allFees);
        renderStudentRows();
      } catch (err) {
        if (stats) stats.innerHTML = '';
        tbody.innerHTML = errorRow(err);
      }
      return;
    }

    if (stats) stats.innerHTML = '';
    tbody.innerHTML = emptyRow('Fees unavailable', 'Fee records are managed by the administration.');
  }

  function renderStats(fees) {
    const stats = document.getElementById('feeStats');
    if (!stats) return;
    const totalExpected = fees.reduce((sum, f) => sum + (Number(f.totalAmount) || 0), 0);
    const totalCollected = fees.reduce((sum, f) => sum + (Number(f.paidAmount) || 0), 0);
    const outstanding = Math.max(totalExpected - totalCollected, 0);
    const unpaidCount = fees.filter(f => derivedStatus(f) !== 'paid').length;
    stats.innerHTML = `
      <div class="stats-grid mb-2">
        <div class="stat-card">
          <div class="stat-icon blue">${Icons.get('fees', 20)}</div>
          <div class="stat-info"><h4>${esc(Utils.formatCurrency(totalExpected))}</h4><p>Total Expected</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${Icons.get('check-circle', 20)}</div>
          <div class="stat-info"><h4>${esc(Utils.formatCurrency(totalCollected))}</h4><p>Total Collected</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon red">${Icons.get('alert', 20)}</div>
          <div class="stat-info"><h4>${esc(Utils.formatCurrency(outstanding))}</h4><p>Outstanding (${unpaidCount} unpaid/partial)</p></div>
        </div>
      </div>
    `;
  }

  function populateStudentSelect() {
    const select = document.getElementById('feeStudentSelect');
    if (!select) return;
    select.innerHTML = '<option value="">Select Student</option>' +
      allStudents.map(s => `<option value="${esc(s.id)}">${esc(s.studentId || '—')} — ${esc(s.name || 'Student')}</option>`).join('');
  }

  function getSearchQuery() {
    const searchEl = document.getElementById('searchFees');
    return (searchEl ? searchEl.value : '').trim().toLowerCase();
  }

  function renderAdminRows() {
    const tbody = document.getElementById('feesTableBody');
    if (!tbody) return;
    if (!allFees.length) {
      tbody.innerHTML = emptyRow('No fee records found', 'Add a fee record to get started.');
      return;
    }
    const q = getSearchQuery();
    const fees = q
      ? allFees.filter(f => {
          const s = studentMap.get(f.studentId);
          const hay = `${s ? s.name || '' : ''} ${s ? s.studentId || '' : ''} ${f.semester || ''} ${derivedStatus(f)} ${f.studentId || ''}`.toLowerCase();
          return hay.includes(q);
        })
      : allFees;

    if (!fees.length) {
      tbody.innerHTML = emptyRow('No fee records found', 'Try a different search term.');
      return;
    }

    tbody.innerHTML = fees.map(f => {
      const s = studentMap.get(f.studentId);
      const total = Number(f.totalAmount) || 0;
      const paid = Number(f.paidAmount) || 0;
      const balance = Math.max(total - paid, 0);
      const status = derivedStatus(f);
      return `
        <tr>
          <td>${esc(s ? (s.name || '—') : 'Unknown student')}</td>
          <td>${esc(s ? (s.studentId || '—') : (f.studentId || '—'))}</td>
          <td>${esc(f.semester ?? '—')}</td>
          <td>${f.dueDate ? esc(Utils.formatDate(f.dueDate)) : '—'}</td>
          <td>${esc(Utils.formatCurrency(total))}</td>
          <td>${esc(Utils.formatCurrency(paid))}</td>
          <td style="color:${balance > 0 ? 'var(--danger)' : 'inherit'}">${esc(Utils.formatCurrency(balance))}</td>
          <td>${statusBadge(status)}</td>
          <td>
            <button type="button" class="btn-icon btn-sm" data-id="${esc(f.id)}" onclick="FeesModule.openEditModal(this.dataset.id)" title="Edit" aria-label="Edit fee for ${esc(s ? s.name || 'student' : 'student')}">${Icons.get('edit', 15)}</button>
            <button type="button" class="btn-icon btn-sm" data-id="${esc(f.id)}" onclick="FeesModule.deleteFee(this.dataset.id)" title="Delete" aria-label="Delete fee for ${esc(s ? s.name || 'student' : 'student')}">${Icons.get('trash', 15)}</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderStudentRows() {
    const tbody = document.getElementById('feesTableBody');
    if (!tbody) return;
    if (!allFees.length) {
      tbody.innerHTML = emptyRow('No fee records found', 'Your fee details will appear here once the administration adds them.');
      return;
    }
    const q = getSearchQuery();
    const fees = q
      ? allFees.filter(f => `${f.semester || ''} ${derivedStatus(f)} ${f.dueDate || ''} ${f.totalAmount || ''} ${f.paidAmount || ''}`.toLowerCase().includes(q))
      : allFees;
    if (!fees.length) {
      tbody.innerHTML = emptyRow('No fee records found', 'No fees match your search.');
      return;
    }
    const loginId = (currentUser.student && currentUser.student.studentId) || currentUser.studentIdLabel || '—';
    tbody.innerHTML = fees.map(f => {
      const total = Number(f.totalAmount) || 0;
      const paid = Number(f.paidAmount) || 0;
      const balance = Math.max(total - paid, 0);
      return `
        <tr>
          <td>${esc(currentUser.name || '—')}</td>
          <td>${esc(loginId)}</td>
          <td>${esc(f.semester ?? '—')}</td>
          <td>${f.dueDate ? esc(Utils.formatDate(f.dueDate)) : '—'}</td>
          <td>${esc(Utils.formatCurrency(total))}</td>
          <td>${esc(Utils.formatCurrency(paid))}</td>
          <td style="color:${balance > 0 ? 'var(--danger)' : 'inherit'}">${esc(Utils.formatCurrency(balance))}</td>
          <td>${statusBadge(derivedStatus(f))}</td>
          <td>—</td>
        </tr>
      `;
    }).join('');
  }

  function applySearch() {
    if (isAdmin()) renderAdminRows();
    else if (isStudent()) renderStudentRows();
  }

  function bindEvents() {
    if (eventsBound) return;
    const searchEl = document.getElementById('searchFees');
    if (searchEl) searchEl.addEventListener('input', Utils.debounce(applySearch, 150));

    const form = document.getElementById('feeForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!isAdmin()) return;
        if (!Utils.validateForm('feeForm')) return;
        const data = Utils.getFormData('feeForm');
        const totalEl = document.getElementById('feeTotalAmount');
        const paidEl = document.getElementById('feePaidAmount');
        const totalAmount = Number(data.totalAmount);
        const paidAmount = Number(data.paidAmount);
        let valid = true;
        if (!Number.isFinite(totalAmount) || totalAmount <= 0 || !Number.isInteger(totalAmount)) {
          Utils.setFieldError(totalEl, 'Enter a whole amount greater than 0');
          valid = false;
        } else Utils.setFieldError(totalEl, '');
        if (!Number.isFinite(paidAmount) || paidAmount < 0 || !Number.isInteger(paidAmount)) {
          Utils.setFieldError(paidEl, 'Enter a whole amount of 0 or more');
          valid = false;
        } else if (valid && paidAmount > totalAmount) {
          Utils.setFieldError(paidEl, 'Amount paid cannot exceed the total amount');
          valid = false;
        } else Utils.setFieldError(paidEl, '');
        const studentId = String(data.studentId || '').trim();
        if (!studentId) {
          Utils.showToast('Select a student', 'error');
          valid = false;
        }
        const dueDate = String(data.dueDate || '').trim();
        if (!dueDate) { Utils.showToast('Select a due date', 'error'); valid = false; }
        const semester = String(data.semester || '').trim();
        if (!semester) { Utils.showToast('Select a semester', 'error'); valid = false; }
        if (!valid) return;

        const status = paidAmount >= totalAmount ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
        const payload = { studentId, totalAmount, paidAmount, semester, dueDate, status };
        const btn = document.getElementById('saveFeeBtn');
        if (btn) btn.disabled = true;
        try {
          if (data.id) {
            await Store.updateItem('fees', data.id, payload);
            Utils.showToast('Fee record updated', 'success');
          } else {
            await Store.createItem('fees', payload);
            Utils.showToast('Fee record added', 'success');
          }
          Utils.closeModal('feeModal');
          Utils.clearForm('feeForm');
          await refresh();
        } catch (err) {
          Utils.showToast(Auth.friendlyError(err, 'Could not save the fee record'), 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }
    eventsBound = true;
  }

  function openAddModal() {
    if (!isAdmin()) return;
    if (!allStudents.length) {
      // Still allow opening; the select shows no students and the admin is told to add students.
      Utils.showToast('Add students before creating fee records', 'warning');
    }
    Utils.clearForm('feeForm');
    populateStudentSelect();
    document.getElementById('feeModalTitle').textContent = 'Add Fee Record';
    Utils.openModal('feeModal');
  }

  function openEditModal(id) {
    if (!isAdmin()) return;
    const fee = allFees.find(f => f.id === id);
    if (!fee) {
      Utils.showToast('Fee record not found', 'error');
      return;
    }
    Utils.clearForm('feeForm');
    populateStudentSelect();
    const select = document.getElementById('feeStudentSelect');
    if (select && fee.studentId && !Array.from(select.options).some(o => o.value === fee.studentId)) {
      const opt = document.createElement('option');
      opt.value = fee.studentId;
      opt.textContent = `${fee.studentId} — Unknown student`;
      select.appendChild(opt);
    }
    Utils.populateForm('feeForm', {
      id: fee.id,
      studentId: fee.studentId || '',
      totalAmount: fee.totalAmount ?? '',
      paidAmount: fee.paidAmount ?? '',
      semester: fee.semester !== undefined && fee.semester !== null ? String(fee.semester) : '',
      dueDate: fee.dueDate || ''
    });
    document.getElementById('feeModalTitle').textContent = 'Edit Fee Record';
    Utils.openModal('feeModal');
  }

  async function deleteFee(id) {
    if (!isAdmin()) return;
    const fee = allFees.find(f => f.id === id);
    if (!fee) return;
    const s = studentMap.get(fee.studentId);
    const ok = await Utils.confirmDialog({
      title: 'Delete fee record?',
      message: `The ${fee.semester ? 'Semester ' + fee.semester + ' ' : ''}fee record for ${s ? (s.name || 'this student') : 'this student'} (${esc(Utils.formatCurrency(fee.totalAmount || 0))}) will be permanently deleted.`,
      confirmText: 'Delete record',
      danger: true
    });
    if (!ok) return;
    try {
      await Store.deleteItem('fees', id);
      Utils.showToast('Fee record deleted', 'success');
      await refresh();
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not delete the fee record'), 'error');
    }
  }

  async function exportCSV() {
    if (!isAdmin()) return;
    try {
      const rows = allFees.map(f => {
        const s = studentMap.get(f.studentId);
        const total = Number(f.totalAmount) || 0;
        const paid = Number(f.paidAmount) || 0;
        return {
          'Student ID': s ? (s.studentId || '') : (f.studentId || ''),
          'Student Name': s ? (s.name || '') : '',
          'Semester': f.semester ?? '',
          'Due Date': f.dueDate ? Utils.formatDate(f.dueDate) : '',
          'Expected': Utils.formatCurrency(total),
          'Collected': Utils.formatCurrency(paid),
          'Balance': Utils.formatCurrency(Math.max(total - paid, 0)),
          'Status': derivedStatus(f)
        };
      }).sort((a, b) => String(a['Student ID']).localeCompare(String(b['Student ID'])));
      Utils.exportToCSV(rows, 'fees.csv');
    } catch (err) {
      Utils.showToast(Auth.friendlyError(err, 'Could not export fee records'), 'error');
    }
  }

  return { init, reload, openAddModal, openEditModal, deleteFee, exportCSV };
})();
