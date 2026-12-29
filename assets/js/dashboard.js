/**
 * College ERP — Dashboard Module (Firestore, Pulse Lab design)
 * Role-based overview dashboards: admin / faculty / student.
 * Every number comes from Firestore. Gradient cards, score card,
 * donut chart, next steps, semester filter, attendance band, printable report.
 */
const DashboardModule = (() => {
  const CHART = {
    safe: '#1C825B',
    shortage: '#F6C58B',
    critical: '#E06472',
    paid: '#1C825B',
    partial: '#F6C58B',
    unpaid: '#E06472'
  };

  /** Escape user-entered values before inserting into HTML. */
  function esc(v) { return Utils.escapeHtml(v ?? ''); }

  /** Attendance band: Critical <50%, Shortage 50–74%, Safe ≥75%. */
  function attendanceBand(pct) {
    if (pct >= 75) return 'safe';
    if (pct >= 50) return 'shortage';
    return 'critical';
  }
  function bandLabel(band) { return { safe: 'Safe', shortage: 'Shortage', critical: 'Critical' }[band] || '—'; }
  function bandColor(band) { return CHART[band] || '#999'; }

  /* ---------------- Semester filter ---------------- */
  function readFilters() {
    try { return JSON.parse(sessionStorage.getItem('erp_filters') || '{}') || {}; } catch (_) { return {}; }
  }
  function getSemester() { return readFilters().semester || ''; }
  function setSemester(semester) {
    const f = readFilters();
    if (semester) f.semester = semester; else delete f.semester;
    sessionStorage.setItem('erp_filters', JSON.stringify(f));
    document.querySelectorAll('.page-content').forEach(el =>
      el.dispatchEvent(new CustomEvent('erp:filters-change', { bubbles: true, detail: f })));
  }

  /** Build subjectCode -> semester map from courses. */
  async function subjectSemesterMap() {
    const courses = await Store.getItems('courses');
    const map = new Map();
    courses.forEach(c => { if (c.code) map.set(String(c.code), String(c.semester || '')); });
    return map;
  }

  /* ---------------- Chart helpers ---------------- */
  let _chartInstances = [];
  function destroyCharts() { _chartInstances.forEach(c => { try { c.destroy(); } catch (_) {} }); _chartInstances = []; }

  function makeDonut(canvasId, labels, data, colors, centerValue, centerLabel) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;
    const chart = new Chart(ctx, {
      type: 'doughnut',
      data: { labels, datasets: [{ data, backgroundColor: colors, borderWidth: 0, spacing: 4 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        cutout: '78%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(23, 23, 22, 0.9)',
            titleFont: { size: 12, weight: '600', family: 'Outfit' },
            bodyFont: { size: 12, family: 'Outfit' },
            padding: { top: 8, bottom: 8, left: 12, right: 12 },
            callbacks: {
              label: (c) => {
                const total = c.dataset.data.reduce((a, b) => a + b, 0);
                const pct = total ? Math.round((c.parsed / total) * 100) : 0;
                return `${c.label}: ${c.parsed} (${pct}%)`;
              }
            }
          }
        },
        animation: { animateRotate: true, duration: 900 }
      },
      plugins: [{
        id: 'centerText',
        afterDraw(ch) {
          const { ctx, width, height } = ch;
          const meta = ch.getDatasetMeta(0);
          const active = ch.getActiveElements();
          let showLabel = centerLabel || 'Total';
          let showValue = centerValue;
          if (active.length > 0) {
            const idx = active[0].index;
            showLabel = ch.data.labels[idx];
            showValue = ch.data.datasets[0].data[idx];
          }
          ctx.save();
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text').trim() || '#171716';
          ctx.font = `700 20px 'Outfit', sans-serif`;
          ctx.fillText(showValue, width / 2, height / 2 - 6);
          ctx.font = `400 11px 'Outfit', sans-serif`;
          ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary').trim() || '#65655F';
          ctx.fillText(showLabel, width / 2, height / 2 + 14);
          ctx.restore();
        }
      }]
    });
    _chartInstances.push(chart);
    return chart;
  }

  function makeBar(canvasId, labels, data, color) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;
    const chart = new Chart(ctx, {
      type: 'bar',
      data: { labels, datasets: [{ label: 'Value', data, backgroundColor: color, borderRadius: 6 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, max: 100, ticks: { stepSize: 25, font: { size: 11, family: 'Outfit' } } }, x: { ticks: { font: { size: 11, family: 'Outfit' } } } },
        plugins: { legend: { display: false } },
        animation: { duration: 700 }
      }
    });
    _chartInstances.push(chart);
    return chart;
  }

  function makeLine(canvasId, labels, data, color) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;
    const chart = new Chart(ctx, {
      type: 'line',
      data: { labels, datasets: [{ label: 'Value', data, borderColor: color, backgroundColor: color + '22', borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, fill: true, tension: 0.3 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, max: 100, ticks: { stepSize: 25, font: { size: 11, family: 'Outfit' } } }, x: { ticks: { font: { size: 11, family: 'Outfit' } } } },
        plugins: { legend: { display: false } },
        animation: { duration: 700 }
      }
    });
    _chartInstances.push(chart);
    return chart;
  }

  /* ---------------- Shared layout pieces ---------------- */
  function pageHeading(title, sub, controlsHtml = '') {
    return `
      <div class="page-heading">
        <div>
          <h1>${esc(title)}</h1>
          ${sub ? `<p>${esc(sub)}</p>` : ''}
        </div>
        <div class="dashboard-controls">${controlsHtml}</div>
      </div>`;
  }

  function semesterSelector() {
    const sem = getSemester();
    const options = [1, 2, 3, 4, 5, 6, 7, 8].map(n =>
      `<option value="${n}"${String(sem) === String(n) ? ' selected' : ''}>Semester ${n}</option>`).join('');
    return `
      <div class="sem-select-wrap">
        <label class="field-label" for="dashSemester">Semester</label>
        <select id="dashSemester" class="form-control" style="width:150px; min-height:40px;">
          <option value=""${!sem ? ' selected' : ''}>All semesters</option>
          ${options}
        </select>
      </div>`;
  }

  function gradCard(label, value, unit, variant, status, statusLabel, iconName) {
    const band = status ? ` <span class="status-chip" style="background:${bandColor(status)}; color:#fff;">${esc(bandLabel(status))}</span>` : '';
    return `
      <article class="grad-card ${variant}">
        <div>
          <div class="grad-label">${esc(label)}${band}</div>
          <div class="grad-value">${esc(value)}<span class="grad-unit">${esc(unit)}</span></div>
        </div>
        <div class="grad-icon">${Icons.get(iconName, 20)}</div>
      </article>`;
  }

  function scoreCard(title, score, max, subtitle, formula, iconName) {
    return `
      <article class="grad-card grad-violet" style="min-height:260px;">
        <div>
          <div class="grad-label">${esc(title)}</div>
          <div class="grad-value">${esc(score)}<span class="grad-unit"> / ${esc(max)}</span></div>
          <div class="grad-sub">${esc(subtitle)}</div>
          <button type="button" class="btn-icon btn-sm" aria-label="Score formula" title="${esc(formula)}" style="margin-top:8px;">
            ${Icons.get('info', 14)}
          </button>
        </div>
        <div class="grad-icon">${Icons.get(iconName, 24)}</div>
      </article>`;
  }

  function nextStepsRow(items) {
    if (!items.length) return '';
    return `
      <div class="card mt-3">
        <div class="card-header"><h3>Next steps</h3></div>
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${items.map(it => `
            <div style="display:flex; align-items:center; gap:10px; padding:10px 12px; border:1px solid var(--border); border-radius:14px; background:var(--surface-2);">
              ${Icons.get(it.icon || 'arrow-right', 16)}
              <div style="flex:1;">
                <div style="font-size:0.86rem; font-weight:600; color:var(--text);">${esc(it.title)}</div>
                <div style="font-size:0.78rem; color:var(--text-secondary);">${esc(it.detail)}</div>
              </div>
              ${it.href ? `<a href="${esc(it.href)}" class="btn btn-sm btn-primary" style="white-space:nowrap;">${esc(it.label || 'Go')}</a>` : ''}
            </div>
          `).join('')}
        </div>
      </div>`;
  }

  function stateCard(title, message, type = 'empty', actionLabel = '', actionAttrs = '') {
    return `<div class="card">${Utils.stateHTML({ type, title, message, actionLabel, actionAttrs })}</div>`;
  }

  /* Campus illustration with 3 clickable hotspots */
  function campusCard(hotspots) {
    return `
      <div class="card mt-3">
        <div class="card-header"><h3>Campus overview</h3><p style="margin:3px 0 0;font-size:0.82rem;color:var(--text-secondary);">Quick access to key areas</p></div>
        <div style="position:relative; width:100%; max-width:620px; margin:16px auto 0; min-height:240px;">
          <svg width="100%" height="240" viewBox="0 0 620 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Campus overview with quick-access hotspots" style="border-radius:18px; overflow:hidden; background:var(--surface-2); display:block; margin:0 auto;">
            <rect x="0" y="0" width="620" height="240" fill="var(--surface)" />
            <!-- Main building -->
            <rect x="40" y="70" width="260" height="120" rx="10" fill="var(--surface-3)" stroke="var(--border)" stroke-width="1"/>
            <rect x="70" y="95" width="60" height="30" rx="4" fill="#171716" fill-opacity="0.1"/>
            <rect x="150" y="95" width="60" height="30" rx="4" fill="#171716" fill-opacity="0.1"/>
            <rect x="230" y="95" width="60" height="30" rx="4" fill="#171716" fill-opacity="0.1"/>
            <!-- Side wing -->
            <rect x="330" y="100" width="160" height="80" rx="8" fill="var(--surface-3)" stroke="var(--border)" stroke-width="1"/>
            <rect x="360" y="115" width="40" height="20" rx="3" fill="#171716" fill-opacity="0.1"/>
            <rect x="420" y="115" width="40" height="20" rx="3" fill="#171716" fill-opacity="0.1"/>
            <!-- Ground -->
            <rect x="0" y="190" width="620" height="50" fill="#F5F5F3"/>
            <!-- Hotspots -->
            ${hotspots.map(h => `
              <a href="${esc(h.href)}" style="text-decoration:none; display:block;">
                <circle class="campus-hotspot" cx="${h.x}" cy="${h.y}" r="22" fill="var(--primary)" style="cursor:pointer; transition:opacity 0.2s;" onmouseover="this.style.opacity='0.75'" onmouseout="this.style.opacity='1'"/>
                <text x="${h.x}" y="${h.y + 5}" text-anchor="middle" fill="#fff" font-family="var(--font)" font-size="10" font-weight="600" pointer-events="none">${esc(h.label)}</text>
              </a>
            `).join('')}
          </svg>
          <div style="margin-top:12px; display:flex; justify-content:center; gap:18px; font-size:0.82rem; color:var(--text-secondary); flex-wrap:wrap;">
            ${hotspots.map(h => `<span style="display:flex;align-items:center;gap:6px;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--primary);"></span>${esc(h.title)}</span>`).join('')}
          </div>
        </div>
      </div>`;
  }

  /* ---------------- ADMIN ---------------- */
  async function renderAdminDashboard(container) {
    destroyCharts();
    const semester = getSemester();

    const [students, faculty, courses, attendance, fees] = await Promise.all([
      Store.getItems('students'),
      Store.getItems('faculty'),
      Store.getItems('courses'),
      Store.getItems('attendance'),
      Store.getItems('fees')
    ]);

    const totalStudents = students.length;
    const totalFaculty = faculty.length;
    const totalCourses = courses.length;

    // College attendance
    const totalPresent = attendance.filter(a => a.status === 'present').length;
    const attendancePct = attendance.length ? Math.round((totalPresent / attendance.length) * 100) : 0;
    const band = attendanceBand(attendancePct);

    // Fees
    const totalExpected = fees.reduce((s, f) => s + (Number(f.expected) || 0), 0);
    const totalCollected = fees.reduce((s, f) => s + (Number(f.collected) || 0), 0);
    const feePct = totalExpected ? Math.round((totalCollected / totalExpected) * 100) : 0;
    const paidCount = fees.filter(f => f.status === 'paid').length;
    const partialCount = fees.filter(f => f.status === 'partial').length;
    const unpaidCount = fees.filter(f => f.status === 'unpaid').length;

    // Subjects with low attendance (< 75%)
    const subjStats = {};
    courses.forEach(c => { subjStats[c.code] = { name: c.name, present: 0, total: 0 }; });
    attendance.forEach(a => {
      if (subjStats[a.subjectCode]) {
        subjStats[a.subjectCode].total++;
        if (a.status === 'present') subjStats[a.subjectCode].present++;
      }
    });
    const lowSubj = Object.entries(subjStats)
      .filter(([code, s]) => s.total > 0 && Math.round((s.present / s.total) * 100) < 75)
      .map(([code, s]) => ({ code, name: s.name, pct: Math.round((s.present / s.total) * 100) }));

    // Students inactive 7+ days (no attendance in last 7 days)
    const today = new Date(Utils.today());
    const sevenDaysAgo = new Date(today); sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentDates = new Set();
    attendance.forEach(a => { if (a.date) recentDates.add(a.date); });
    const inactiveStudents = students.filter(s => {
      const hasRecent = attendance.some(a => a.studentId === s.studentId && a.date && new Date(a.date) >= sevenDaysAgo);
      return !hasRecent;
    }).slice(0, 5);

    const heading = pageHeading('College overview', `Institution snapshot • ${Utils.formatDate(today)}`, semesterSelector());
    const cards = `
      <div class="grad-row">
        ${gradCard('Total students', totalStudents, '', 'grad-lavender', null, null, 'users')}
        ${gradCard('Faculty + courses', `${totalFaculty} / ${totalCourses}`, '', 'grad-teal', null, null, 'courses')}
        ${gradCard('College attendance', `${attendancePct}%`, '', 'grad-periwinkle', band, bandLabel(band), 'attendance')}
        ${gradCard('Fees collected', Utils.formatCurrency(totalCollected), `of ${Utils.formatCurrency(totalExpected)}`, 'grad-rose', feePct >= 75 ? 'safe' : feePct >= 50 ? 'shortage' : 'critical', null, 'wallet')}
      </div>`;

    const score = scoreCard('Fee collection', feePct, 100, 'Collected vs expected across all fee records',
      'Fee collection % = total collected ÷ total expected × 100', 'chart');

    const donutLabels = ['Paid', 'Partial', 'Unpaid'];
    const donutData = [paidCount, partialCount, unpaidCount];
    const donutColors = [CHART.paid, CHART.partial, CHART.unpaid];
    const donutTotal = paidCount + partialCount + unpaidCount;

    const nextSteps = [];
    if (unpaidCount > 0) nextSteps.push({
      title: 'Overdue fees',
      detail: `${unpaidCount} fee record${unpaidCount !== 1 ? 's' : ''} unpaid`,
      href: 'fees.html', label: 'View fees', icon: 'alert'
    });
    if (lowSubj.length > 0) nextSteps.push({
      title: 'Low attendance subjects',
      detail: `${lowSubj.length} subject${lowSubj.length !== 1 ? 's' : ''} below 75%`,
      href: 'attendance.html', label: 'Review', icon: 'attendance'
    });
    if (inactiveStudents.length > 0) nextSteps.push({
      title: 'Inactive students',
      detail: `${inactiveStudents.length} student${inactiveStudents.length !== 1 ? 's' : ''} with no attendance in 7+ days`,
      href: 'students.html', label: 'View students', icon: 'users'
    });

    container.innerHTML = `
      ${heading}
      ${cards}
      <div class="score-row" style="display:flex; gap:32px; flex-wrap:wrap; margin-bottom:24px;">
        <div style="flex:1; min-width:260px;">${score}</div>
        <div style="flex:1; min-width:260px;">
          <div class="grad-card grad-violet" style="min-height:260px; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="grad-label">Fee status distribution</div>
              <div style="position:relative; height:160px; width:100%;">
                <canvas id="adminFeeDonut"></canvas>
              </div>
            </div>
            <div style="display:flex; justify-content:space-between; padding-top:8px; font-size:0.72rem; color:var(--text-secondary); gap:12px;">
              <div style="display:flex; align-items:center; gap:5px;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.paid};"></span>Paid ${paidCount}</div>
              <div style="display:flex; align-items:center; gap:5px;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.partial};"></span>Partial ${partialCount}</div>
              <div style="display:flex; align-items:center; gap:5px;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.unpaid};"></span>Unpaid ${unpaidCount}</div>
            </div>
          </div>
        </div>
      </div>
      ${nextStepsRow(nextSteps)}
      ${campusCard([
        { x: 170, y: 130, label: 'Students', href: 'students.html', title: 'Student records' },
        { x: 410, y: 140, label: 'Faculty', href: 'faculty.html', title: 'Faculty members' },
        { x: 100, y: 175, label: 'Courses', href: 'courses.html', title: 'Course catalogue' }
      ])}
      <div class="card mt-3">
        <div class="card-header"><h3>Attendance band</h3><p style="margin:3px 0 0;font-size:0.82rem;color:var(--text-secondary);">College-wide attendance: ${attendancePct}% — ${bandLabel(band)}</p></div>
        <div style="height:34px; background:var(--surface-2); border:1px solid var(--border); border-radius:16px; overflow:hidden; position:relative; margin-top:10px;">
          <div style="position:absolute; left:0; top:0; bottom:0; width:50%; background:${CHART.critical}44;"></div>
          <div style="position:absolute; left:50%; top:0; bottom:0; width:25%; background:${CHART.shortage}44;"></div>
          <div style="position:absolute; left:75%; top:0; bottom:0; width:25%; background:${CHART.safe}44;"></div>
          <div style="position:absolute; left:${Math.min(Math.max(attendancePct, 0), 100)}%; top:0; bottom:0; width:2px; background:#171716; z-index:2; box-shadow:0 0 4px rgba(0,0,0,0.4);"></div>
          <div style="position:absolute; top:50%; left:50%; transform:translate(-50%, -50%); font-size:0.78rem; font-weight:600; color:var(--text-secondary); pointer-events:none; z-index:3;">
            Critical &lt;50% · Shortage 50–74% · Safe ≥75%
          </div>
        </div>
      </div>
    `;

    // Render charts after DOM is in place
    makeDonut('adminFeeDonut', donutLabels, donutData, donutColors, donutTotal, 'Fee records');

    // Semester selector binding
    const sel = document.getElementById('dashSemester');
    if (sel) sel.addEventListener('change', (e) => setSemester(e.target.value));
  }

  /* ---------------- FACULTY ---------------- */
  async function renderFacultyDashboard(container, user) {
    destroyCharts();
    const semester = getSemester();

    const facultyProfile = await Store.getItemById('faculty', user.linkedId);
    const mySubjects = Array.isArray(facultyProfile && facultyProfile.subjects) ? facultyProfile.subjects : [];
    const courses = await Store.getItems('courses');
    const myCourses = courses.filter(c => mySubjects.includes(c.code));

    // Attendance for own subjects
    let attendance = [];
    if (mySubjects.length) {
      const subjectPromises = mySubjects.map(code => Store.queryWhere('attendance', 'subjectCode', '==', code));
      const results = await Promise.all(subjectPromises);
      attendance = results.flat();
    }
    const totalPresent = attendance.filter(a => a.status === 'present').length;
    const attendancePct = attendance.length ? Math.round((totalPresent / attendance.length) * 100) : 0;

    // Grades for own subjects
    let grades = [];
    if (mySubjects.length) {
      const gradePromises = mySubjects.map(code => Store.queryWhere('grades', 'subjectCode', '==', code));
      const gradeResults = await Promise.all(gradePromises);
      grades = gradeResults.flat();
    }
    const avgMarks = grades.length ? Math.round(grades.reduce((s, g) => s + (Number(g.marks) || 0), 0) / grades.length) : 0;

    // Submissions awaiting review
    let submissions = [];
    if (mySubjects.length) {
      const subPromises = mySubjects.map(code => Store.queryWhere('submissions', 'subjectCode', '==', code));
      const subResults = await Promise.all(subPromises);
      submissions = subResults.flat();
    }
    const pendingReview = submissions.filter(s => s.status === 'Submitted').length;

    // Classes today from timetable
    const todayStr = Utils.today();
    const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()];
    const timetable = await Store.queryWheres('timetable', [['day', '==', weekday]]);
    const todayClasses = timetable.filter(slot => mySubjects.includes(slot.subjectCode));

    const heading = pageHeading('Faculty overview', `${esc(user.name || user.email)} • ${esc(facultyProfile && facultyProfile.facultyId || '')} • ${Utils.formatDate(new Date())}`, semesterSelector());
    const cards = `
      <div class="grad-row">
        ${gradCard('Average attendance', `${attendancePct}%`, `across ${mySubjects.length} subject${mySubjects.length !== 1 ? 's' : ''}`, 'grad-lavender', attendanceBand(attendancePct), null, 'attendance')}
        ${gradCard('Average marks', `${avgMarks}`, `across ${grades.length} grade${grades.length !== 1 ? 's' : ''}`, 'grad-teal', null, null, 'grades')}
        ${gradCard('Awaiting review', pendingReview, 'submissions', 'grad-periwinkle', null, null, 'clipboard-check')}
        ${gradCard('Classes today', todayClasses.length, weekday, 'grad-rose', null, null, 'timetable')}
      </div>`;

    const score = scoreCard('Overall class attendance', attendancePct, 100,
      `Average attendance across ${mySubjects.length} assigned subject${mySubjects.length !== 1 ? 's' : ''}`,
      'Overall class attendance % = present ÷ total × 100 across your subjects', 'chart');

    // Donut: students safe / shortage / critical based on attendance
    // Get distinct students in own subject attendance
    const studentIds = [...new Set(attendance.map(a => a.studentId))];
    const studentBands = studentIds.map(sid => {
      const sRecs = attendance.filter(a => a.studentId === sid);
      const pct = sRecs.length ? Math.round((sRecs.filter(a => a.status === 'present').length / sRecs.length) * 100) : 0;
      return attendanceBand(pct);
    });
    const safeCount = studentBands.filter(b => b === 'safe').length;
    const shortageCount = studentBands.filter(b => b === 'shortage').length;
    const criticalCount = studentBands.filter(b => b === 'critical').length;

    const nextSteps = [];
    if (todayClasses.length > 0) nextSteps.push({
      title: "Mark today's attendance",
      detail: `${todayClasses.length} class${todayClasses.length !== 1 ? 'es' : ''} today`,
      href: 'attendance.html', label: 'Mark attendance', icon: 'attendance'
    });
    if (pendingReview > 0) nextSteps.push({
      title: 'Review submissions',
      detail: `${pendingReview} submission${pendingReview !== 1 ? 's' : ''} awaiting review`,
      href: 'assignments.html', label: 'Review', icon: 'clipboard-check'
    });
    const missingMarks = grades.filter(g => g.marks == null || g.marks === '').length;
    if (missingMarks > 0) nextSteps.push({
      title: 'Enter missing marks',
      detail: `${missingMarks} grade entr${missingMarks !== 1 ? 'ies' : 'y'} without marks`,
      href: 'grades.html', label: 'Enter marks', icon: 'grades'
    });

    container.innerHTML = `
      ${heading}
      ${cards}
      <div class="score-row" style="display:flex; gap:32px; flex-wrap:wrap; margin-bottom:24px;">
        <div style="flex:1; min-width:260px;">${score}</div>
        <div style="flex:1; min-width:260px;">
          <div class="grad-card grad-violet" style="min-height:260px; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="grad-label">Student attendance distribution</div>
              <div style="position:relative; height:160px; width:100%;">
                <canvas id="facultyStudentDonut"></canvas>
              </div>
            </div>
            <div style="display:flex; justify-content:space-between; padding-top:10px; font-size:0.78rem; color:var(--text-secondary); gap:16px;">
              <div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.safe};margin-right:6px;"></span>Safe ${safeCount}</div>
              <div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.shortage};margin-right:6px;"></span>Shortage ${shortageCount}</div>
              <div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.critical};margin-right:6px;"></span>Critical ${criticalCount}</div>
            </div>
          </div>
        </div>
      </div>
      ${nextStepsRow(nextSteps)}
      ${campusCard([
        { x: 170, y: 130, label: 'Attendance', href: 'attendance.html', title: 'Mark attendance' },
        { x: 410, y: 140, label: 'Grades', href: 'grades.html', title: 'Enter marks' },
        { x: 100, y: 175, label: 'Assignments', href: 'assignments.html', title: 'Review submissions' }
      ])}
    `;

    makeDonut('facultyStudentDonut', ['Safe', 'Shortage', 'Critical'], [safeCount, shortageCount, criticalCount],
      [CHART.safe, CHART.shortage, CHART.critical], safeCount + shortageCount + criticalCount, 'Students');

    const sel = document.getElementById('dashSemester');
    if (sel) sel.addEventListener('change', (e) => setSemester(e.target.value));
  }

  /* ---------------- STUDENT ---------------- */
  async function renderStudentDashboard(container, user) {
    destroyCharts();
    const semester = getSemester();

    const student = await Store.getItemById('students', user.linkedId);
    const myCourse = String(user.course || (student && student.course) || '');
    const mySemester = String(user.semester || (student && student.semester) || '');

    const [attendance, grades, fees, exams] = await Promise.all([
      Store.queryWhere('attendance', 'studentId', '==', user.linkedId),
      Store.queryWhere('grades', 'studentId', '==', user.linkedId),
      Store.queryWhere('fees', 'studentId', '==', user.linkedId),
      (myCourse && mySemester) ? Store.queryWheres('exams', [['course', '==', myCourse], ['semester', '==', mySemester]]) : Promise.resolve([])
    ]);

    const present = attendance.filter(a => a.status === 'present').length;
    const attendancePct = attendance.length ? Math.round((present / attendance.length) * 100) : 0;
    const band = attendanceBand(attendancePct);

    // Average marks
    const validGrades = grades.filter(g => g.marks != null && g.marks !== '');
    const avgMarks = validGrades.length ? Math.round(validGrades.reduce((s, g) => s + Number(g.marks), 0) / validGrades.length) : 0;

    // Last 4 test scores (by date)
    const sortedGrades = [...grades].sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return db - da;
    });
    const last4 = sortedGrades.slice(0, 4);

    // Fee balance
    const feeRecord = fees.length ? fees[0] : null;
    const feeExpected = feeRecord ? Number(feeRecord.expected || 0) : 0;
    const feeCollected = feeRecord ? Number(feeRecord.collected || 0) : 0;
    const feeBalance = feeExpected - feeCollected;
    const feePct = feeExpected ? Math.round((feeCollected / feeExpected) * 100) : 0;

    // Assignments for academic score (on-time submissions)
    let assignments = [];
    let submissions = [];
    if (myCourse && mySemester) {
      assignments = await Store.queryWheres('assignments', [['course', '==', myCourse], ['semester', '==', mySemester]]);
      submissions = await Store.queryWhere('submissions', 'studentId', '==', user.linkedId);
    }
    const subMap = {};
    submissions.forEach(s => { subMap[s.assignmentId] = s; });
    let onTimeCount = 0, dueCount = 0;
    assignments.forEach(a => {
      const sub = subMap[a.id];
      if (sub && sub.status === 'Submitted') {
        dueCount++;
        if (sub.submittedAt) {
          const subDate = sub.submittedAt.toDate ? sub.submittedAt.toDate() : new Date(sub.submittedAt);
          const dueDate = new Date(a.due + 'T23:59:59+05:30');
          if (subDate <= dueDate) onTimeCount++;
        }
      } else if (sub) {
        dueCount++;
      }
    });
    const onTimePct = dueCount ? Math.round((onTimeCount / dueCount) * 100) : 0;

    // Academic score = 50% attendance + 35% avg marks + 15% on-time (reweight if missing data)
    const parts = [];
    if (attendance.length > 0) parts.push({ w: 0.5, v: attendancePct });
    if (validGrades.length > 0) parts.push({ w: 0.35, v: avgMarks });
    if (dueCount > 0) parts.push({ w: 0.15, v: onTimePct });
    let academicScore = 0;
    let totalWeight = 0;
    parts.forEach(p => { academicScore += p.w * p.v; totalWeight += p.w; });
    if (totalWeight > 0) academicScore = Math.round(academicScore / totalWeight);

    // Donut: subjects safe / shortage / critical
    const subjStats = {};
    attendance.forEach(a => {
      if (!subjStats[a.subjectCode]) subjStats[a.subjectCode] = { present: 0, total: 0 };
      subjStats[a.subjectCode].total++;
      if (a.status === 'present') subjStats[a.subjectCode].present++;
    });
    const safeSubj = Object.values(subjStats).filter(s => s.total > 0 && Math.round((s.present / s.total) * 100) >= 75).length;
    const shortageSubj = Object.values(subjStats).filter(s => s.total > 0 && Math.round((s.present / s.total) * 100) >= 50 && Math.round((s.present / s.total) * 100) < 75).length;
    const criticalSubj = Object.values(subjStats).filter(s => s.total > 0 && Math.round((s.present / s.total) * 100) < 50).length;

    // Next steps
    const nextSteps = [];
    // Low attendance subject
    const lowSubj = Object.entries(subjStats).filter(([code, s]) => s.total > 0 && Math.round((s.present / s.total) * 100) < 75);
    if (lowSubj.length > 0) {
      const [code, s] = lowSubj[0];
      const currentPct = Math.round((s.present / s.total) * 100);
      const needed = Math.ceil(((0.75 * (s.total + 1)) - s.present) / 1); // approx classes needed
      nextSteps.push({
        title: `Boost attendance in ${esc(code)}`,
        detail: `${currentPct}% — about ${needed > 0 ? needed : 0} more class${needed !== 1 ? 'es' : ''} to reach 75%`,
        href: 'attendance.html', label: 'View', icon: 'attendance'
      });
    }
    // Next assignment due
    const upcomingAssignments = assignments.filter(a => {
      const sub = subMap[a.id];
      return !sub || sub.status !== 'Submitted';
    }).sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime());
    if (upcomingAssignments.length > 0) {
      nextSteps.push({
        title: `Submit "${esc(upcomingAssignments[0].title)}"`,
        detail: `Due ${Utils.formatDate(upcomingAssignments[0].due)}`,
        href: 'assignments.html', label: 'Submit', icon: 'assignments'
      });
    }
    // Next exam
    const upcomingExams = exams.filter(e => new Date(e.date) >= new Date(todayStr)).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    if (upcomingExams.length > 0) {
      nextSteps.push({
        title: `Prepare for ${esc(upcomingExams[0].examType)}`,
        detail: `${esc(upcomingExams[0].subjectCode)} on ${Utils.formatDate(upcomingExams[0].date)}`,
        href: 'exams.html', label: 'View', icon: 'exams'
      });
    }
    // Pending fee
    if (feeRecord && feeRecord.status !== 'paid') {
      nextSteps.push({
        title: 'Clear pending fee',
        detail: `Balance ${Utils.formatCurrency(feeBalance)}`,
        href: 'fees.html', label: 'Pay fee', icon: 'wallet'
      });
    }

    const heading = pageHeading('Student overview', `${esc(user.name || user.email)} • ${esc(student && student.studentId || '')} • ${Utils.formatDate(new Date())}`, semesterSelector());

    // Monthly attendance bars (last 6 months)
    const monthLabels = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'];
    const monthData = monthLabels.map(() => 0);
    attendance.forEach(a => {
      if (!a.date) return;
      const d = new Date(a.date + 'T00:00:00+05:30');
      const m = d.getMonth();
      const idx = monthLabels.indexOf(d.toLocaleDateString('en-US', { month: 'short' }));
      if (idx >= 0) monthData[idx] = Math.round(((monthData[idx] || 0) + (a.status === 'present' ? 1 : 0)) / 1);
    });
    // Simple per-month % (recalculate properly)
    const monthStats = monthLabels.map(() => ({ present: 0, total: 0 }));
    attendance.forEach(a => {
      if (!a.date) return;
      const d = new Date(a.date + 'T00:00:00+05:30');
      const m = d.getMonth();
      const idx = monthLabels.indexOf(d.toLocaleDateString('en-US', { month: 'short' }));
      if (idx >= 0) {
        monthStats[idx].total++;
        if (a.status === 'present') monthStats[idx].present++;
      }
    });
    const monthPcts = monthStats.map(ms => ms.total ? Math.round((ms.present / ms.total) * 100) : 0);

    const cards = `
      <div class="grad-row">
        ${gradCard('Attendance', `${attendancePct}%`, 'this semester', 'grad-lavender', band, null, 'attendance')}
        ${gradCard('Average marks', `${avgMarks}`, '/ 100', 'grad-teal', null, null, 'grades')}
        ${gradCard('Last 4 tests', last4.length, 'scores', 'grad-periwinkle', null, null, 'file-text')}
        ${gradCard('Fee balance', Utils.formatCurrency(feeBalance), `of ${Utils.formatCurrency(feeExpected)}`, 'grad-rose', feePct >= 75 ? 'safe' : feePct >= 50 ? 'shortage' : 'critical', null, 'wallet')}
      </div>`;

    const score = scoreCard('Academic score', academicScore, 100,
      '50% attendance + 35% average marks + 15% on-time assignments',
      'Academic score = 50% attendance + 35% average marks + 15% assignments submitted on time. If a part has no data, the others are reweighted.', 'cap');

    // Donut legend
    const donutTotal = safeSubj + shortageSubj + criticalSubj;

    const heatmapCard = `
      <div class="card mt-3">
        <div class="card-header"><h3>Attendance heatmap</h3><p style="margin:3px 0 0;font-size:0.82rem;color:var(--text-secondary);">Last 20 weeks — hover a day for details</p></div>
        <div id="studentHeatmap" style="min-height:260px;"></div>
      </div>`;

    container.innerHTML = `
      ${heading}
      ${cards}
      <div class="score-row" style="display:flex; gap:32px; flex-wrap:wrap; margin-bottom:24px;">
        <div style="flex:1; min-width:260px;">${score}</div>
        <div style="flex:1; min-width:260px;">
          <div class="grad-card grad-violet" style="min-height:260px; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <div class="grad-label">Subjects by attendance band</div>
              <div style="position:relative; height:160px; width:100%;">
                <canvas id="studentSubjectDonut"></canvas>
              </div>
            </div>
            <div style="display:flex; justify-content:space-between; padding-top:10px; font-size:0.78rem; color:var(--text-secondary); gap:16px;">
              <div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.safe};margin-right:6px;"></span>Safe ${safeSubj}</div>
              <div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.shortage};margin-right:6px;"></span>Shortage ${shortageSubj}</div>
              <div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${CHART.critical};margin-right:6px;"></span>Critical ${criticalSubj}</div>
            </div>
          </div>
        </div>
      </div>
      ${heatmapCard}
      ${nextStepsRow(nextSteps)}
      ${campusCard([
        { x: 170, y: 130, label: 'Attendance', href: 'attendance.html', title: 'Track attendance' },
        { x: 410, y: 140, label: 'Grades', href: 'grades.html', title: 'View grades' },
        { x: 100, y: 175, label: 'Fees', href: 'fees.html', title: 'Check fees' }
      ])}
      <div class="card mt-3" style="display:flex; gap:16px; flex-wrap:wrap;">
        <div style="flex:1; min-width:280px;">
          <div class="card-header"><h3>Monthly attendance</h3></div>
          <div style="position:relative; height:160px; width:100%;"><canvas id="studentMonthChart"></canvas></div>
        </div>
        <div style="flex:1; min-width:280px;">
          <div class="card-header"><h3>Average marks trend</h3></div>
          <div style="position:relative; height:160px; width:100%;"><canvas id="studentMarksChart"></canvas></div>
        </div>
        <div style="flex:1; min-width:280px;">
          <div class="card-header"><h3>Last 4 test scores</h3></div>
          <div style="position:relative; height:160px; width:100%;"><canvas id="studentLollipopChart"></canvas></div>
        </div>
      </div>
    `;

    // Charts
    makeDonut('studentSubjectDonut', ['Safe', 'Shortage', 'Critical'], [safeSubj, shortageSubj, criticalSubj],
      [CHART.safe, CHART.shortage, CHART.critical], donutTotal, 'Subjects');
    makeBar('studentMonthChart', monthLabels, monthPcts, CHART.safe);
    makeLine('studentMarksChart', monthLabels, Array(6).fill(avgMarks), CHART.safe);

    // Lollipop (horizontal bar) for last 4 scores
    const lollipopCtx = document.getElementById('studentLollipopChart');
    if (lollipopCtx && last4.length) {
      const labels = last4.map(g => `${esc(g.subjectCode)} · ${esc(g.examType)}`);
      const data = last4.map(g => Number(g.marks || 0));
      const chart = new Chart(lollipopCtx, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Marks', data, backgroundColor: CHART.safe, borderRadius: 4 }] },
        options: {
          indexAxis: 'y',
          responsive: true, maintainAspectRatio: false,
          scales: { x: { beginAtZero: true, max: 100, ticks: { font: { size: 11, family: 'Outfit' } } }, y: { ticks: { font: { size: 11, family: 'Outfit' } } } },
          plugins: { legend: { display: false } },
          animation: { duration: 700 }
        }
      });
      _chartInstances.push(chart);
    } else if (lollipopCtx) {
      lollipopCtx.parentElement.innerHTML = Utils.stateHTML({ type: 'empty', title: 'No test scores yet' });
    }

    // Heatmap
    if (typeof Heatmap !== 'undefined') {
      const hmEl = document.getElementById('studentHeatmap');
      if (hmEl) {
        if (attendance.length) {
          Heatmap.render('studentHeatmap', attendance, { title: 'Attendance Activity', weeks: 20, compact: true });
        } else {
          hmEl.innerHTML = Utils.stateHTML({ type: 'empty', title: 'No attendance records yet' });
        }
      }
    }

    const sel = document.getElementById('dashSemester');
    if (sel) sel.addEventListener('change', (e) => setSemester(e.target.value));
  }

  /* ---------------- Init ---------------- */
  async function init(user) {
    const container = document.getElementById('dashboardContent');
    if (!container) return;

    const renderRole = async () => {
      if (user.role === 'admin') await renderAdminDashboard(container);
      else if (user.role === 'faculty') await renderFacultyDashboard(container, user);
      else if (user.role === 'student') await renderStudentDashboard(container, user);
    };

    // Listen to global filter changes from the top bar
    const onFilterChange = () => {
      const sem = getSemester();
      const sel = document.getElementById('dashSemester');
      if (sel && sel.value !== sem) sel.value = sem;
      renderRole();
    };
    document.querySelector('.page-content')?.addEventListener('erp:filters-change', onFilterChange);

    try {
      await renderRole();
    } catch (err) {
      container.innerHTML = stateCard('Dashboard', err.message || 'Could not load dashboard. Please check your connection and try again.', 'error', 'Retry', 'id="retryDashboard"');
      document.getElementById('retryDashboard')?.addEventListener('click', () => init(user));
      return;
    }

    if (sessionStorage.getItem('justLoggedIn') === 'true') {
      sessionStorage.removeItem('justLoggedIn');
      showWelcomeAnimation(user.name, user.role);
    }
  }

  function showWelcomeAnimation(userName, role) {
    const overlay = document.createElement('div');
    overlay.className = 'welcome-animation-overlay';
    overlay.innerHTML = `
      <div class="welcome-card">
        <div class="welcome-badge">Access Granted</div>
        <h1 class="welcome-title">Welcome, ${esc(userName.split(' ')[0])}</h1>
        <p class="welcome-subtitle">Initializing your ${esc(role)} dashboard...</p>
        <div class="welcome-progress-container"><div class="welcome-progress-bar"></div></div>
      </div>`;
    document.body.appendChild(overlay);
    setTimeout(() => {
      overlay.style.opacity = '0';
      setTimeout(() => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 800);
    }, 3000);
  }

  return { init };
})();
