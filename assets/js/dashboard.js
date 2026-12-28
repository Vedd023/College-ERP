/**
 * College ERP — Dashboard Module (Firestore)
 */
const DashboardModule = (() => {
  async function init(user) {
    const container = document.getElementById('dashboardContent');
    if (!container) return;

    if (user.role === 'admin') await renderAdminDashboard(container);
    else if (user.role === 'faculty') await renderFacultyDashboard(container, user);
    else if (user.role === 'student') await renderStudentDashboard(container, user);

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
        <h1 class="welcome-title">Welcome, ${userName.split(' ')[0]}</h1>
        <p class="welcome-subtitle">Initializing your ${role} dashboard...</p>
        <div class="welcome-progress-container">
          <div class="welcome-progress-bar"></div>
        </div>
      </div>
    `;
    
    document.body.appendChild(overlay);
    
    // Smooth fade out
    setTimeout(() => {
      overlay.style.opacity = '0';
      setTimeout(() => {
        if(overlay.parentNode) overlay.parentNode.removeChild(overlay);
      }, 800);
    }, 3000); 
  }

  // ---- ADMIN DASHBOARD ----
  async function renderAdminDashboard(container) {
    const [students, faculty, courses, attendance, fees] = await Promise.all([
      Store.getItems('students'),
      Store.getItems('faculty'),
      Store.getItems('courses'),
      Store.getItems('attendance'),
      Store.getItems('fees')
    ]);

    const totalPresent = attendance.filter(a => a.status === 'present').length;
    const attendancePct = attendance.length ? Math.round((totalPresent / attendance.length) * 100) : 0;

    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-icon blue">${Icons.get('cap',20)}</div>
          <div class="stat-info"><h4>${students.length}</h4><p>Total Students</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon purple">${Icons.get('faculty',20)}</div>
          <div class="stat-info"><h4>${faculty.length}</h4><p>Total Faculty</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${Icons.get('courses',20)}</div>
          <div class="stat-info"><h4>${courses.length}</h4><p>Total Courses</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon orange">${Icons.get('attendance',20)}</div>
          <div class="stat-info"><h4>${attendancePct}%</h4><p>Avg Attendance</p></div>
        </div>
      </div>
      <div class="charts-grid">
        <div class="card chart-card">
          <div class="card-header"><h3>Attendance by Subject</h3></div>
          <canvas id="attendanceChart"></canvas>
        </div>
        <div class="card chart-card">
          <div class="card-header"><h3>Fee Collection</h3></div>
          <canvas id="feeChart"></canvas>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>Recent Students</h3></div>
        <div class="table-wrapper">
          <table>
            <thead><tr><th>ID</th><th>Name</th><th>Course</th><th>Semester</th></tr></thead>
            <tbody>${students.slice(-5).reverse().map(s => `
              <tr><td>${s.studentId}</td><td>${s.name}</td><td>${s.course}</td><td>${s.semester}</td></tr>
            `).join('')}</tbody>
          </table>
        </div>
      </div>
    `;

    // Attendance chart
    const subjectAttendance = {};
    courses.forEach(c => { subjectAttendance[c.code] = { present: 0, total: 0 }; });
    attendance.forEach(a => {
      if (subjectAttendance[a.subjectCode]) {
        subjectAttendance[a.subjectCode].total++;
        if (a.status === 'present') subjectAttendance[a.subjectCode].present++;
      }
    });
    const labels = Object.keys(subjectAttendance);
    const pcts = labels.map(l => subjectAttendance[l].total ? Math.round((subjectAttendance[l].present / subjectAttendance[l].total) * 100) : 0);

    new Chart(document.getElementById('attendanceChart'), {
      type: 'bar',
      data: { labels, datasets: [{ label: 'Attendance %', data: pcts, backgroundColor: '#6366f1', borderRadius: 6 }] },
      options: { responsive: true, scales: { y: { beginAtZero: true, max: 100 } }, plugins: { legend: { display: false } } }
    });

    // Fee chart — with interactive hover animations
    const paid = fees.filter(f => f.status === 'paid').length;
    const partial = fees.filter(f => f.status === 'partial').length;
    const unpaid = fees.filter(f => f.status === 'unpaid').length;

    // Custom center-text plugin
    const centerTextPlugin = {
      id: 'centerText',
      afterDraw(chart) {
        const { ctx, width, height } = chart;
        const meta = chart.getDatasetMeta(0);
        const activeEls = chart.getActiveElements();
        let label = 'Total';
        let value = paid + partial + unpaid;
        if (activeEls.length > 0) {
          const idx = activeEls[0].index;
          label = chart.data.labels[idx];
          value = chart.data.datasets[0].data[idx];
        }
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary').trim() || '#1e293b';
        ctx.font = `700 26px 'Outfit', sans-serif`;
        ctx.fillText(value, width / 2, height / 2 - 10);
        ctx.font = `400 13px 'Outfit', sans-serif`;
        ctx.letterSpacing = '0.5px';
        ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary').trim() || '#475569';
        ctx.fillText(label, width / 2, height / 2 + 16);
        ctx.restore();
      }
    };

    new Chart(document.getElementById('feeChart'), {
      type: 'doughnut',
      data: {
        labels: ['Paid', 'Partial', 'Unpaid'],
        datasets: [{
          data: [paid, partial, unpaid],
          backgroundColor: ['#22c55e', '#f59e0b', '#ef4444'],
          hoverBackgroundColor: ['#16a34a', '#d97706', '#dc2626'],
          borderColor: 'transparent',
          borderWidth: 2,
          hoverBorderColor: ['#bbf7d0', '#fef08a', '#fecaca'],
          hoverBorderWidth: 4,
          hoverOffset: 18,
          borderRadius: 4,
          spacing: 3
        }]
      },
      options: {
        responsive: true,
        cutout: '62%',
        layout: { padding: 12 },
        animation: {
          animateRotate: true,
          animateScale: true,
          duration: 1200,
          easing: 'easeOutQuart'
        },
        transitions: {
          active: {
            animation: {
              duration: 300
            }
          }
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              padding: 16,
              usePointStyle: true,
              pointStyle: 'circle',
              font: { size: 12, family: 'Inter, system-ui, sans-serif' },
              color: getComputedStyle(document.body).getPropertyValue('--text-secondary').trim() || '#94a3b8'
            }
          },
          tooltip: {
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            titleColor: '#f8fafc',
            bodyColor: '#cbd5e1',
            titleFont: { size: 13, weight: 'bold', family: 'Inter, system-ui, sans-serif' },
            bodyFont: { size: 12, family: 'Inter, system-ui, sans-serif' },
            padding: { top: 10, bottom: 10, left: 14, right: 14 },
            cornerRadius: 10,
            displayColors: true,
            boxPadding: 6,
            caretSize: 6,
            caretPadding: 8,
            animation: { duration: 200, easing: 'easeOutCubic' },
            callbacks: {
              label(ctx) {
                const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
                const pct = total ? Math.round((ctx.parsed / total) * 100) : 0;
                return ` ${ctx.label}: ${ctx.parsed}  (${pct}%)`;
              }
            }
          }
        },
        onHover(event, elements, chart) {
          chart.canvas.style.cursor = elements.length ? 'pointer' : 'default';
        }
      },
      plugins: [centerTextPlugin]
    });
  }

  // ---- FACULTY DASHBOARD ----
  async function renderFacultyDashboard(container, user) {
    const facultyProfile = await Store.getItemById('faculty', user.linkedId);
    const courses = await Store.getItems('courses');
    const myCourses = courses.filter(c => facultyProfile && facultyProfile.subjects.includes(c.code));

    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-icon purple">${Icons.get('faculty',20)}</div>
          <div class="stat-info"><h4>${facultyProfile ? facultyProfile.facultyId : '—'}</h4><p>Faculty ID</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon blue">${Icons.get('courses',20)}</div>
          <div class="stat-info"><h4>${myCourses.length}</h4><p>Assigned Subjects</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${Icons.get('grades',20)}</div>
          <div class="stat-info"><h4><a href="grades.html" style="color:inherit">Submit →</a></h4><p>Grade Submission</p></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>My Subjects</h3></div>
        <div class="table-wrapper">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Credits</th><th>Semester</th></tr></thead>
            <tbody>${myCourses.map(c => `
              <tr><td>${c.code}</td><td>${c.name}</td><td>${c.credits}</td><td>${c.semester}</td></tr>
            `).join('')}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  // ---- STUDENT DASHBOARD ----
  async function renderStudentDashboard(container, user) {
    const [attendance, grades, fees, exams, student] = await Promise.all([
      Store.queryWhere('attendance', 'studentId', '==', user.linkedId),
      Store.queryWhere('grades', 'studentId', '==', user.linkedId),
      Store.queryWhere('fees', 'studentId', '==', user.linkedId),
      Store.getItems('exams'),
      Store.getItemById('students', user.linkedId)
    ]);

    const present = attendance.filter(a => a.status === 'present').length;
    const attendancePct = attendance.length ? Math.round((present / attendance.length) * 100) : 0;
    const feeStatus = fees.length ? fees[fees.length - 1] : null;
    const myExams = student ? exams.filter(e => e.semester === student.semester) : [];
    const statusBadge = feeStatus ? `<span class="badge badge-${feeStatus.status === 'paid' ? 'success' : feeStatus.status === 'partial' ? 'warning' : 'danger'}">${feeStatus.status}</span>` : '<span class="badge badge-neutral">N/A</span>';

    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-icon blue">${Icons.get('attendance',20)}</div>
          <div class="stat-info"><h4>${attendancePct}%</h4><p>Attendance</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${Icons.get('grades',20)}</div>
          <div class="stat-info"><h4>${grades.length}</h4><p>Grades Recorded</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon orange">${Icons.get('fees',20)}</div>
          <div class="stat-info"><h4>${statusBadge}</h4><p>Fee Status</p></div>
        </div>
      </div>
      <div class="mb-2" id="dashboardHeatmap"></div>
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3>My Grades</h3></div>
          <div class="table-wrapper">
            <table>
              <thead><tr><th>Subject</th><th>Exam</th><th>Marks</th><th>Grade</th></tr></thead>
              <tbody>${grades.map(g => `
                <tr><td>${g.subjectCode}</td><td>${g.examType}</td><td>${g.marks}</td><td><span class="badge badge-info">${g.grade}</span></td></tr>
              `).join('') || '<tr><td colspan="4" class="text-center">No grades yet</td></tr>'}</tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3>Upcoming Exams</h3></div>
          <div class="table-wrapper">
            <table>
              <thead><tr><th>Subject</th><th>Date</th><th>Time</th><th>Room</th></tr></thead>
              <tbody>${myExams.map(e => `
                <tr><td>${e.subjectCode}</td><td>${Utils.formatDate(e.date)}</td><td>${e.time}</td><td>${e.room}</td></tr>
              `).join('') || '<tr><td colspan="4" class="text-center">No upcoming exams</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Render compact heatmap on dashboard
    if (typeof Heatmap !== 'undefined') {
      Heatmap.render('dashboardHeatmap', attendance, {
        title: 'Attendance Activity',
        weeks: 20,
        compact: true
      });
    }
  }

  return { init };
})();
