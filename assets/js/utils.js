/**
 * EduNexus ERP — Shared utilities
 * Formatting (INR, IST dates, phone), safe HTML/URLs, toasts, modals,
 * styled confirm dialogs, CSV export, theme, forms and states.
 */
const Utils = (() => {
  const IST_TZ = 'Asia/Kolkata';
  const THEME_KEY = 'erp_theme';
  const _inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  const _num = new Intl.NumberFormat('en-IN');

  /* ---------------- Core helpers ---------------- */
  function debounce(fn, ms = 300) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(null, args), ms);
    };
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function escapeAttr(value) { return escapeHtml(value); }

  /** Only https:// links are allowed. Returns '' for anything else. */
  function safeUrl(value) {
    if (!value) return '';
    try {
      const u = new URL(String(value).trim());
      if (u.protocol !== 'https:' || !u.hostname) return '';
      return u.href.replace(/"/g, '%22').replace(/'/g, '%27');
    } catch (_) { return ''; }
  }

  function initials(name, fallback = 'U') {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return fallback;
    return parts.slice(0, 2).map(p => p[0]).join('').toUpperCase();
  }

  /* ---------------- Indian formatting ---------------- */
  function formatCurrency(amount) {
    const n = Number(amount);
    return _inr.format(Number.isFinite(n) ? n : 0);
  }

  function formatNumber(value) {
    const n = Number(value);
    return _num.format(Number.isFinite(n) ? n : 0);
  }

  function toDate(value) {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    if (typeof value === 'object' && typeof value.toDate === 'function') {
      try { return value.toDate(); } catch (_) { return null; }
    }
    if (typeof value === 'number') { const d = new Date(value); return isNaN(d.getTime()) ? null : d; }
    const s = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const d = new Date(s + 'T00:00:00+05:30');
      return isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  function _parts(date) {
    const d = toDate(date);
    if (!d) return null;
    const p = {};
    new Intl.DateTimeFormat('en-GB', {
      timeZone: IST_TZ, day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true
    }).formatToParts(d).forEach(x => { p[x.type] = x.value; });
    return {
      day: p.day, month: p.month, year: p.year, hour: p.hour, minute: p.minute,
      dayPeriod: (p.dayPeriod || '').toUpperCase(), date: `${p.day} ${p.month} ${p.year}`,
      time: `${p.hour}:${p.minute} ${(p.dayPeriod || '').toUpperCase()}`
    };
  }

  /** Date-only strings are treated as IST calendar dates. */
  function formatDate(value) {
    const p = _parts(value);
    return p ? p.date : '—';
  }

  function formatDateTime(value) {
    const p = _parts(value);
    return p ? `${p.date}, ${p.time}` : '—';
  }

  /** Normalise free-text or Date times into 12-hour AM/PM. */
  function formatTime(value) {
    if (!value) return '—';
    const s = String(value).trim();
    let m = s.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
    if (m) return `${m[1].padStart(2, '0')}:${m[2]} ${m[3].toUpperCase()}`;
    m = s.match(/^(\d{1,2}):(\d{2})$/);
    if (m) {
      let h = parseInt(m[1], 10);
      const suffix = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      return `${String(h).padStart(2, '0')}:${m[2]} ${suffix}`;
    }
    const p = _parts(value);
    return p ? p.time : s;
  }

  /** Today's date in Asia/Kolkata as YYYY-MM-DD. */
  function today() {
    const p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: IST_TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
    return `${p.year}-${p.month}-${p.day}`;
  }

  /** Indian phone helpers: +91 followed by a 10-digit mobile number. */
  function normalizePhone(value) {
    let d = String(value || '').replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return d.slice(0, 10);
  }
  function isValidPhone(value) { return /^[6-9]\d{9}$/.test(normalizePhone(value)); }
  function formatPhone(value) {
    const d = normalizePhone(value);
    return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : (value || '—');
  }

  /* ---------------- Toast notifications ---------------- */
  function _ensureToastContainer() {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      container.setAttribute('aria-live', 'polite');
      container.setAttribute('aria-atomic', 'false');
      document.body.appendChild(container);
    }
    return container;
  }

  function showToast(message, type = 'info', title = '') {
    if (!['success', 'error', 'info', 'warning'].includes(type)) type = 'info';
    const container = _ensureToastContainer();
    const toast = document.createElement('div');
    toast.className = `toast toast-${type} ${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    const iconName = { success: 'check-circle', error: 'alert', info: 'info', warning: 'alert' }[type];
    const iconWrap = document.createElement('span');
    iconWrap.className = 'toast-icon';
    iconWrap.innerHTML = typeof Icons !== 'undefined' ? Icons.get(iconName, 18) : '';
    const content = document.createElement('div');
    content.className = 'toast-content';
    if (title) {
      const strong = document.createElement('strong');
      strong.textContent = title;
      content.appendChild(strong);
    }
    const text = document.createElement('span');
    text.textContent = String(message ?? '');
    content.appendChild(text);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'toast-close';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.innerHTML = typeof Icons !== 'undefined' ? Icons.get('close', 14) : '&times;';
    close.addEventListener('click', () => _dismissToast(toast));
    toast.append(iconWrap, content, close);
    container.appendChild(toast);
    setTimeout(() => _dismissToast(toast), 4200);
  }

  function _dismissToast(toast) {
    if (!toast || !toast.parentNode) return;
    toast.classList.add('toast-leaving');
    setTimeout(() => toast.remove(), 180);
  }

  /* ---------------- Modals (legacy overlay compatibility) ---------------- */
  let _lastFocus = null;

  function _focusables(root) {
    return Array.from(root.querySelectorAll(
      'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
    )).filter(el => el.offsetParent !== null || el === document.activeElement);
  }

  function openModal(id) {
    const el = typeof id === 'string' ? document.getElementById(id) : id;
    if (!el) return;
    _lastFocus = document.activeElement;
    el.classList.add('active');
    el.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    const dialog = el.querySelector('.modal') || el;
    if (!dialog.hasAttribute('role')) dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    setTimeout(() => {
      const target = _focusables(dialog)[0] || dialog;
      if (target && target.focus) target.focus({ preventScroll: true });
    }, 30);
  }

  function closeModal(id) {
    const el = typeof id === 'string' ? document.getElementById(id) : id;
    if (!el) return;
    el.classList.remove('active');
    el.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal-overlay.active, .confirm-overlay')) document.body.classList.remove('modal-open');
    // reset custom selects inside legacy forms
    el.querySelectorAll('select[multiple]').forEach(s => s.size = 4);
    if (_lastFocus && _lastFocus.focus) { try { _lastFocus.focus({ preventScroll: true }); } catch (_) {} }
    _lastFocus = null;
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-overlay.active').forEach(m => closeModal(m));
  }

  let _modalGlobalsBound = false;
  function _bindModalGlobals() {
    if (_modalGlobalsBound) return;
    _modalGlobalsBound = true;
    document.addEventListener('click', (e) => {
      const overlay = e.target.closest && e.target.closest('.modal-overlay');
      if (overlay && e.target === overlay && overlay.classList.contains('active')) closeModal(overlay);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const open = Array.from(document.querySelectorAll('.modal-overlay.active'));
        if (open.length) { e.preventDefault(); closeModal(open[open.length - 1]); }
        return;
      }
      if (e.key === 'Tab') {
        const open = document.querySelector('.modal-overlay.active .modal');
        if (!open) return;
        const items = _focusables(open);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  /* ---------------- Styled confirmation dialog ---------------- */
  function confirmDialog(options = {}) {
    const opts = typeof options === 'string' ? { message: options } : options;
    const {
      title = 'Please confirm', message = '', confirmText = 'Confirm',
      cancelText = 'Cancel', danger = false, icon = danger ? 'alert' : 'info'
    } = opts;

    return new Promise((resolve) => {
      const previous = document.activeElement;
      const overlay = document.createElement('div');
      overlay.className = 'confirm-overlay';
      overlay.innerHTML = `
        <div class="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmMsg">
          <div class="confirm-icon ${danger ? 'danger' : ''}">${typeof Icons !== 'undefined' ? Icons.get(icon, 22) : ''}</div>
          <h3 id="confirmTitle"></h3>
          <p id="confirmMsg"></p>
          <div class="confirm-actions">
            <button type="button" class="btn btn-secondary" data-confirm="cancel"></button>
            <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm="ok"></button>
          </div>
        </div>`;
      overlay.querySelector('#confirmTitle').textContent = title;
      overlay.querySelector('#confirmMsg').textContent = message;
      overlay.querySelector('[data-confirm="cancel"]').textContent = cancelText;
      overlay.querySelector('[data-confirm="ok"]').textContent = confirmText;
      const previousOverflow = document.body.classList.contains('modal-open');
      document.body.appendChild(overlay);
      document.body.classList.add('modal-open');

      const dialog = overlay.querySelector('.confirm-dialog');
      const finish = (value) => {
        document.removeEventListener('keydown', onKey, true);
        overlay.remove();
        if (!previousOverflow && !document.querySelector('.modal-overlay.active')) document.body.classList.remove('modal-open');
        if (previous && previous.focus) { try { previous.focus({ preventScroll: true }); } catch (_) {} }
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
        if (e.key === 'Tab') {
          const items = _focusables(dialog).slice(-2);
          if (!items.length) return;
          const first = items[0], last = items[items.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      };
      document.addEventListener('keydown', onKey, true);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(false); });
      overlay.querySelector('[data-confirm="cancel"]').addEventListener('click', () => finish(false));
      overlay.querySelector('[data-confirm="ok"]').addEventListener('click', () => finish(true));
      setTimeout(() => overlay.querySelector('[data-confirm="cancel"]').focus(), 30);
    });
  }

  /* ---------------- CSV export (safe, formula-injection guarded) ---------------- */
  function _csvCell(value) {
    let v = value === null || value === undefined ? '' : value;
    if (typeof v === 'string') {
      // Guard spreadsheet formula injection for text values
      if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
      if (/[",\r\n]/.test(v)) v = `"${v.replace(/"/g, '""')}"`;
    }
    return String(v);
  }

  function exportToCSV(data, filename = 'export.csv', columns = null) {
    if (!Array.isArray(data) || !data.length) {
      showToast('No data to export', 'warning');
      return false;
    }
    const cols = columns || Object.keys(data[0]).map(key => ({ key, label: key }));
    const rows = [cols.map(c => _csvCell(c.label)).join(',')];
    data.forEach(item => rows.push(cols.map(c => _csvCell(item[c.key])).join(',')));
    const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    if (!/\.csv$/i.test(filename)) filename += '.csv';
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Export downloaded', 'success');
    return true;
  }

  /* ---------------- Theme ---------------- */
  function getTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(theme, persist = true) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    document.documentElement.style.colorScheme = next;
    if (persist) { try { localStorage.setItem(THEME_KEY, next); } catch (_) {} }
    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      btn.setAttribute('aria-pressed', next === 'dark' ? 'true' : 'false');
      btn.setAttribute('aria-label', next === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      const ic = btn.querySelector('[data-theme-icon]');
      if (ic && typeof Icons !== 'undefined') ic.innerHTML = Icons.get(next === 'dark' ? 'sun' : 'moon', 18);
      const lbl = btn.querySelector('[data-theme-label]');
      if (lbl) lbl.textContent = next === 'dark' ? 'Light theme' : 'Dark theme';
    });
    window.dispatchEvent(new CustomEvent('erp:themechange', { detail: { theme: next } }));
    return next;
  }

  function initTheme() {
    let saved = 'light';
    try { saved = localStorage.getItem(THEME_KEY) || 'light'; } catch (_) {}
    applyTheme(saved === 'dark' ? 'dark' : 'light', false);
  }

  function toggleDarkMode() {
    return applyTheme(getTheme() === 'dark' ? 'light' : 'dark', true);
  }

  /* ---------------- Table search ---------------- */
  function searchTable(inputId, tableId) {
    const input = document.getElementById(inputId);
    const table = document.getElementById(tableId);
    if (!input || !table) return;
    input.addEventListener('input', debounce(() => {
      const q = input.value.trim().toLowerCase();
      table.querySelectorAll('tbody tr').forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    }));
  }

  /* ---------------- Form helpers ---------------- */
  function setFieldError(input, message = '') {
    if (!input) return;
    const group = input.closest('.form-group') || input.parentElement;
    const errEl = group ? group.querySelector('.form-error') : null;
    input.classList.toggle('invalid', !!message);
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
    if (errEl) errEl.textContent = message;
  }

  function validateForm(formId) {
    const form = typeof formId === 'string' ? document.getElementById(formId) : formId;
    if (!form) return false;
    let valid = true;
    form.querySelectorAll('[required]').forEach(input => {
      if (input.disabled || input.type === 'hidden') return;
      const val = String(input.value || '').trim();
      let msg = '';
      if (!val) msg = 'This field is required';
      else if (input.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) msg = 'Enter a valid email address';
      else if (input.dataset.validate === 'phone' && !isValidPhone(val)) msg = 'Enter a valid 10-digit Indian mobile number';
      else if (input.type === 'url' && !/^https:\/\//i.test(val)) msg = 'Only https:// links are allowed';
      if (msg) valid = false;
      setFieldError(input, msg);
    });
    if (!valid) {
      const first = form.querySelector('.invalid');
      if (first) first.focus({ preventScroll: false });
    }
    return valid;
  }

  function getFormData(formId) {
    const form = typeof formId === 'string' ? document.getElementById(formId) : formId;
    if (!form) return {};
    const data = {};
    form.querySelectorAll('input, select, textarea').forEach(el => {
      if (!el.name) return;
      if (el.type === 'checkbox') data[el.name] = el.checked;
      else if (el.type === 'number') data[el.name] = el.value === '' ? '' : Number(el.value);
      else data[el.name] = el.value.trim();
    });
    return data;
  }

  function populateForm(formId, data) {
    const form = typeof formId === 'string' ? document.getElementById(formId) : formId;
    if (!form) return;
    Object.entries(data || {}).forEach(([key, val]) => {
      const el = form.querySelector(`[name="${key}"]`);
      if (!el) return;
      el.value = val ?? '';
    });
    form.querySelectorAll('.invalid').forEach(el => setFieldError(el, ''));
  }

  function clearForm(formId) {
    const form = typeof formId === 'string' ? document.getElementById(formId) : formId;
    if (form) {
      form.reset();
      form.querySelectorAll('input[type="hidden"]').forEach(el => el.value = '');
      form.querySelectorAll('.invalid').forEach(el => setFieldError(el, ''));
    }
  }

  /* ---------------- Loading / empty / error states ---------------- */
  function stateHTML(opts = {}) {
    const { type = 'empty', title = '', message = '', actionLabel = '', actionAttrs = '' } = opts;
    const iconMap = { loading: 'refresh', empty: 'info', error: 'alert' };
    const safeTitle = escapeHtml(title || (type === 'error' ? 'Something went wrong' : type === 'loading' ? 'Loading…' : 'Nothing here yet'));
    const safeMsg = escapeHtml(message || '');
    return `<div class="state state-${type}" role="${type === 'error' ? 'alert' : 'status'}">
      <div class="state-icon ${type === 'loading' ? 'state-spin' : ''}">${typeof Icons !== 'undefined' ? Icons.get(iconMap[type] || 'info', 26) : ''}</div>
      <h4>${safeTitle}</h4>${safeMsg ? `<p>${safeMsg}</p>` : ''}
      ${actionLabel ? `<button type="button" class="btn btn-secondary btn-sm" ${actionAttrs}>${escapeHtml(actionLabel)}</button>` : ''}
    </div>`;
  }

  function setLoading(container, label = 'Loading…') {
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    if (el) el.innerHTML = stateHTML({ type: 'loading', title: label });
  }

  function emptyState(title, message = '', actionLabel = '', actionAttrs = '') {
    return stateHTML({ type: 'empty', title, message, actionLabel, actionAttrs });
  }

  function errorState(message, actionLabel = 'Retry', actionAttrs = '') {
    return stateHTML({ type: 'error', title: 'Could not load data', message, actionLabel, actionAttrs });
  }

  _bindModalGlobals();
  return {
    IST_TZ, debounce, escapeHtml, escapeAttr, safeUrl, initials,
    formatCurrency, formatNumber, formatDate, formatDateTime, formatTime, today, toDate,
    normalizePhone, isValidPhone, formatPhone,
    showToast, openModal, closeModal, closeAllModals, confirm: confirmDialog, confirmDialog,
    exportToCSV, getTheme, applyTheme, initTheme, toggleDarkMode,
    searchTable, setFieldError, validateForm, getFormData, populateForm, clearForm,
    stateHTML, setLoading, emptyState, errorState
  };
})();

// Apply saved theme immediately
Utils.initTheme();
