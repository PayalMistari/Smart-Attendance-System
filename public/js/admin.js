/* =====================================================================
   SmartFace - admin.js
   Admin Dashboard: statistics, student details, attendance records,
   date-wise reports and face recognition logs.
   ===================================================================== */
(function () {
  'use strict';

  const SF = window.SmartFace;
  const LOGIN_PAGE = 'admin-login.html';

  const state = {
    tab: 'overview',
    students: [],
    loaded: {},
    activeStudentId: null
  };

  const TITLES = {
    overview: ['Dashboard', 'Today at a glance'],
    students: ['Students', 'Find and manage students'],
    attendance: ['Attendance', 'Find records by date or student'],
    reports: ['Reports', 'Daily attendance summary'],
    logs: ['Scan Logs', 'Recent face scan activity']
  };

  function el(id) { return document.getElementById(id); }

  function renderEmpty(tbody, columns, title, text) {
    tbody.innerHTML = '<tr><td colspan="' + columns + '">' +
      '<div class="empty-state">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 7l2-4h14l2 4M9 12h6"/></svg>' +
      '<b>' + SF.escapeHtml(title) + '</b>' +
      '<span>' + SF.escapeHtml(text) + '</span>' +
      '</div></td></tr>';
  }

  function avatarHtml(student, size) {
    const cls = 'avatar' + (size ? ' ' + size : '');
    if (student.faceImage) {
      return '<span class="' + cls + '"><img src="' + student.faceImage + '" alt="" /></span>';
    }
    return '<span class="' + cls + '">' + SF.escapeHtml(SF.initials(student.name)) + '</span>';
  }

  function statusPill(status) {
    const present = status === 'PRESENT';
    return '<span class="pill ' + (present ? 'pill-present' : 'pill-absent') + '">' + (present ? 'Present' : 'Absent') + '</span>';
  }

  function facePill(registered) {
    return '<span class="pill ' + (registered ? 'pill-present' : 'pill-neutral') + '">' + (registered ? 'Registered' : 'Pending') + '</span>';
  }

  /* ------------------------------------------------------------------ */
  /* Tabs                                                               */
  /* ------------------------------------------------------------------ */
  function switchTab(tab) {
    state.tab = tab;

    SF.qsa('.side-nav a[data-tab]').forEach(function (link) {
      link.classList.toggle('active', link.getAttribute('data-tab') === tab);
    });
    SF.qsa('.tab-panel').forEach(function (panel) {
      panel.classList.toggle('active', panel.id === 'panel-' + tab);
    });

    const meta = TITLES[tab] || TITLES.overview;
    el('topbarTitle').textContent = meta[0];
    el('topbarSub').textContent = meta[1];

    el('sidebar').classList.remove('open');

    if (tab === 'students') loadStudents();
    if (tab === 'attendance') loadAttendance();
    if (tab === 'reports') loadReports();
    if (tab === 'logs') loadLogs();
  }

  /* ------------------------------------------------------------------ */
  /* Overview                                                           */
  /* ------------------------------------------------------------------ */
  async function loadOverview() {
    try {
      const data = await SF.guardedApi('/admin/stats', {}, LOGIN_PAGE);
      const s = data.stats;

      el('statTotal').textContent = s.totalStudents;
      el('statPresent').textContent = s.presentStudents;
      el('statAbsent').textContent = s.absentStudents;
      el('statFace').textContent = s.faceRegistered;
      el('navStudentCount').textContent = s.totalStudents;

      el('todayPercent').textContent = s.attendancePercentage + '%';
      el('todayScans').textContent = s.scansToday;
      el('todayUnknown').textContent = s.unknownFacesToday;
      el('todayPendingFace').textContent = s.pendingFace;

      el('todayProgress').style.width = s.attendancePercentage + '%';
      el('todayPill').textContent = s.presentStudents + ' Present';
      el('todayAbsentPill').textContent = s.absentStudents + ' Absent';
      el('todaySummaryText').textContent = SF.formatDate(s.date) + ' · ' + SF.formatTime(new Date().toTimeString().slice(0, 8));

      state.loaded.overview = true;
    } catch (error) {
      SF.toast(error.message, 'error', 'Load Failed');
    }

    await loadTodayTable();
    await loadFeed();
  }

  async function loadTodayTable() {
    const tbody = el('todayTableBody');
    try {
      const data = await SF.guardedApi('/attendance/today', {}, LOGIN_PAGE);
      const records = data.records || [];

      if (!records.length) {
        renderEmpty(tbody, 6, 'No attendance yet today', 'Records will appear here when students pass the entrance camera.');
        return;
      }

      tbody.innerHTML = records
        .slice()
        .sort(function (a, b) { return a.time < b.time ? 1 : -1; })
        .map(function (r) {
          return '<tr>' +
            '<td><div class="name-cell">' + avatarHtml({ name: r.name }, 'sm') + '<b>' + SF.escapeHtml(r.name) + '</b></div></td>' +
            '<td>' + SF.escapeHtml(r.rollNo) + '</td>' +
            '<td>' + SF.escapeHtml(r.className) + '</td>' +
            '<td>' + SF.escapeHtml(r.department) + '</td>' +
            '<td>' + SF.formatTime(r.time) + '</td>' +
            '<td>' + statusPill(r.status) + '</td>' +
            '</tr>';
        }).join('');
    } catch (error) {
      renderEmpty(tbody, 6, 'Could not load attendance', error.message);
    }
  }

  async function loadFeed() {
    const box = el('overviewFeed');
    if (!box) return;
    try {
      const data = await SF.guardedApi('/admin/logs?limit=8', {}, LOGIN_PAGE);
      box.innerHTML = feedHtml(data.logs || []);
    } catch (error) {
      box.innerHTML = '<div class="empty-state">' + SF.escapeHtml(error.message) + '</div>';
    }
  }

  function feedHtml(logs) {
    if (!logs.length) {
      return '<div class="empty-state"><b>No scans yet</b><span>Open the kiosk to start face scanning.</span></div>';
    }
    return logs.map(function (log) {
      const kind = log.result === 'MATCH' ? 'success' : (log.result === 'UNKNOWN' ? 'error' : 'info');
      const icon = SF.ICONS[kind];
      return '<div class="feed-row">' +
        '<span style="width:18px;height:18px;display:inline-flex;color:' +
        (kind === 'success' ? '#4ade80' : kind === 'error' ? '#fca5a5' : '#a5f3fc') + '">' + icon + '</span>' +
        '<span><b>' + SF.escapeHtml(log.event || 'FACE_SCAN') + '</b> · ' + SF.escapeHtml(log.detail || '') + '</span>' +
        '<span class="t">' + SF.formatTime(log.time) + '</span>' +
        '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------------ */
  /* Students                                                           */
  /* ------------------------------------------------------------------ */
  async function loadStudents() {
    const tbody = el('studentTableBody');
    const search = el('studentSearch') ? el('studentSearch').value.trim() : '';

    tbody.innerHTML = '<tr><td colspan="8"><div class="empty-state"><span class="spinner"></span> Loading…</div></td></tr>';

    try {
      const data = await SF.guardedApi('/admin/students?search=' + encodeURIComponent(search), {}, LOGIN_PAGE);
      state.students = data.students || [];
      el('studentCountText').textContent = data.count + (data.count === 1 ? ' student' : ' students');
      el('navStudentCount').textContent = data.count;

      if (!data.students.length) {
        renderEmpty(tbody, 8, 'No students found', search ? 'No students match this search.' : 'Select Add New Student to register your first student.');
        return;
      }

      tbody.innerHTML = data.students.map(function (s) {
        return '<tr>' +
          '<td><div class="name-cell">' + avatarHtml(s) + '<b>' + SF.escapeHtml(s.name) + '</b><span>' + SF.escapeHtml(s.createdAt ? 'Added ' + SF.formatDate(s.createdAt.slice(0, 10)) : '') + '</span></div></td>' +
          '<td>' + SF.escapeHtml(s.rollNo) + '</td>' +
          '<td>' + SF.escapeHtml(s.email) + '</td>' +
          '<td>' + SF.escapeHtml(s.className) + '</td>' +
          '<td>' + SF.escapeHtml(s.department) + '</td>' +
          '<td>' + facePill(s.faceRegistered) + '</td>' +
          '<td>' + statusPill(s.todayStatus) + '</td>' +
          '<td><div class="row-actions">' +
          '<button class="btn btn-ghost btn-sm" data-view="' + s.id + '">View</button>' +
          '<button class="btn btn-danger btn-sm" data-delete="' + s.id + '">Delete</button>' +
          '</div></td>' +
          '</tr>';
      }).join('');
    } catch (error) {
      renderEmpty(tbody, 8, 'Could not load students', error.message);
    }
  }

  async function openStudentModal(id) {
    state.activeStudentId = id;
    const body = el('studentModalBody');
    body.innerHTML = '<div class="empty-state"><span class="spinner"></span> Loading…</div>';
    el('studentModal').classList.add('open');

    try {
      const data = await SF.guardedApi('/admin/students/' + id, {}, LOGIN_PAGE);
      const s = data.student;
      const history = data.history || [];

      body.innerHTML =
        '<div style="display:flex;gap:16px;align-items:center;margin-bottom:20px">' +
        avatarHtml(s, 'lg') +
        '<div><div style="font-size:19px;font-weight:750">' + SF.escapeHtml(s.name) + '</div>' +
        '<div style="color:var(--muted);font-size:14px">' + SF.escapeHtml(s.rollNo) + ' · ' + SF.escapeHtml(s.className) + '</div>' +
        '<div style="margin-top:8px">' + statusPill(s.todayStatus) + ' ' + facePill(s.faceRegistered) + '</div></div>' +
        '</div>' +

        '<div class="info-grid">' +
        '<div class="info-item"><span>Email</span><b>' + SF.escapeHtml(s.email) + '</b></div>' +
        '<div class="info-item"><span>Department</span><b>' + SF.escapeHtml(s.department) + '</b></div>' +
        '<div class="info-item"><span>Phone</span><b>' + SF.escapeHtml(s.phone || '—') + '</b></div>' +
        '<div class="info-item"><span>Total Present Days</span><b>' + history.filter(function (h) { return h.status === 'PRESENT'; }).length + '</b></div>' +
        '</div>' +

        '<h4 style="margin:24px 0 12px;font-size:14px;letter-spacing:0.1em;text-transform:uppercase;color:var(--muted)">Attendance History</h4>' +
        (history.length
          ? '<div class="table-wrap"><table class="table" style="min-width:0"><thead><tr><th>Date</th><th>Time</th><th>Gate</th><th>Status</th></tr></thead><tbody>' +
            history.slice(0, 12).map(function (h) {
              return '<tr><td>' + SF.formatDate(h.date) + '</td><td>' + SF.formatTime(h.time) + '</td><td>' + SF.escapeHtml(h.gate || '—') + '</td><td>' + statusPill(h.status) + '</td></tr>';
            }).join('') + '</tbody></table></div>'
          : '<div class="empty-state" style="padding:26px"><b>No attendance yet</b><span>No attendance records were found for this student.</span></div>');
    } catch (error) {
      body.innerHTML = '<div class="alert alert-error"><span>' + SF.escapeHtml(error.message) + '</span></div>';
    }
  }

  async function deleteStudent(id, name) {
    if (!window.confirm('Are you sure you want to delete "' + name + '"?\nThis will also delete the student’s entire attendance history.')) return;

    try {
      const data = await SF.guardedApi('/admin/students/' + id, { method: 'DELETE' }, LOGIN_PAGE);
      SF.toast(data.message, 'success', 'Student Deleted');
      el('studentModal').classList.remove('open');
      await loadStudents();
      await loadOverview();
    } catch (error) {
      SF.toast(error.message, 'error', 'Delete Failed');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Attendance                                                         */
  /* ------------------------------------------------------------------ */
  async function loadAttendance() {
    const tbody = el('attendanceTableBody');
    const date = el('attendanceDate').value;
    const search = el('attendanceSearch').value.trim();

    tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state"><span class="spinner"></span> Loading…</div></td></tr>';

    try {
      const query = '?date=' + encodeURIComponent(date) + '&search=' + encodeURIComponent(search);
      const data = await SF.guardedApi('/admin/attendance' + query, {}, LOGIN_PAGE);
      el('attendanceCountText').textContent = data.count + (data.count === 1 ? ' record' : ' records');

      if (!data.records.length) {
        renderEmpty(tbody, 7, 'No records found', date ? 'No attendance records for ' + SF.formatDate(date) + '.' : 'Select All dates to see the full history.');
        return;
      }

      tbody.innerHTML = data.records.map(function (r) {
        return '<tr>' +
          '<td>' + SF.formatDate(r.date) + '</td>' +
          '<td><div class="name-cell">' + avatarHtml({ name: r.name }, 'sm') + '<b>' + SF.escapeHtml(r.name) + '</b></div></td>' +
          '<td>' + SF.escapeHtml(r.rollNo) + '</td>' +
          '<td>' + SF.escapeHtml(r.className) + '</td>' +
          '<td>' + SF.formatTime(r.time) + '</td>' +
          '<td>' + statusPill(r.status) + '</td>' +
          '<td>' + (r.confidence !== null && r.confidence !== undefined ? r.confidence + '%' : '—') + '</td>' +
          '</tr>';
      }).join('');
    } catch (error) {
      renderEmpty(tbody, 7, 'Could not load attendance', error.message);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Reports                                                            */
  /* ------------------------------------------------------------------ */
  async function loadReports() {
    const tbody = el('reportTableBody');
    const days = el('reportDays').value;
    tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state"><span class="spinner"></span> Loading…</div></td></tr>';

    try {
      const data = await SF.guardedApi('/admin/report?days=' + days, {}, LOGIN_PAGE);
      const rows = data.report || [];

      if (!rows.length) {
        renderEmpty(tbody, 6, 'No report data', 'No attendance records have been created yet.');
        return;
      }

      tbody.innerHTML = rows.map(function (r) {
        return '<tr>' +
          '<td>' + SF.formatDate(r.date) + '</td>' +
          '<td>' + SF.escapeHtml(SF.weekday(r.date)) + '</td>' +
          '<td>' + r.total + '</td>' +
          '<td style="color:#4ade80;font-weight:650">' + r.present + '</td>' +
          '<td style="color:#fca5a5;font-weight:650">' + r.absent + '</td>' +
          '<td><div style="display:flex;align-items:center;gap:12px"><div class="progress green" style="flex:1"><i style="width:' + r.percentage + '%"></i></div><b style="font-size:13.5px">' + r.percentage + '%</b></div></td>' +
          '</tr>';
      }).join('');
    } catch (error) {
      renderEmpty(tbody, 6, 'Could not load report', error.message);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Logs                                                               */
  /* ------------------------------------------------------------------ */
  async function loadLogs() {
    const tbody = el('logTableBody');
    const date = el('logDate').value;
    tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state"><span class="spinner"></span> Loading…</div></td></tr>';

    try {
      const data = await SF.guardedApi('/admin/logs?limit=120&date=' + encodeURIComponent(date), {}, LOGIN_PAGE);
      el('logCountText').textContent = data.logs.length + (data.logs.length === 1 ? ' log' : ' logs');

      if (!data.logs.length) {
        renderEmpty(tbody, 7, 'No logs', 'No logs match these filters.');
        return;
      }

      tbody.innerHTML = data.logs.map(function (log) {
        const resultClass = log.result === 'MATCH' ? 'pill-present' : (log.result === 'UNKNOWN' ? 'pill-absent' : 'pill-neutral');
        return '<tr>' +
          '<td>' + SF.formatDate(log.date) + '</td>' +
          '<td>' + SF.formatTime(log.time) + '</td>' +
          '<td>' + SF.escapeHtml(log.event || '—') + '</td>' +
          '<td><span class="pill ' + resultClass + '">' + SF.escapeHtml(String(log.result || '').replace(/_/g, ' ')) + '</span></td>' +
          '<td>' + SF.escapeHtml(log.detail || '—') + '</td>' +
          '<td>' + SF.escapeHtml(log.gate || '—') + '</td>' +
          '<td>' + (log.confidence !== undefined && log.confidence !== null ? log.confidence + '%' : (log.distance !== undefined && log.distance !== null ? 'dist ' + log.distance : '—')) + '</td>' +
          '</tr>';
      }).join('');
    } catch (error) {
      renderEmpty(tbody, 7, 'Could not load logs', error.message);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                             */
  /* ------------------------------------------------------------------ */
  function bindEvents() {
    SF.qsa('.side-nav a[data-tab]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        event.preventDefault();
        switchTab(link.getAttribute('data-tab'));
      });
    });

    SF.qsa('[data-goto]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-goto')); });
    });

    el('refreshBtn').addEventListener('click', async function () {
      SF.toast('Refreshing dashboard data…', 'info', 'Refreshing');
      if (state.tab === 'students') await loadStudents();
      else if (state.tab === 'attendance') await loadAttendance();
      else if (state.tab === 'reports') await loadReports();
      else if (state.tab === 'logs') await loadLogs();
      await loadOverview();
      SF.toast('Dashboard updated.', 'success');
    });

    el('logoutBtn').addEventListener('click', function () { SF.logout('index.html', 'admin'); });

    /* Students */
    el('studentSearchBtn').addEventListener('click', loadStudents);
    el('studentSearch').addEventListener('keydown', function (e) { if (e.key === 'Enter') loadStudents(); });
    el('studentTableBody').addEventListener('click', function (event) {
      const view = event.target.closest('[data-view]');
      const del = event.target.closest('[data-delete]');
      if (view) openStudentModal(view.getAttribute('data-view'));
      if (del) {
        const student = state.students.find(function (s) { return s.id === del.getAttribute('data-delete'); });
        deleteStudent(del.getAttribute('data-delete'), student ? student.name : 'this student');
      }
    });

    /* Attendance */
    el('attendanceFilterBtn').addEventListener('click', loadAttendance);
    el('attendanceAllBtn').addEventListener('click', function () {
      el('attendanceDate').value = '';
      el('attendanceSearch').value = '';
      loadAttendance();
    });
    el('attendanceSearch').addEventListener('keydown', function (e) { if (e.key === 'Enter') loadAttendance(); });

    /* Reports */
    el('reportDays').addEventListener('change', loadReports);
    el('printReportBtn').addEventListener('click', function () { window.print(); });

    /* Logs */
    el('logFilterBtn').addEventListener('click', loadLogs);
    el('logClearBtn').addEventListener('click', function () { el('logDate').value = ''; loadLogs(); });

    /* Modal */
    el('modalCloseBtn').addEventListener('click', function () { el('studentModal').classList.remove('open'); });
    el('modalDismissBtn').addEventListener('click', function () { el('studentModal').classList.remove('open'); });
    el('modalDeleteBtn').addEventListener('click', function () {
      if (!state.activeStudentId) return;
      const student = state.students.find(function (s) { return s.id === state.activeStudentId; });
      deleteStudent(state.activeStudentId, student ? student.name : 'this student');
    });
    el('studentModal').addEventListener('click', function (event) {
      if (event.target === el('studentModal')) el('studentModal').classList.remove('open');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') el('studentModal').classList.remove('open');
    });
  }

  /* ------------------------------------------------------------------ */
  /* Common sidebar                                                     */
  /* ------------------------------------------------------------------ */
  function paintAdmin(admin) {
    el('adminName').textContent = admin.name || 'Admin';
    el('adminEmail').textContent = admin.email || '';
    el('adminAvatar').textContent = SF.initials(admin.name || 'A');

    el('logoutBtn').addEventListener('click', function () { SF.logout('index.html', 'admin'); });
    if (el('menuBtn')) {
      el('menuBtn').addEventListener('click', function () { el('sidebar').classList.toggle('open'); });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Dashboard page                                                     */
  /* ------------------------------------------------------------------ */
  async function initDashboard(admin) {
    paintAdmin(admin);
    el('attendanceDate').value = SF.todayKey();
    bindEvents();
    SF.initReveal(document);

    await loadOverview();

    /* Refresh live kiosk data every 15 seconds. */
    setInterval(function () {
      if (state.tab === 'overview') loadOverview();
    }, 15000);
  }

  /* ------------------------------------------------------------------ */
  /* Student Face Registration page                                     */
  /* ------------------------------------------------------------------ */
  function initRegisterPage(admin) {
    paintAdmin(admin);

    const video = el('cameraVideo');
    const overlay = el('cameraOverlay');
    const placeholder = el('cameraPlaceholder');
    const oval = el('cameraOval');
    const statusBox = el('cameraStatus');
    const statusText = el('cameraStatusText');
    const shots = SF.qsa('#shots .shot');
    const startBtn = el('startCameraBtn');
    const captureBtn = el('captureBtn');
    const stopBtn = el('stopCameraBtn');
    const retakeBtn = el('retakeBtn');
    const registerBtn = el('registerBtn');
    const alertBox = el('registerAlert');
    const faceResult = el('faceResult');
    const faceResultText = el('faceResultText');
    const form = el('registerForm');

    let stream = null;
    let descriptor = null;
    let thumb = null;
    let previewTimer = null;
    let busy = false;

    const PLUS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';

    function setStatus(text, kind) {
      statusText.textContent = text;
      statusBox.className = 'camera-status' + (kind ? ' ' + kind : '');
    }

    function showAlert(message) {
      alertBox.innerHTML = '<span>' + SF.escapeHtml(message) + '</span>';
      alertBox.className = 'alert alert-error';
      alertBox.classList.remove('hidden');
    }

    function hideAlert() { alertBox.classList.add('hidden'); }

    function resetFace() {
      descriptor = null;
      thumb = null;
      shots.forEach(function (shot) { shot.className = 'shot'; shot.innerHTML = PLUS_ICON; });
      faceResult.classList.add('hidden');
      registerBtn.disabled = true;
      el('submitHint').textContent = 'Enter the details and capture a face, then select Register.';
    }

    function syncSubmitState() {
      const fieldsOk = ['studentName', 'studentRoll', 'studentEmail', 'studentClass', 'studentDepartment']
        .every(function (id) { return el(id).value.trim().length > 0; });

      if (descriptor && fieldsOk) {
        registerBtn.disabled = false;
        el('submitHint').textContent = 'Ready — select Register Student.';
      } else if (!descriptor) {
        registerBtn.disabled = true;
        el('submitHint').textContent = 'Register is enabled after capturing a face.';
      } else {
        registerBtn.disabled = true;
        el('submitHint').textContent = 'Complete all required fields.';
      }
    }

    async function ensureModels() {
      el('modelStatus').textContent = 'Loading face models…';
      await FaceEngine.loadModels(function (message) { el('modelStatus').textContent = message; });
      el('modelStatus').textContent = 'Face models ready ✓';
    }

    function stopPreview() {
      if (previewTimer) { clearInterval(previewTimer); previewTimer = null; }
      if (overlay) { overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height); }
      if (oval) oval.classList.remove('good');
    }

    function startPreview() {
      stopPreview();
      previewTimer = setInterval(async function () {
        if (!video.videoWidth || busy) return;
        try {
          const face = await FaceEngine.detect(video);
          FaceEngine.drawBox(overlay, video, face ? face.box : null);
          if (oval) oval.classList.toggle('good', !!face);
        } catch (e) { /* Ignore transient preview errors. */ }
      }, 420);
    }

    function stopCamera() {
      stopPreview();
      FaceEngine.stopCamera(stream, video);
      stream = null;
      placeholder.classList.remove('hidden');
      startBtn.disabled = false;
      stopBtn.disabled = true;
      captureBtn.disabled = true;
      setStatus('Camera is off. Select “Start Camera”.', '');
    }

    startBtn.addEventListener('click', async function () {
      hideAlert();
      if (!FaceEngine.isSupported()) {
        showAlert('Camera is not supported by this browser or device. Use Chrome or Edge.');
        return;
      }
      startBtn.disabled = true;
      setStatus('Starting camera…', 'warn');
      try {
        await ensureModels();
        stream = await FaceEngine.startCamera(video);
        placeholder.classList.add('hidden');
        setStatus('Camera is on — keep the face inside the oval.', 'live');
        stopBtn.disabled = false;
        captureBtn.disabled = false;
        retakeBtn.disabled = !descriptor;
        startPreview();
      } catch (error) {
        startBtn.disabled = false;
        setStatus(error.message, 'err');
        showAlert(error.message);
      }
    });

    stopBtn.addEventListener('click', function () { stopCamera(); });

    retakeBtn.addEventListener('click', function () {
      resetFace();
      setStatus('Capture the face again — look straight into the oval.', 'live');
      retakeBtn.disabled = true;
    });

    captureBtn.addEventListener('click', async function () {
      if (busy) return;
      busy = true;
      hideAlert();
      captureBtn.disabled = true;
      setStatus('Reading face…', 'warn');

      try {
        const samples = await (async function () {
          const d = await FaceEngine.captureDescriptor(video, 3, function (done, total) {
            setStatus('Captured face sample ' + done + ' of ' + total + '…', 'warn');
          });
          return d;
        })();

        await FaceEngine.wait(150);
        const face = await FaceEngine.detect(video);
        thumb = FaceEngine.snapshot(video, face ? face.box : null, 240);
        descriptor = samples;

        shots.forEach(function (shot, index) {
          if (index < 3) {
            shot.className = 'shot filled';
            shot.innerHTML = '<img src="' + thumb + '" alt="face sample ' + (index + 1) + '" />';
          }
        });

        faceResultText.textContent = 'Face captured successfully — the 128-value face descriptor is ready.';
        faceResult.className = 'note note-info';
        faceResult.classList.remove('hidden');

        setStatus('Face captured ✓ Select Register Student.', 'live');
        retakeBtn.disabled = false;
        SF.toast('Face captured. Select Register to continue.', 'success', 'Face Ready');
      } catch (error) {
        setStatus(error.message, 'err');
        showAlert(error.message);
        SF.toast(error.message, 'error', 'Capture Failed');
      } finally {
        busy = false;
        captureBtn.disabled = false;
        syncSubmitState();
      }
    });

    ['studentName', 'studentRoll', 'studentEmail', 'studentClass', 'studentDepartment'].forEach(function (id) {
      el(id).addEventListener('input', syncSubmitState);
      el(id).addEventListener('change', syncSubmitState);
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      hideAlert();

      const payload = {
        name: el('studentName').value.trim(),
        rollNo: el('studentRoll').value.trim(),
        email: el('studentEmail').value.trim(),
        className: el('studentClass').value.trim(),
        department: el('studentDepartment').value.trim(),
        phone: el('studentPhone').value.trim(),
        faceDescriptor: descriptor,
        faceImage: thumb
      };

      if (!payload.name || !payload.rollNo || !payload.email || !payload.className || !payload.department) {
        showAlert('Name, Roll Number, Email, Class, and Department are required.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
        showAlert('Enter a valid email address.');
        return;
      }
      if (!Array.isArray(payload.faceDescriptor) || payload.faceDescriptor.length !== 128) {
        showAlert('Face registration is required. Select “Capture Face”.');
        return;
      }

      registerBtn.disabled = true;
      registerBtn.innerHTML = '<span class="spinner"></span> Registering…';

      try {
        const data = await SF.guardedApi('/admin/students', { method: 'POST', body: payload }, LOGIN_PAGE);
        SF.toast(data.message, 'success', 'Student Registered');
        faceResultText.textContent = data.student.name + ' (' + data.student.rollNo + ') was registered successfully.';
        stopCamera();
        form.reset();
        resetFace();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (error) {
        showAlert(error.message);
        SF.toast(error.message, 'error', 'Registration Failed');
      } finally {
        registerBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg> Register Student';
        syncSubmitState();
      }
    });

    el('resetFormBtn').addEventListener('click', function () {
      form.reset();
      hideAlert();
      resetFace();
      SF.toast('The form has been reset.', 'info');
    });

    window.addEventListener('beforeunload', function () { FaceEngine.stopCamera(stream, video); });

    resetFace();
  }

  /* ------------------------------------------------------------------ */
  function init() {
    const admin = SF.requireRole('admin', LOGIN_PAGE);
    if (!admin) return;

    const page = document.body.getAttribute('data-page') || 'dashboard';
    if (page === 'register') {
      initRegisterPage(admin);
    } else {
      initDashboard(admin);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
