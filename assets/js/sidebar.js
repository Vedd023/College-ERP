/**
 * EduNexus ERP — Application shell (top bar navigation, popovers, profile)
 * Keeps the global name `Sidebar` for compatibility with page modules.
 */
const Sidebar = (() => {
  const NAV = {
    admin: {
      primary: [
        { id: 'dashboard', label: 'Overview', href: 'dashboard.html', icon: 'overview' },
        { id: 'students', label: 'Students', href: 'students.html', icon: 'users' },
        { id: 'faculty', label: 'Faculty', href: 'faculty.html', icon: 'faculty' },
        { id: 'courses', label: 'Courses', href: 'courses.html', icon: 'courses' },
        { id: 'attendance', label: 'Attendance', href: 'attendance.html', icon: 'attendance' },
        { id: 'fees', label: 'Fees', href: 'fees.html', icon: 'fees' },
        { id: 'notices', label: 'Notices', href: 'notices.html', icon: 'notices' }
      ],
      more: [
        { id: 'heatmaps', label: 'Heatmaps', href: 'heatmaps.html', icon: 'heatmap' },
        { id: 'grades', label: 'Grades', href: 'grades.html', icon: 'grades' },
        { id: 'timetable', label: 'Timetable', href: 'timetable.html', icon: 'timetable' },
        { id: 'exams', label: 'Exams', href: 'exams.html', icon: 'exams' },
        { id: 'assignments', label: 'Assignments', href: 'assignments.html', icon: 'assignments' },
        { id: 'profile', label: 'My Profile', href: 'profile.html', icon: 'user' }
      ]
    },
    faculty: {
      primary: [
        { id: 'dashboard', label: 'Overview', href: 'dashboard.html', icon: 'overview' },
        { id: 'attendance', label: 'Attendance', href: 'attendance.html', icon: 'attendance' },
        { id: 'grades', label: 'Grades', href: 'grades.html', icon: 'grades' },
        { id: 'assignments', label: 'Assignments', href: 'assignments.html', icon: 'assignments' },
        { id: 'students', label: 'Students', href: 'students.html', icon: 'users' },
        { id: 'notices', label: 'Notices', href: 'notices.html', icon: 'notices' }
      ],
      more: [
        { id: 'heatmaps', label: 'Heatmaps', href: 'heatmaps.html', icon: 'heatmap' },
        { id: 'courses', label: 'Courses', href: 'courses.html', icon: 'courses' },
        { id: 'timetable', label: 'Timetable', href: 'timetable.html', icon: 'timetable' },
        { id: 'exams', label: 'Exams', href: 'exams.html', icon: 'exams' },
        { id: 'profile', label: 'My Profile', href: 'profile.html', icon: 'user' }
      ]
    },
    student: {
      primary: [
        { id: 'dashboard', label: 'Overview', href: 'dashboard.html', icon: 'overview' },
        { id: 'attendance', label: 'Attendance', href: 'attendance.html', icon: 'attendance' },
        { id: 'grades', label: 'Grades', href: 'grades.html', icon: 'grades' },
        { id: 'courses', label: 'Courses', href: 'courses.html', icon: 'courses' },
        { id: 'heatmaps', label: 'Heatmap', href: 'heatmaps.html', icon: 'heatmap' }
      ],
      more: [
        { id: 'timetable', label: 'Timetable', href: 'timetable.html', icon: 'timetable' },
        { id: 'exams', label: 'Exams', href: 'exams.html', icon: 'exams' },
        { id: 'assignments', label: 'Assignments', href: 'assignments.html', icon: 'assignments' },
        { id: 'fees', label: 'Fees', href: 'fees.html', icon: 'fees' },
        { id: 'notices', label: 'Notices', href: 'notices.html', icon: 'notices' },
        { id: 'profile', label: 'My Profile', href: 'profile.html', icon: 'user' }
      ]
    }
  };

  const PAGE_META = {
    'dashboard.html': ['Overview', 'Your academic snapshot at a glance.'],
    'students.html': ['Students', 'Student records, profiles and enrolment details.'],
    'faculty.html': ['Faculty', 'Faculty members, departments and assigned subjects.'],
    'courses.html': ['Courses', 'Course catalogue mapped to semesters and faculty.'],
    'attendance.html': ['Attendance', 'Daily attendance marking and subject-wise reports.'],
    'heatmaps.html': ['Attendance Heatmap', 'Day-by-day attendance patterns and streaks.'],
    'grades.html': ['Grades', 'Marks entry, grade cards and transcripts.'],
    'timetable.html': ['Timetable', 'Weekly class schedule across rooms and faculty.'],
    'exams.html': ['Exams', 'Examination schedule and room allocation.'],
    'assignments.html': ['Assignments', 'Coursework, submissions and faculty reviews.'],
    'fees.html': ['Fees', 'Fee records, collections and pending dues.'],
    'notices.html': ['Notices', 'Announcements for the campus community.'],
    'profile.html': ['My Profile', 'Account details and security settings.']
  };

  const ROLE_LABEL = { admin: 'Administrator', faculty: 'Faculty', student: 'Student' };
  const ACTION_LABEL = { admin: 'Export CSV', faculty: 'Mark attendance', student: 'Download report' };
  const FILTER_KEY = 'erp_filters';

  let _user = null;
  let _initialized = false;
  let _notices = [];
  const _state = { openPopover: null };

  function _icon(name, size = 18) { return typeof Icons !== 'undefined' ? Icons.get(name, size) : ''; }
  function _esc(v) { return Utils.escapeHtml(v); }
  function _base() { return window.location.pathname.includes('/pages/') ? '' : 'pages/'; }
  function _currentPage() { return window.location.pathname.split('/').pop() || 'dashboard.html'; }
  function _currentId() { return _currentPage().replace(/\.html$/i, ''); }
  function _allNav(role) {
    const cfg = NAV[role] || NAV.student;
    return [...cfg.primary, ...cfg.more];
  }

  /* ---------------- Top bar markup ---------------- */
  function _navLink(item, cls) {
    const active = item.id === _currentId();
    return `<a class="${cls}${active ? ' active' : ''}" href="${item.href}"${active ? ' aria-current="page"' : ''}>
      ${_icon(item.icon, 16)}<span>${_esc(item.label)}</span></a>`;
  }

  function _topbarHTML(user) {
    const role = user.role;
    const cfg = NAV[role] || NAV.student;
    const currentId = _currentId();
    const moreActive = cfg.more.some(i => i.id === currentId);
    const label = ROLE_LABEL[role] || role;
    const name = user.name || user.email || 'User';
    const initials = Utils.initials(name);
    const primaryHTML = cfg.primary.map(i => _navLink(i, 'nav-item')).join('');
    const moreHTML = cfg.more.length ? `
      <div class="more-wrap">
        <button type="button" class="nav-item more-toggle${moreActive ? ' active' : ''}" id="moreToggle" aria-haspopup="true" aria-expanded="false">
          ${_icon('more-horizontal', 16)}<span>More</span>${_icon('chevron-down', 14, 'chev')}
        </button>
        <div class="more-menu" id="moreMenu" hidden>
          ${cfg.more.map(i => `<a class="more-link${i.id === currentId ? ' active' : ''}" href="${i.href}">${_icon(i.icon, 17)}<span>${_esc(i.label)}</span>${_icon('chevron-right', 14, 'more-arrow')}</a>`).join('')}
        </div>
      </div>` : '';
    const action = role === 'faculty'
      ? `<a class="btn btn-primary action-btn" href="attendance.html" id="primaryActionBtn" title="${ACTION_LABEL[role]}" aria-label="${ACTION_LABEL[role]}">${_icon('check-circle', 16)}<span>${ACTION_LABEL[role]}</span></a>`
      : `<button type="button" class="btn btn-primary action-btn" id="primaryActionBtn" title="${ACTION_LABEL[role]}" aria-label="${ACTION_LABEL[role]}">${_icon('download', 16)}<span>${ACTION_LABEL[role]}</span></button>`;

    return `
    <header class="topbar-shell" id="appTopbar">
      <div class="topbar-inner">
        <div class="topbar-left-group">
          <a class="brand-pill" href="dashboard.html" aria-label="EduNexus dashboard">
            ${Icons.brand(30)}<span class="brand-name">EduNexus</span>
          </a>
          <button type="button" class="icon-btn nav-toggle" id="navToggle" aria-label="Open navigation menu" aria-controls="mobileNav" aria-expanded="false">${_icon('menu', 20)}</button>
        </div>
        <nav class="nav-pill" aria-label="Main navigation">
          ${primaryHTML}${moreHTML}
        </nav>
        <div class="top-actions">
          <button type="button" class="icon-btn" id="filterBtn" aria-label="Open filters" aria-haspopup="dialog" aria-expanded="false" title="Filters">
            ${_icon('filter', 19)}<span class="dot-badge" id="filterDot" hidden></span>
          </button>
          <button type="button" class="icon-btn" id="bellBtn" aria-label="Notifications" aria-haspopup="dialog" aria-expanded="false" title="Notifications">
            ${_icon('bell', 19)}<span class="count-badge" id="bellCount" hidden>0</span>
          </button>
          ${role === 'admin' || role === 'faculty'
            ? `<button type="button" class="icon-btn" id="searchBtn" aria-label="Global search" aria-haspopup="dialog" aria-expanded="false" title="Search">
               ${_icon('search', 19)}
             </button>`
            : ''
          }
          <div class="profile-wrap">
            <button type="button" class="profile-chip" id="profileBtn" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu for ${_esc(name)}">
              <span class="avatar avatar-sm">${_esc(initials)}</span>
              <span class="profile-chip-text"><strong>${_esc(name)}</strong><small>${_esc(label)}</small></span>
              ${_icon('chevron-down', 15, 'chev')}
            </button>
          </div>
          ${action}
        </div>
      </div>

      <!-- Filter popover -->
      <div class="popover filter-popover" id="filterPopover" role="dialog" aria-label="Filters" hidden></div>
      <!-- Notification popover -->
      <div class="popover bell-popover" id="bellPopover" role="dialog" aria-label="Notifications" hidden></div>
      <!-- Account menu -->
      <div class="popover profile-menu" id="profileMenu" role="menu" hidden>
        <div class="menu-head">
          <span class="avatar">${_esc(initials)}</span>
          <div><strong>${_esc(name)}</strong><small>${_esc(user.email || '')}</small></div>
        </div>
        <div class="menu-sep"></div>
        <button type="button" class="menu-item" role="menuitem" id="menuProfile">${_icon('user', 17)}<span>My profile</span></button>
        <button type="button" class="menu-item" role="menuitem" id="menuPassword">${_icon('key', 17)}<span>Change password</span></button>
        <button type="button" class="menu-item" role="menuitem" data-theme-toggle>${_icon(Utils.getTheme() === 'dark' ? 'sun' : 'moon', 17)}<span data-theme-label>${Utils.getTheme() === 'dark' ? 'Light theme' : 'Dark theme'}</span></button>
        <a class="menu-item" role="menuitem" href="privacy.html">${_icon('shield', 17)}<span>Privacy policy</span></a>
        <div class="menu-sep"></div>
        <button type="button" class="menu-item danger" role="menuitem" id="menuLogout">${_icon('logout', 17)}<span>Log out</span></button>
      </div>
      <!-- Global search modal (admin + faculty) -->
      <div class="modal-overlay" id="searchModal" hidden>
        <div class="modal" style="max-width:560px;">
          <div class="modal-header">
            <div class="modal-title-wrap"><span class="modal-icon">${_icon('search', 20)}</span><h3>Search</h3></div>
            <button type="button" class="modal-close" aria-label="Close search">${_icon('close', 18)}</button>
          </div>
          <div class="modal-body">
            <div class="form-group" style="margin-bottom:0;">
              <input type="text" id="searchInput" class="form-control" placeholder="Search students, faculty, courses…" autocomplete="off">
              <div class="form-error"></div>
            </div>
            <div id="searchResults" style="max-height:400px; overflow-y:auto; border:1px solid var(--border); border-radius:12px; margin-top:10px;"></div>
          </div>
        </div>
      </div>
      <!-- Mobile navigation -->
      <div class="mobile-nav-backdrop" id="mobileNavBackdrop" hidden></div>
      <aside class="mobile-nav" id="mobileNav" aria-label="Mobile navigation" hidden></aside>
    </header>`;
  }

  function _mobileNavHTML(user) {
    const role = user.role;
    const items = _allNav(role);
    const currentId = _currentId();
    const name = user.name || user.email || 'User';
    return `
      <div class="mobile-nav-head">
        <a class="brand-pill" href="dashboard.html">${Icons.brand(28)}<span class="brand-name">EduNexus</span></a>
        <button type="button" class="icon-btn" id="mobileNavClose" aria-label="Close navigation menu">${_icon('close', 20)}</button>
      </div>
      <div class="mobile-user">
        <span class="avatar">${_esc(Utils.initials(name))}</span>
        <div><strong>${_esc(name)}</strong><small>${_esc(ROLE_LABEL[role] || role)}</small></div>
      </div>
      <nav class="mobile-links" aria-label="Mobile main navigation">
        ${items.map(i => `<a class="mobile-link${i.id === currentId ? ' active' : ''}" href="${i.href}"${i.id === currentId ? ' aria-current="page"' : ''}>${_icon(i.icon, 18)}<span>${_esc(i.label)}</span>${_icon('chevron-right', 15, 'more-arrow')}</a>`).join('')}
      </nav>
      <div class="mobile-nav-foot">
        <button type="button" class="menu-item" data-theme-toggle>${_icon(Utils.getTheme() === 'dark' ? 'sun' : 'moon', 17)}<span data-theme-label>${Utils.getTheme() === 'dark' ? 'Light theme' : 'Dark theme'}</span></button>
        <a class="menu-item" href="privacy.html">${_icon('shield', 17)}<span>Privacy policy</span></a>
        <button type="button" class="menu-item danger" id="mobileLogout">${_icon('logout', 17)}<span>Log out</span></button>
      </div>`;
  }

  /* ---------------- Generic table filter fallback ---------------- */
  function _readFilters() {
    try { return JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}') || {}; }
    catch (_) { return {}; }
  }
  function _writeFilters(f) {
    if (!f.semester && !f.course && !f.department) sessionStorage.removeItem(FILTER_KEY);
    else sessionStorage.setItem(FILTER_KEY, JSON.stringify(f));
    _updateFilterDot();
  }
  function _hasActiveFilters() { const f = _readFilters(); return !!(f.semester || f.course || f.department); }
  function _updateFilterDot() {
    const dot = document.getElementById('filterDot');
    if (dot) dot.hidden = !_hasActiveFilters();
  }
  function _applyTableFilters() {
    const f = _readFilters();
    document.querySelectorAll('.page-content table').forEach(table => {
      const headers = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent.trim().toLowerCase());
      const idx = {
        semester: headers.findIndex(h => h === 'semester' || h === 'sem'),
        course: headers.findIndex(h => h === 'course' || h === 'program' || h === 'department'),
        department: headers.findIndex(h => h === 'department' || h === 'dept')
      };
      table.querySelectorAll('tbody tr').forEach(row => {
        const cells = row.querySelectorAll('td');
        if (!cells.length || cells[0].hasAttribute('colspan')) return;
        let show = true;
        if (f.semester && idx.semester >= 0) show = show && (cells[idx.semester]?.textContent || '').trim() === String(f.semester);
        if (f.course && idx.course >= 0) show = show && (cells[idx.course]?.textContent || '').toLowerCase().includes(f.course.toLowerCase());
        if (f.department && idx.department >= 0) show = show && (cells[idx.department]?.textContent || '').toLowerCase().includes(f.department.toLowerCase());
        row.style.display = show ? '' : 'none';
      });
    });
  }
  let _tableObserver = null;
  function _watchTableFilters() {
    if (_tableObserver) _tableObserver.disconnect();
    if (!_hasActiveFilters()) return;
    const target = document.querySelector('.page-content');
    if (!target) return;
    _tableObserver = new MutationObserver(Utils.debounce(() => _applyTableFilters(), 60));
    _tableObserver.observe(target, { childList: true, subtree: true });
  }
  function _applyFilters(filters) {
    _writeFilters(filters);
    document.querySelectorAll('.page-content').forEach(el => {
      el.dispatchEvent(new CustomEvent('erp:filters-change', { bubbles: true, detail: filters }));
    });
    // Keep existing page-level course selects in sync where present
    const sel = document.getElementById('filterCourse');
    if (sel && filters.course && Array.from(sel.options).some(o => o.value === filters.course)) {
      sel.value = filters.course;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    _applyTableFilters();
    _watchTableFilters();
  }

  /* ---------------- Filter popover ---------------- */
  function _renderFilterPopover() {
    const el = document.getElementById('filterPopover');
    if (!el) return;
    const f = _readFilters();
    const option = (v, label, cur) => `<option value="${_esc(v)}"${String(cur || '') === String(v) ? ' selected' : ''}>${_esc(label)}</option>`;
    el.innerHTML = `
      <div class="popover-head"><div><strong>Filters</strong><small>Refine this page</small></div><button type="button" class="text-btn" id="filterReset">Reset</button></div>
      <div class="popover-body">
        <label class="field-label" for="fltSemester">Semester</label>
        <select id="fltSemester" class="form-control">
          ${option('', 'All semesters', f.semester)}${[1,2,3,4,5,6,7,8].map(n => option(n, `Semester ${n}`, f.semester)).join('')}
        </select>
        <label class="field-label" for="fltCourse">Course</label>
        <select id="fltCourse" class="form-control">
          ${option('', 'All courses', f.course)}${['B.Tech CSE','B.Tech ECE','BBA','MBA','B.Sc'].map(c => option(c, c, f.course)).join('')}
        </select>
        <label class="field-label" for="fltDepartment">Department</label>
        <select id="fltDepartment" class="form-control">
          ${option('', 'All departments', f.department)}${['CSE','ECE','Management','Science'].map(d => option(d, d, f.department)).join('')}
        </select>
      </div>
      <div class="popover-foot"><button type="button" class="btn btn-primary btn-sm" id="filterApply">Apply filters</button></div>`;
  }

  function _bindFilter() {
    const btn = document.getElementById('filterBtn');
    const pop = document.getElementById('filterPopover');
    if (!btn || !pop) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      _renderFilterPopover();
      _togglePopover('filter', btn, pop, () => {
        const apply = pop.querySelector('#filterApply');
        if (apply) apply.focus();
      });
    });
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target.closest('#filterApply')) {
        const filters = {
          semester: pop.querySelector('#fltSemester').value,
          course: pop.querySelector('#fltCourse').value,
          department: pop.querySelector('#fltDepartment').value
        };
        _applyFilters(filters);
        _closePopovers();
        Utils.showToast('Filters updated', 'success');
      }
      if (e.target.closest('#filterReset')) {
        _applyFilters({});
        _renderFilterPopover();
        Utils.showToast('Filters cleared', 'info');
      }
    });
    _updateFilterDot();
    _watchTableFilters();
    if (_hasActiveFilters()) _applyTableFilters();
  }

  /* ---------------- Bell / notifications ---------------- */
  function _readNoticeIds() {
    try { return new Set(JSON.parse(localStorage.getItem(`erp_read_notices_${_user.id}`) || '[]')); }
    catch (_) { return new Set(); }
  }
  function _saveReadNoticeIds(set) {
    try { localStorage.setItem(`erp_read_notices_${_user.id}`, JSON.stringify(Array.from(set))); } catch (_) {}
  }
  function _audienceNotices(list) {
    return list.filter(n => {
      if (!n.audienceType || n.audienceType === 'all') return true;
      if (n.audienceType === 'semester') return String(n.audienceValue) === String(_user.semester || '');
      if (n.audienceType === 'course') return String(n.audienceValue) === String(_user.course || '');
      return true;
    });
  }
  function _updateBellCount() {
    const badge = document.getElementById('bellCount');
    const btn = document.getElementById('bellBtn');
    if (!badge) return;
    const read = _readNoticeIds();
    const unread = _notices.filter(n => !read.has(n.id)).length;
    badge.hidden = unread === 0;
    badge.textContent = unread > 9 ? '9+' : String(unread);
    if (btn) btn.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
  }
  async function _loadNotices() {
    try {
      const snap = await db.collection('notices').limit(40).get();
      _notices = _audienceNotices(snap.docs.map(d => ({ id: d.id, ...d.data() })))
        .sort((a, b) => {
          const ta = a.createdAt && a.createdAt.toDate ? a.createdAt.toDate().getTime() : 0;
          const tb = b.createdAt && b.createdAt.toDate ? b.createdAt.toDate().getTime() : 0;
          return tb - ta;
        });
    } catch (err) {
      console.warn('Notices unavailable:', err && err.message);
      _notices = [];
      _noticesError = true;
    }
    _updateBellCount();
  }
  let _noticesError = false;

  function _renderBellPopover() {
    const el = document.getElementById('bellPopover');
    if (!el) return;
    const read = _readNoticeIds();
    const unread = _notices.filter(n => !read.has(n.id)).length;
    let body = '';
    if (_noticesError) {
      body = Utils.stateHTML({ type: 'error', title: 'Could not load notifications', message: 'Check your connection and try again.' });
    } else if (!_notices.length) {
      body = Utils.stateHTML({ type: 'empty', title: 'You are all caught up', message: 'New notices and alerts will appear here.' });
    } else {
      body = `<div class="notice-list">${_notices.slice(0, 12).map(n => `
        <a class="notice-item${read.has(n.id) ? '' : ' unread'}" href="notices.html">
          <span class="notice-dot"></span>
          <span class="notice-copy"><strong>${_esc(n.title || 'Notice')}</strong><span>${_esc(n.body || n.message || '')}</span></span>
        </a>`).join('')}</div>`;
    }
    el.innerHTML = `
      <div class="popover-head">
        <div><strong>Notifications</strong><small>${unread ? `${unread} unread` : 'No unread updates'}</small></div>
        <button type="button" class="text-btn" id="markAllRead" ${unread || _notices.length === 0 ? '' : 'disabled'}>Mark all read</button>
      </div>
      <div class="popover-body">${body}</div>`;
  }
  function _bindBell() {
    const btn = document.getElementById('bellBtn');
    const pop = document.getElementById('bellPopover');
    if (!btn || !pop) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      _renderBellPopover();
      _togglePopover('bell', btn, pop);
    });
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target.closest('#markAllRead')) {
        const read = _readNoticeIds();
        _notices.forEach(n => read.add(n.id));
        _saveReadNoticeIds(read);
        _updateBellCount();
        _renderBellPopover();
        Utils.showToast('All notifications marked as read', 'success');
      }
      if (e.target.closest('.notice-item')) {
        const title = e.target.closest('.notice-item').querySelector('strong')?.textContent;
        const match = _notices.find(n => n.title === title);
        if (match) { const read = _readNoticeIds(); read.add(match.id); _saveReadNoticeIds(read); _updateBellCount(); }
      }
    });
    _loadNotices();
  }

  /* ---------------- Popover management ---------------- */
  function _togglePopover(key, btn, pop, onOpen) {
    const isOpen = _state.openPopover === key;
    _closePopovers();
    if (isOpen) return;
    _state.openPopover = key;
    pop.hidden = false;
    if (btn) {
      btn.setAttribute('aria-expanded', 'true');
      if (pop.id === 'moreMenu') { if (onOpen) setTimeout(onOpen, 20); return; }
      const rect = btn.getBoundingClientRect();
      const width = pop.offsetWidth || 300;
      const height = pop.offsetHeight || 240;
      const left = Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), Math.max(12, window.innerWidth - width - 12));
      const top = Math.min(rect.bottom + 10, Math.max(12, window.innerHeight - height - 12));
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    }
    if (onOpen) setTimeout(onOpen, 20);
  }
  function _closePopovers() {
    _state.openPopover = null;
    ['filterPopover', 'bellPopover', 'profileMenu', 'moreMenu'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    document.querySelectorAll('#filterBtn, #bellBtn, #profileBtn, #moreToggle').forEach(b => b.setAttribute('aria-expanded', 'false'));
  }

  /* ---------------- Shell modals (profile + change password) ---------------- */
  function _openShellModal(id, title, bodyHTML, icon = 'user') {
    const existing = document.getElementById(id);
    if (existing) existing.remove();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay shell-modal';
    overlay.id = id;
    overlay.innerHTML = `<div class="modal">
      <div class="modal-header">
        <div class="modal-title-wrap"><span class="modal-icon">${_icon(icon, 20)}</span><h3>${_esc(title)}</h3></div>
        <button type="button" class="modal-close" aria-label="Close dialog">${_icon('close', 18)}</button>
      </div>
      ${bodyHTML}
    </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('.modal-close').addEventListener('click', () => Utils.closeModal(id));
    Utils.openModal(id);
    return overlay;
  }

  function _showProfileModal() {
    const u = _user;
    const lastLogin = u.lastLogin ? Utils.formatDateTime(u.lastLogin) : '—';
    const rows = [
      ['Full name', u.name || '—'],
      ['Role', ROLE_LABEL[u.role] || u.role || '—'],
      ['Email', u.email || '—'],
      ['Linked record ID', u.linkedId || u.id || '—']
    ];
    _openShellModal('shellProfileModal', 'My profile', `
      <div class="modal-body">
        <div class="profile-hero">
          <span class="avatar avatar-lg">${_esc(Utils.initials(u.name || u.email))}</span>
          <div><h4>${_esc(u.name || 'User')}</h4><p>${_esc(ROLE_LABEL[u.role] || u.role)}</p></div>
        </div>
        <dl class="detail-list">
          ${rows.map(r => `<div><dt>${_esc(r[0])}</dt><dd>${_esc(r[1])}</dd></div>`).join('')}
          <div><dt>Last sign-in</dt><dd>${_esc(lastLogin)}</dd></div>
        </dl>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-shell>Close</button></div>`, 'user')
      .querySelector('[data-close-shell]').addEventListener('click', () => Utils.closeModal('shellProfileModal'));
  }

  function _showPasswordModal() {
    const overlay = _openShellModal('shellPasswordModal', 'Change password', `
      <form id="shellPasswordForm" novalidate>
        <div class="modal-body">
          <p class="form-hint">Use at least 6 characters. You will stay signed in after changing your password.</p>
          <div class="form-group">
            <label for="pwdCurrent">Current password</label>
            <input type="password" id="pwdCurrent" name="current" class="form-control" autocomplete="current-password" required>
            <div class="form-error"></div>
          </div>
          <div class="form-group">
            <label for="pwdNew">New password</label>
            <input type="password" id="pwdNew" name="next" class="form-control" autocomplete="new-password" minlength="6" required>
            <div class="form-error"></div>
          </div>
          <div class="form-group">
            <label for="pwdConfirm">Confirm new password</label>
            <input type="password" id="pwdConfirm" name="confirm" class="form-control" autocomplete="new-password" minlength="6" required>
            <div class="form-error"></div>
          </div>
          <div class="form-error" id="pwdFormError" role="alert"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-close-shell>Cancel</button>
          <button type="submit" class="btn btn-primary" id="pwdSubmit">Update password</button>
        </div>
      </form>`, 'key');
    overlay.querySelector('[data-close-shell]').addEventListener('click', () => Utils.closeModal('shellPasswordModal'));
    const form = overlay.querySelector('#shellPasswordForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = overlay.querySelector('#pwdFormError');
      errEl.textContent = '';
      ['pwdCurrent', 'pwdNew', 'pwdConfirm'].forEach(id => Utils.setFieldError(overlay.querySelector('#' + id), ''));
      const cur = overlay.querySelector('#pwdCurrent');
      const nw = overlay.querySelector('#pwdNew');
      const cf = overlay.querySelector('#pwdConfirm');
      let ok = true;
      if (!cur.value) { Utils.setFieldError(cur, 'Enter your current password'); ok = false; }
      if (!nw.value || nw.value.length < 6) { Utils.setFieldError(nw, 'Use at least 6 characters'); ok = false; }
      if (cf.value !== nw.value) { Utils.setFieldError(cf, 'Passwords do not match'); ok = false; }
      if (!ok) return;
      const btn = overlay.querySelector('#pwdSubmit');
      btn.disabled = true; btn.textContent = 'Updating…';
      try {
        await Auth.changePassword(cur.value, nw.value);
        Utils.closeModal('shellPasswordModal');
        Utils.showToast('Password updated successfully', 'success');
      } catch (err) {
        const msg = (err && err.code === 'auth/wrong-password') ? 'Current password is incorrect.' : (err.message || 'Could not update password');
        errEl.textContent = msg;
        btn.disabled = false; btn.textContent = 'Update password';
      }
    });
  }

  function _bindProfile() {
    const btn = document.getElementById('profileBtn');
    const menu = document.getElementById('profileMenu');
    if (!btn || !menu) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      _togglePopover('profile', btn, menu, () => menu.querySelector('.menu-item')?.focus());
    });
    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target.closest('#menuProfile')) { _closePopovers(); _showProfileModal(); }
      else if (e.target.closest('#menuPassword')) { _closePopovers(); _showPasswordModal(); }
      else if (e.target.closest('#menuLogout')) { _closePopovers(); Auth.logout(); }
      else if (e.target.closest('[data-theme-toggle]')) { Utils.toggleDarkMode(); _closePopovers(); }
    });
  }

  /* ---------------- Primary action ---------------- */
  function _exportVisibleTable() {
    const tables = Array.from(document.querySelectorAll('.page-content table'));
    for (const table of tables) {
      const headers = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent.trim());
      if (!headers.length) continue;
      const rows = [];
      table.querySelectorAll('tbody tr').forEach(tr => {
        if (tr.style.display === 'none') return;
        const cells = Array.from(tr.querySelectorAll('td'));
        if (!cells.length || cells[0].hasAttribute('colspan')) return;
        const obj = {};
        headers.forEach((h, i) => {
          const td = cells[i];
          if (!td) return;
          // Prefer readable inner text and strip action column buttons text
          const text = td.textContent.replace(/\s+/g, ' ').trim();
          const key = h || `Column ${i + 1}`;
          if (!(key.toLowerCase() in obj)) obj[key] = text;
        });
        if (Object.keys(obj).length) rows.push(obj);
      });
      if (rows.length) return Utils.exportToCSV(rows, `${(_currentPage() || 'page').replace('.html', '')}-export.csv`);
    }
    Utils.showToast('Nothing to export on this page yet', 'info');
    return false;
  }

  function _bindPrimaryAction() {
    const btn = document.getElementById('primaryActionBtn');
    if (!btn || _user.role === 'faculty') return;
    btn.addEventListener('click', () => {
      const page = document.querySelector('.page-content');
      if (_user.role === 'student') {
        const allowed = page.dispatchEvent(new CustomEvent('erp:download-report', { bubbles: true, cancelable: true }));
        if (allowed) window.print();
      } else {
        const allowed = page.dispatchEvent(new CustomEvent('erp:export-csv', { bubbles: true, cancelable: true }));
        if (allowed) _exportVisibleTable();
      }
    });
  }

  /* ---------------- Mobile navigation ---------------- */
  function _bindMobile() {
    const nav = document.getElementById('mobileNav');
    const backdrop = document.getElementById('mobileNavBackdrop');
    const openBtn = document.getElementById('navToggle');
    if (!nav || !backdrop || !openBtn) return;
    nav.innerHTML = _mobileNavHTML(_user);
    const open = () => {
      nav.hidden = false; backdrop.hidden = false;
      requestAnimationFrame(() => { nav.classList.add('open'); backdrop.classList.add('open'); });
      openBtn.setAttribute('aria-expanded', 'true');
      document.body.classList.add('mobile-nav-open');
      setTimeout(() => document.getElementById('mobileNavClose')?.focus(), 40);
    };
    const close = () => {
      nav.classList.remove('open'); backdrop.classList.remove('open');
      openBtn.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('mobile-nav-open');
      setTimeout(() => { if (!nav.classList.contains('open')) { nav.hidden = true; backdrop.hidden = true; } }, 220);
    };
    openBtn.addEventListener('click', open);
    backdrop.addEventListener('click', close);
    nav.querySelector('#mobileNavClose')?.addEventListener('click', close);
    nav.querySelector('#mobileLogout')?.addEventListener('click', () => Auth.logout());
    nav.querySelector('[data-theme-toggle]')?.addEventListener('click', () => Utils.toggleDarkMode());
    nav.querySelectorAll('a[href]').forEach(a => a.addEventListener('click', close));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) close(); });
  }

  /* ---------------- Public (logged-out) top bar ---------------- */
  function _renderPublicShell() {
    document.querySelectorAll('.sidebar, .topbar').forEach(el => el.remove());
    document.body.classList.add('has-shell', 'is-public');
    const existing = document.getElementById('appTopbar');
    if (existing) existing.remove();
    const header = document.createElement('header');
    header.className = 'topbar-shell public-shell';
    header.id = 'appTopbar';
    header.innerHTML = `<div class="topbar-inner">
      <a class="brand-pill" href="${_base()}../index.html">${Icons.brand(30)}<span class="brand-name">EduNexus</span></a>
      <div class="top-actions">
        <button type="button" class="icon-btn" data-theme-toggle aria-label="Toggle theme" title="Toggle theme">${_icon(Utils.getTheme() === 'dark' ? 'sun' : 'moon', 19)}</button>
        <a class="btn btn-secondary btn-sm" href="${window.location.pathname.includes('/pages/') ? '../index.html' : 'index.html'}">Sign in</a>
      </div>
    </div>`;
    document.body.insertBefore(header, document.body.firstChild);
    header.querySelector('[data-theme-toggle]').addEventListener('click', () => Utils.toggleDarkMode());
  }

  /* ---------------- Init ---------------- */
  function init(userArg) {
    if (_initialized) return;
    const user = userArg || (typeof Auth !== 'undefined' && Auth.currentUser ? Auth.currentUser() : null);
    if (!user) { _renderPublicShell(); _initialized = true; return; }
    _user = user;
    _initialized = true;

    const layout = document.querySelector('.app-layout');
    const pageContent = document.querySelector('.page-content');
    const oldTopbar = document.querySelector('.topbar');
    const oldTitle = oldTopbar ? (oldTopbar.querySelector('h1')?.textContent || '').trim() : '';
    const base = _base();

    // Build & insert top bar
    const existing = document.getElementById('appTopbar');
    if (existing) existing.remove();
    const wrapper = document.createElement('div');
    wrapper.innerHTML = _topbarHTML(user).trim();
    const header = wrapper.firstElementChild;
    // make all shell links work from /pages/ (this shell only runs inside pages/)
    header.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href');
      if (href && !/^(https?:|mailto:|#|\.\.?\/)/.test(href) && base) a.setAttribute('href', base + href);
    });
    if (layout) document.body.insertBefore(header, layout); else document.body.insertBefore(header, document.body.firstChild);

    document.querySelectorAll('.sidebar').forEach(el => el.remove());
    if (oldTopbar) oldTopbar.remove();
    document.body.classList.add('has-shell');

    // Auto page heading for legacy pages (re-applied if a page module re-renders its container)
    if (pageContent) {
      const current = _currentPage();
      const meta = PAGE_META[current] || [oldTitle || 'EduNexus', ''];
      const title = meta[0] || oldTitle;
      const sub = meta[1] || '';
      const ensureHeading = () => {
        if (document.body.dataset.autoHeading === 'false') return;
        if (!title || pageContent.querySelector('.page-heading')) return;
        const heading = document.createElement('div');
        heading.className = 'page-heading';
        heading.innerHTML = `<div><h1>${_esc(title)}</h1>${sub ? `<p>${_esc(sub)}</p>` : ''}</div>`;
        pageContent.prepend(heading);
      };
      ensureHeading();
      const headingObserver = new MutationObserver(() => ensureHeading());
      headingObserver.observe(pageContent, { childList: true });
    }

    if (typeof Icons !== 'undefined') Icons.hydrate(document);
    _bindFilter();
    _bindBell();
    _bindProfile();
    _bindPrimaryAction();
    _bindMobile();
    _bindSearch();

    // More dropdown
    const moreBtn = document.getElementById('moreToggle');
    const moreMenu = document.getElementById('moreMenu');
    if (moreBtn && moreMenu) {
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        _togglePopover('more', moreBtn, moreMenu);
      });
      moreMenu.addEventListener('click', (e) => { e.stopPropagation(); _closePopovers(); });
    }
    document.addEventListener('click', () => _closePopovers());
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') _closePopovers(); });
  }

  function refresh() { _updateFilterDot(); _updateBellCount(); }
  function getUser() { return _user; }

  /* ---------------- Global search (admin + faculty) ---------------- */
  function _bindSearch() {
    const btn = document.getElementById('searchBtn');
    const modal = document.getElementById('searchModal');
    const input = document.getElementById('searchInput');
    const results = document.getElementById('searchResults');
    const closeBtn = modal?.querySelector('.modal-close');
    if (!btn || !modal || !input || !results || !closeBtn) return;

    let students = [], faculty = [], courses = [];

    async function loadReference() {
      try {
        const [s, f, c] = await Promise.all([
          Store.getItems('students'),
          Store.getItems('faculty'),
          Store.getItems('courses')
        ]);
        students = s; faculty = f; courses = c;
      } catch (_) {
        students = []; faculty = []; courses = [];
      }
    }
    loadReference();

    function escHtml(v) { return Utils.escapeHtml(v ?? ''); }

    function renderResults(query) {
      const q = query.trim().toLowerCase();
      if (!q) {
        results.innerHTML = '';
        return;
      }
      const items = [];

      students.forEach(s => {
        const haystack = `${s.name || ''} ${s.studentId || ''} ${s.course || ''}`.toLowerCase();
        if (haystack.includes(q)) {
          items.push({
            title: escHtml(s.name || '—'),
            subtitle: `${escHtml(s.studentId || '—')} · ${escHtml(s.course || '—')} · Sem ${escHtml(String(s.semester || '—'))}`,
            href: 'students.html',
            icon: 'users'
          });
        }
      });

      faculty.forEach(f => {
        const haystack = `${f.name || ''} ${f.facultyId || ''} ${f.department || ''}`.toLowerCase();
        if (haystack.includes(q)) {
          items.push({
            title: escHtml(f.name || '—'),
            subtitle: `${escHtml(f.facultyId || '—')} · ${escHtml(f.department || '—')}`,
            href: 'faculty.html',
            icon: 'faculty'
          });
        }
      });

      courses.forEach(c => {
        const haystack = `${c.code || ''} ${c.name || ''} ${c.department || ''}`.toLowerCase();
        if (haystack.includes(q)) {
          items.push({
            title: escHtml(c.code || '—'),
            subtitle: `${escHtml(c.name || '—')} · ${escHtml(c.department || '—')}`,
            href: 'courses.html',
            icon: 'courses'
          });
        }
      });

      if (!items.length) {
        results.innerHTML = `<div style="padding:12px; color:var(--text-secondary); font-size:0.86rem; text-align:center;">No results found</div>`;
        return;
      }

      results.innerHTML = items.map(it => `
        <a href="${escHtml(it.href)}" class="notice-item" style="text-decoration:none; color:inherit;">
          <div style="display:flex; align-items:center; gap:10px; padding:10px; border-bottom:1px solid var(--border);">
            <span style="width:32px; height:32px; border-radius:8px; background:var(--surface-2); display:grid; place-items:center; color:var(--text-secondary); flex:none; font-size:0.85rem;">
              ${Icons.get(it.icon, 16)}
            </span>
            <div style="flex:1; min-width:0;">
              <div style="font-size:0.86rem; font-weight:600; color:var(--text); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${it.title}</div>
              <div style="font-size:0.78rem; color:var(--text-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${it.subtitle}</div>
            </div>
          </div>
        </a>
      `).join('');
    }

    let open = false;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      open = !open;
      modal.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        input.focus();
        results.innerHTML = '';
      } else {
        input.value = '';
      }
    });

    closeBtn.addEventListener('click', () => { open = false; modal.hidden = true; btn.setAttribute('aria-expanded', 'false'); input.value = ''; results.innerHTML = ''; });
    modal.addEventListener('click', (e) => { if (e.target === modal) { open = false; modal.hidden = true; btn.setAttribute('aria-expanded', 'false'); input.value = ''; results.innerHTML = ''; } });
    input.addEventListener('input', Utils.debounce((e) => renderResults(e.target.value), 150));
    btn.addEventListener('click', () => { if (open) _closePopovers(); });
  }

  return { init, refresh, getUser, NAV, ACTION_LABEL };
})();
