/* =====================================================================
   SmartFace - auth.js
   Admin Login / Student Login page logic
   ===================================================================== */
(function () {
  'use strict';

  const SF = window.SmartFace;

  function el(id) { return document.getElementById(id); }

  function showAlert(container, message, type) {
    if (!container) return;
    container.className = 'alert alert-' + (type || 'error');
    container.innerHTML = (SF.ICONS[type === 'success' ? 'success' : 'error'] || '') +
      '<span>' + SF.escapeHtml(message) + '</span>';
    container.classList.remove('hidden');
  }

  function hideAlert(container) {
    if (container) container.classList.add('hidden');
  }

  function setLoading(button, loading, label) {
    if (!button) return;
    if (loading) {
      button.dataset.label = button.dataset.label || button.innerHTML;
      button.disabled = true;
      button.innerHTML = '<span class="spinner"></span> Please wait…';
    } else {
      button.disabled = false;
      button.innerHTML = label || button.dataset.label || 'Submit';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Admin Login                                                        */
  /* ------------------------------------------------------------------ */
  function initAdminLogin() {
    const form = el('adminLoginForm');
    if (!form) return;

    const existing = SF.getUser();
    if (SF.getToken() && existing && existing.role === 'admin') {
      window.location.replace('admin-dashboard.html');
      return;
    }

    const alertBox = el('authAlert');
    const button = el('adminLoginBtn');

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      hideAlert(alertBox);

      const email = el('adminEmail').value.trim();
      const password = el('adminPassword').value;

      if (!email || !password) {
        showAlert(alertBox, 'Both email and password are required.');
        return;
      }

      setLoading(button, true);
      try {
        const data = await SF.api('/admin/login', {
          method: 'POST',
          auth: false,
          body: { email: email, password: password }
        });

        SF.setSession(data.token, data.admin, 'admin');
        showAlert(alertBox, 'Login successful! Opening the dashboard…', 'success');
        SF.toast('Welcome back, ' + data.admin.name + '!', 'success', 'Admin Login');
        setTimeout(function () { window.location.replace('admin-dashboard.html'); }, 700);
      } catch (error) {
        showAlert(alertBox, error.message);
        SF.toast(error.message, 'error', 'Login Failed');
        setLoading(button, false);
      }
    });

    /* Quick-fill demo credentials */
    const demo = el('fillDemo');
    if (demo) {
      demo.addEventListener('click', function () {
        el('adminEmail').value = 'admin@smartface.com';
        el('adminPassword').value = 'Admin@123';
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Student Login                                                      */
  /* ------------------------------------------------------------------ */
  function initStudentLogin() {
    const form = el('studentLoginForm');
    if (!form) return;

    const existing = SF.getUser();
    if (SF.getToken() && existing && existing.role === 'student') {
      window.location.replace('student-dashboard.html');
      return;
    }

    const alertBox = el('authAlert');
    const button = el('studentLoginBtn');

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      hideAlert(alertBox);

      const rollNo = el('studentRoll').value.trim();
      const email = el('studentEmail').value.trim();

      if (!rollNo || !email) {
        showAlert(alertBox, 'Both roll number and email are required.');
        return;
      }

      setLoading(button, true);
      try {
        const data = await SF.api('/student/login', {
          method: 'POST',
          auth: false,
          body: { rollNo: rollNo, email: email }
        });

        SF.setSession(data.token, data.student, 'student');
        showAlert(alertBox, 'Login successful! Opening the dashboard…', 'success');
        SF.toast('Welcome, ' + data.student.name + '!', 'success', 'Student Login');
        setTimeout(function () { window.location.replace('student-dashboard.html'); }, 700);
      } catch (error) {
        showAlert(alertBox, error.message);
        SF.toast(error.message, 'error', 'Login Failed');
        setLoading(button, false);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  function init() {
    initAdminLogin();
    initStudentLogin();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
