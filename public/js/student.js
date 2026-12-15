/* =====================================================================
   SmartFace - student.js
   Student Dashboard: displays only the student's own attendance status (PRESENT / ABSENT)
   ===================================================================== */
(function () {
  'use strict';

  const SF = window.SmartFace;
  const LOGIN_PAGE = 'student-login.html';

  function el(id) { return document.getElementById(id); }

  const ICON_CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9"/></svg>';
  const ICON_CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>';

  let clockTimer = null;

  /* ---------------------------- clock ------------------------------- */
  function tickClock() {
    const now = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    let hours = now.getHours();
    const suffix = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    el('todayClock').textContent = hours + ':' + p(now.getMinutes()) + ' ' + suffix;
  }

  /* --------------------------- rendering ---------------------------- */
  function renderHero(student) {
    el('studentName').textContent = student.name;
    el('studentMeta').textContent = student.rollNo + ' · ' + student.className + ' · ' + student.department;
    el('studentTags').innerHTML =
      '<span class="pill ' + (student.faceRegistered ? 'pill-present' : 'pill-absent') + '">' +
      (student.faceRegistered ? 'Face Registered' : 'Face Pending') + '</span>' +
      '<span class="pill pill-neutral">' + SF.escapeHtml(student.email) + '</span>';

    if (student.faceImage) {
      el('studentAvatar').innerHTML = '<img src="' + student.faceImage + '" alt="" />';
    } else {
      el('studentAvatar').textContent = SF.initials(student.name);
    }
  }

  function renderStatus(today) {
    const card = el('statusCard');
    const present = today.status === 'PRESENT';

    card.className = 'status-card ' + (present ? 'present' : 'absent');
    el('statusRing').innerHTML = present ? ICON_CHECK : ICON_CROSS;
    el('statusValue').textContent = present ? 'PRESENT' : 'ABSENT';
    el('statusMessage').textContent = today.message;

    if (present) {
      el('statusStamp').classList.remove('hidden');
      el('statusStampText').textContent = 'Marked at ' + SF.formatTime(today.time) + (today.gate ? ' · ' + today.gate : '');
    } else {
      el('statusStamp').classList.add('hidden');
    }
  }

  function renderSummary(summary) {
    const percentage = Number(summary.percentage);
    const boundedPercentage = Number.isFinite(percentage) ? Math.min(100, Math.max(0, percentage)) : 0;
    el('sumPresent').textContent = summary.presentDays;
    el('sumAbsent').textContent = summary.absentDays;
    el('sumPercent').textContent = boundedPercentage + '%';
    el('sumProgress').style.strokeDashoffset = String(276.46 * (1 - boundedPercentage / 100));
    el('attendanceGauge').setAttribute('aria-label', 'Overall attendance: ' + boundedPercentage + '%');
  }

  function renderHistory(records) {
    const tbody = el('historyTableBody');
    el('historyCountText').textContent = records.length + (records.length === 1 ? ' record' : ' records');

    if (!records.length) {
      tbody.innerHTML = '<tr><td colspan="5"><div class="empty-state">' +
        '<b>No attendance history</b><span>Your record will appear here after you pass the entrance camera.</span>' +
        '</div></td></tr>';
      return;
    }

    tbody.innerHTML = records.map(function (r) {
      const present = r.status === 'PRESENT';
      return '<tr>' +
        '<td>' + SF.formatDate(r.date) + '</td>' +
        '<td>' + SF.escapeHtml(SF.weekday(r.date)) + '</td>' +
        '<td>' + SF.formatTime(r.time) + '</td>' +
        '<td>' + SF.escapeHtml(r.gate || '—') + '</td>' +
        '<td><span class="pill ' + (present ? 'pill-present' : 'pill-absent') + '">' + (present ? 'Present' : 'Absent') + '</span></td>' +
        '</tr>';
    }).join('');
  }

  /* ---------------------------- loading ----------------------------- */
  async function load(silent) {
    try {
      const data = await SF.guardedApi('/student/me', {}, LOGIN_PAGE);
      renderHero(data.student);
      renderStatus(data.today);
      renderSummary(data.summary);
      renderHistory(data.history || []);
      el('todayDate').textContent = SF.formatDate(data.today.date) + ' · ' + SF.weekday(data.today.date);

      if (!silent) SF.toast('Attendance status updated.', 'success', 'Refreshed');
    } catch (error) {
      if (error.status !== 401 && error.status !== 403) {
        SF.toast(error.message, 'error', 'Load Failed');
      }
    }
  }

  /* ----------------------------- init ------------------------------- */
  function init() {
    const student = SF.requireRole('student', LOGIN_PAGE);
    if (!student) return;

    tickClock();
    clockTimer = setInterval(tickClock, 30000);

    el('refreshBtn').addEventListener('click', function () { load(false); });
    el('logoutBtn').addEventListener('click', function () { SF.logout('index.html', 'student'); });

    load(true);

    /* Refresh automatically every 30 seconds. */
    setInterval(function () { load(true); }, 30000);

    window.addEventListener('beforeunload', function () { clearInterval(clockTimer); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
