/**
 * College ERP — Student Heatmaps Module
 * Admin/Faculty: pick a student and view their attendance heatmap.
 * Student: only ever sees their own heatmap (no picker).
 */
const HeatmapsModule = (() => {
  let currentUser = null;
  let mySubjects = [];

  async function init(user) {
    currentUser = user;
    const container = document.getElementById('heatmapsContent');
    if (!container) return;

    if (user.role === 'student') {
      await renderStudentView(container, user);
      return;
    }
    if (user.role === 'faculty') {
      try {
        const fac = await Store.getItemById('faculty', user.linkedId);
        mySubjects = fac && Array.isArray(fac.subjects) ? fac.subjects : [];
      } catch (_) {
        mySubjects = [];
      }
    }
    await renderView(container, user);
  }

  /** Students only ever see their own attendance heatmap (no picker). */
  async function renderStudentView(container, user) {
    container.innerHTML = '<div class="card">' + Utils.stateHTML({ type: 'loading', title: 'Loading your heatmap…' }) + '</div>';
    try {
      const student = await Store.getItemById('students', user.linkedId);
      const attendance = await Store.queryWhere('attendance', 'studentId', '==', user.linkedId);
      container.innerHTML = `<div class="card">
        <div class="card-header">
          <div><h3>${Utils.escapeHtml(student ? student.name : (user.name || 'Your'))}'s Attendance Heatmap</h3>
          <p>Last 26 weeks of attendance activity</p></div>
        </div>
        <div id="heatmapViewer"></div>
      </div>`;
      Heatmap.render('heatmapViewer', attendance, { title: 'Attendance Activity', weeks: 26 });
    } catch (err) {
      container.innerHTML = '<div class="card">' + Utils.errorState(
        Auth.friendlyError(err, 'Could not load your heatmap.'),
        'Retry',
        'id="retryHeatmap"'
      ) + '</div>';
      const retry = document.getElementById('retryHeatmap');
      if (retry) retry.addEventListener('click', () => renderStudentView(container, user));
    }
  }

  /** Attendance visible to the current staff user. */
  async function fetchStudentAttendance(studentId) {
    if (currentUser.role === 'admin') {
      return Store.queryWhere('attendance', 'studentId', '==', studentId);
    }
    // Faculty can only read attendance for their assigned subjects.
    if (!mySubjects.length) return [];
    const batches = await Promise.all(
      mySubjects.map(code => Store.queryWhere('attendance', 'subjectCode', '==', code).catch(() => []))
    );
    return batches.flat().filter(r => r.studentId === studentId);
  }

  async function fetchLastLoginInfo(studentId) {
    // Only admins may read other users' profiles under the security rules.
    if (currentUser.role !== 'admin') return { lastLoginDate: null, inactive: false, known: false };
    try {
      const snapshot = await db.collection('users').where('linkedId', '==', studentId).get();
      if (snapshot.empty) return { lastLoginDate: null, inactive: true, known: true };
      const profile = snapshot.docs[0].data() || {};
      if (!profile.lastLogin) return { lastLoginDate: null, inactive: true, known: true };
      const lastLoginDate = profile.lastLogin.toDate ? profile.lastLogin.toDate() : new Date(profile.lastLogin);
      if (isNaN(lastLoginDate.getTime())) return { lastLoginDate: null, inactive: true, known: true };
      const diffDays = Math.floor((new Date() - lastLoginDate) / (1000 * 60 * 60 * 24));
      return { lastLoginDate, inactive: diffDays >= 7, known: true };
    } catch (_) {
      return { lastLoginDate: null, inactive: false, known: false };
    }
  }

  async function renderView(container, user) {
    container.innerHTML = `<div class="card">${Utils.stateHTML({ type: 'loading', title: 'Loading students…' })}</div>`;
    let students;
    try {
      students = await Store.getItems('students');
    } catch (err) {
      container.innerHTML = `<div class="card">${Utils.errorState(
        Auth.friendlyError(err, 'Could not load students.'),
        'Retry',
        'onclick="HeatmapsModule.reload()"'
      )}</div>`;
      return;
    }
    students = students.slice().sort((a, b) => String(a.studentId || '').localeCompare(String(b.studentId || '')));

    container.innerHTML = `
      <div class="toolbar mb-2">
        <div class="toolbar-left">
          <input type="text" class="search-input" id="searchStudent" placeholder="Search students..." aria-label="Search students">
          <select class="form-control" id="studentSelect" style="width:auto" aria-label="Choose a student">
            <option value="">-- Choose a Student --</option>
          </select>
        </div>
      </div>
      <div class="card" id="heatmapContainerCard" style="display: none;">
        <div class="card-header"><h3 id="studentNameTitle">Student Heatmap</h3></div>
        <div id="heatmapViewer"></div>
      </div>
    `;

    const select = document.getElementById('studentSelect');
    const search = document.getElementById('searchStudent');
    if (!select || !search) return;

    if (!students.length) {
      container.insertAdjacentHTML('beforeend', `<div class="card">${Utils.emptyState('No students found', 'Add students to view their attendance heatmaps.')}</div>`);
      select.disabled = true;
      search.disabled = true;
      return;
    }

    function populateSelect(filter = '') {
      const q = filter.trim().toLowerCase();
      select.innerHTML = '<option value="">-- Choose a Student --</option>';
      students
        .filter(s => !q || `${s.name || ''} ${s.studentId || ''}`.toLowerCase().includes(q))
        .forEach(s => {
          const opt = document.createElement('option');
          opt.value = s.id;
          opt.textContent = `${s.name || 'Student'} (${s.studentId || '—'})`;
          select.appendChild(opt);
        });
      if (!select.options.length) select.innerHTML = '<option value="">No matching students</option>';
    }

    populateSelect();
    search.addEventListener('input', Utils.debounce(() => populateSelect(search.value), 150));

    async function loadStudentHeatmap(studentId) {
      const card = document.getElementById('heatmapContainerCard');
      const viewer = document.getElementById('heatmapViewer');
      const title = document.getElementById('studentNameTitle');
      if (!card || !viewer || !title) return;
      const student = students.find(s => s.id === studentId);
      if (!student) {
        card.style.display = 'none';
        return;
      }
      if (currentUser.role === 'faculty' && !mySubjects.length) {
        title.textContent = `${student.name || 'Student'}'s Attendance Heatmap`;
        card.style.display = 'block';
        viewer.innerHTML = Utils.emptyState('No subjects assigned', 'Ask the administrator to assign subjects to your profile to view attendance.');
        return;
      }
      title.textContent = `${student.name || 'Student'}'s Attendance Heatmap`;
      card.style.display = 'block';
      viewer.innerHTML = Utils.stateHTML({ type: 'loading', title: 'Loading heatmap…' });
      try {
        const [loginInfo, attendance] = await Promise.all([
          fetchLastLoginInfo(studentId),
          fetchStudentAttendance(studentId)
        ]);
        if (loginInfo.known && loginInfo.inactive) {
          viewer.innerHTML = `
            <div id="heatmapInner"></div>
            <div class="empty-state" style="margin-top: 16px; padding: 24px;">
              <div class="state-icon" style="color: var(--danger);">${Icons.get('alert', 26)}</div>
              <p style="color: var(--danger); font-weight: 600;">This student has not signed in for 7+ days.</p>
              ${loginInfo.lastLoginDate
                ? `<p style="font-size: 0.8rem; color: var(--text-secondary);">Last seen: ${Utils.formatDate(loginInfo.lastLoginDate.toISOString())}</p>`
                : '<p style="font-size: 0.8rem; color: var(--text-secondary);">Never logged in</p>'}
            </div>
          `;
          Heatmap.render('heatmapInner', [], { title: 'Attendance Activity (No Recent Login)', weeks: 26 });
        } else {
          viewer.innerHTML = '<div id="heatmapInner"></div>';
          Heatmap.render('heatmapInner', attendance, { title: 'Attendance Activity', weeks: 26 });
        }
      } catch (err) {
        viewer.innerHTML = Utils.errorState(
          Auth.friendlyError(err, 'Could not load the heatmap.'),
          'Retry',
          'id="retrySelectedHeatmap"'
        );
        const retry = document.getElementById('retrySelectedHeatmap');
        if (retry) retry.addEventListener('click', () => loadStudentHeatmap(studentId));
      }
    }

    select.addEventListener('change', (e) => {
      const studentId = e.target.value;
      const card = document.getElementById('heatmapContainerCard');
      if (!studentId) {
        if (card) card.style.display = 'none';
        return;
      }
      loadStudentHeatmap(studentId);
    });
  }

  function reload() {
    if (currentUser) init(currentUser);
  }

  return { init, reload };
})();
