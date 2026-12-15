/* =====================================================================
   SmartFace - face.js
   Browser-based face detection, 128-point face descriptors (face-api.js),
   and webcam helpers.
   ===================================================================== */
(function () {
  'use strict';

  const MODEL_URL = '/models';

  let modelsReady = false;
  let loadingPromise = null;
  let detectorOptions = null;

  function hasLibrary() {
    return typeof window.faceapi !== 'undefined';
  }

  function isSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  /** Loads all three models once. */
  function loadModels(onProgress) {
    if (modelsReady) return Promise.resolve();
    if (loadingPromise) return loadingPromise;

    loadingPromise = (async function () {
      if (!hasLibrary()) {
        throw new Error('The face engine did not load. Extract the full SmartFace ZIP and reopen the app with RUN.bat.');
      }
      const report = onProgress || function () {};

      report('Loading face detection model…');
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);

      report('Loading face landmarks model…');
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);

      report('Loading face recognition model…');
      await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);

      modelsReady = true;
      return true;
    })();

    loadingPromise.catch(function () { loadingPromise = null; });
    return loadingPromise;
  }

  function options() {
    if (!detectorOptions) {
      detectorOptions = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
    }
    return detectorOptions;
  }

  /** Starts the webcam and returns its stream. */
  async function startCamera(video, constraints) {
    if (!isSupported()) {
      throw new Error('Camera is not supported by this browser or device.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: constraints || { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });
    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    await video.play().catch(function () { /* Browser autoplay policy. */ });

    /* Wait for video metadata. */
    if (!video.videoWidth) {
      await new Promise(function (resolve) {
        const done = function () { resolve(); };
        video.addEventListener('loadeddata', done, { once: true });
        setTimeout(done, 1500);
      });
    }
    return stream;
  }

  function stopCamera(stream, video) {
    if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
    if (video) video.srcObject = null;
  }

  /**
   * Detects a single face.
   * @returns {Promise<null|{descriptor:number[], box:object, score:number, landmarks:object}>}
   */
  async function detect(video) {
    if (!modelsReady) throw new Error('Face models have not loaded yet.');
    if (!video || video.readyState < 2 || !video.videoWidth) return null;

    const result = await faceapi
      .detectSingleFace(video, options())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!result) return null;

    return {
      descriptor: Array.prototype.slice.call(result.descriptor),
      box: result.detection.box,
      score: result.detection.score
    };
  }

  /** Reads a face several times and averages the descriptors for better accuracy. */
  async function captureDescriptor(video, samples, onSample) {
    const total = samples || 3;
    const collected = [];
    const tried = total * 6;

    for (let i = 0; i < tried && collected.length < total; i++) {
      const face = await detect(video);
      if (face) {
        collected.push(face.descriptor);
        if (onSample) onSample(collected.length, total);
      }
      await wait(160);
    }

    if (!collected.length) {
      throw new Error('No face detected. Stand in front of the camera in a well-lit area.');
    }
    return averageDescriptors(collected);
  }

  function averageDescriptors(list) {
    const out = new Array(128).fill(0);
    list.forEach(function (descriptor) {
      descriptor.forEach(function (value, index) { out[index] += value; });
    });
    return out.map(function (value) { return value / list.length; });
  }

  /** Creates a small thumbnail from the camera frame as a data URL. */
  function snapshot(video, box, width) {
    const w = width || 220;
    const canvas = document.createElement('canvas');
    const sourceW = video.videoWidth;
    const sourceH = video.videoHeight;

    let sx = 0, sy = 0, sw = sourceW, sh = sourceH;
    if (box) {
      const padX = box.width * 0.45;
      const padY = box.height * 0.55;
      sx = Math.max(0, box.x - padX);
      sy = Math.max(0, box.y - padY);
      sw = Math.min(sourceW - sx, box.width + padX * 2);
      sh = Math.min(sourceH - sy, box.height + padY * 2);
    }

    canvas.width = w;
    canvas.height = Math.round(w * (sh / sw));
    canvas.getContext('2d').drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  }

  /** Draws the detection box over the video. */
  function drawBox(canvas, video, box) {
    if (!canvas || !video) return;
    const width = video.clientWidth || video.videoWidth;
    const height = video.clientHeight || video.videoHeight;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    if (!box) return;

    const scaleX = width / video.videoWidth;
    const scaleY = height / video.videoHeight;
    const x = box.x * scaleX;
    const y = box.y * scaleY;
    const w = box.width * scaleX;
    const h = box.height * scaleY;

    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(34, 211, 238, 0.8)';
    ctx.shadowBlur = 14;
    roundRect(ctx, x, y, w, h, 12);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(34, 211, 238, 0.09)';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function distance(a, b) {
    if (!hasLibrary()) return Infinity;
    return faceapi.euclideanDistance(a, b);
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  /* ================================================================== */
  /* Attendance scanner controller                                      */
  /* ================================================================== */
  const KIOSK_ICON = {
    ready: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 11v-1a3 3 0 0 1 6 0v1M9 14a3 3 0 0 0 6 0"/></svg>',
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>'
  };

  function initKiosk() {
    const video = document.getElementById('kioskVideo');
    if (!video) return;

    const SF = window.SmartFace;
    const overlay = document.getElementById('kioskOverlay');
    const placeholder = document.getElementById('kioskPlaceholder');
    const hud = document.getElementById('kioskHud');
    const hudText = document.getElementById('kioskHudText');
    const startBtn = document.getElementById('kioskStartBtn');
    const stopBtn = document.getElementById('kioskStopBtn');
    const gateSelect = document.getElementById('kioskGate');
    const feedList = document.getElementById('feedList');
    const feedCount = document.getElementById('feedCount');
    const resultCard = document.getElementById('resultCard');
    const resultIcon = document.getElementById('resultIcon');
    const resultTitle = document.getElementById('resultTitle');
    const resultMessage = document.getElementById('resultMessage');
    const resultStudent = document.getElementById('resultStudent');
    const hasSummary = !!document.getElementById('kioskStatTotal');

    let stream = null;
    let running = false;
    let busy = false;
    let cooldownUntil = 0;
    let loopTimer = null;
    let scanCount = 0;
    let audioCtx = null;

    const COOLDOWN_MS = 6000;

    function setHud(text, live) {
      if (hudText) hudText.textContent = text;
      if (hud) hud.className = 'kiosk-hud' + (live ? ' live' : '');
    }

    function showResult(kind, title, message, student) {
      resultCard.className = 'result-card' + (kind === 'ready' ? '' : ' ' + kind);
      resultIcon.innerHTML = KIOSK_ICON[kind] || KIOSK_ICON.ready;
      resultTitle.textContent = title;
      resultMessage.textContent = message;

      if (student && resultStudent) {
        const avatar = '<span class="avatar lg">' + SF.escapeHtml(SF.initials(student.name)) + '</span>';
        resultStudent.innerHTML = avatar + '<div><b style="font-size:17px">' + SF.escapeHtml(student.name) + '</b></div>';
        resultStudent.classList.remove('hidden');
      } else if (resultStudent) {
        resultStudent.classList.add('hidden');
      }
    }

    function addFeed(kind, label, detail) {
      if (!feedList || !feedCount) return;
      const now = new Date();
      const p = function (n) { return String(n).padStart(2, '0'); };
      const colour = kind === 'success' ? '#4ade80' : kind === 'error' ? '#fca5a5' : '#a5f3fc';

      const row = document.createElement('div');
      row.className = 'feed-row';
      row.innerHTML = '<span style="width:17px;height:17px;display:inline-flex;color:' + colour + '">' +
        (SF.ICONS[kind] || SF.ICONS.info) + '</span>' +
        '<span><b>' + SF.escapeHtml(label) + '</b> · ' + SF.escapeHtml(detail) + '</span>' +
        '<span class="t">' + p(now.getHours() % 12 || 12) + ':' + p(now.getMinutes()) + '</span>';

      feedList.insertBefore(row, feedList.firstChild);
      while (feedList.children.length > 30) feedList.removeChild(feedList.lastChild);

      scanCount++;
      feedCount.textContent = scanCount + (scanCount === 1 ? ' scan' : ' scans');
    }

    function beep(ok) {
      try {
        audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = ok ? 880 : 240;
        gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.14, audioCtx.currentTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.3);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.32);
      } catch (e) { /* sound optional */ }
    }

    async function loadSummary() {
      if (!hasSummary) return;
      try {
        const data = await SF.api('/attendance/summary', { auth: false });
        const s = data.summary;
        document.getElementById('kioskStatTotal').textContent = s.totalStudents;
        document.getElementById('kioskStatPresent').textContent = s.presentStudents;
        document.getElementById('kioskStatAbsent').textContent = s.absentStudents;
        document.getElementById('kioskStatUnknown').textContent = s.unknownFacesToday;
        document.getElementById('kioskProgress').style.width = s.attendancePercentage + '%';
        document.getElementById('kioskSummaryDate').textContent = SF.formatDate(s.date) + ' · ' + s.scansToday + ' scans';
      } catch (e) { /* summary optional */ }
    }

    async function submitScan(descriptor) {
      busy = true;
      const gate = gateSelect ? gateSelect.value : 'Main Entrance';
      try {
        const data = await SF.api('/attendance/scan', {
          method: 'POST',
          auth: false,
          body: { descriptor: descriptor, gate: gate }
        });

        cooldownUntil = Date.now() + COOLDOWN_MS;

        if (data.result === 'MATCH') {
          showResult('success', 'PRESENT', data.message + ' · ' + data.confidence + '% match', data.student);
          addFeed('success', data.student.name, gate);
          beep(true);
        } else if (data.result === 'ALREADY_MARKED') {
          showResult('warn', 'ALREADY MARKED', data.message, data.student);
          addFeed('info', data.student.name, 'Attendance has already been recorded today.');
          beep(false);
        } else {
          showResult('error', 'NOT RECOGNISED', data.message, null);
          addFeed('error', 'Unknown face', 'No registered face matched.');
          beep(false);
        }

        await loadSummary();
      } catch (error) {
        setHud(error.message, false);
      } finally {
        busy = false;
      }
    }

    async function loop() {
      if (!running) return;

      if (!busy && Date.now() >= cooldownUntil && video.videoWidth) {
        try {
          const face = await detect(video);
          drawBox(overlay, video, face ? face.box : null);

          if (face) {
            setHud('Face detected — identifying…', true);
            await submitScan(face.descriptor);
          } else {
            setHud('Looking for a face… please stand in front of the camera.', true);
          }
        } catch (error) { /* Continue with the next cycle. */ }
      } else if (Date.now() < cooldownUntil) {
        setHud('Preparing the next scan…', true);
      }

      loopTimer = setTimeout(loop, 800);
    }

    function tickClock() {
      const clock = document.getElementById('kioskClock');
      const date = document.getElementById('kioskDate');
      if (!clock && !date) return;
      const now = new Date();
      const p = function (n) { return String(n).padStart(2, '0'); };
      let hours = now.getHours();
      const suffix = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12 || 12;
      if (clock) clock.textContent = hours + ':' + p(now.getMinutes()) + ' ' + suffix;
      if (date) date.textContent = SF.formatDate(SF.todayKey());
    }

    async function start() {
      if (!isSupported()) {
        setHud('Camera is not supported by this browser or device.', false);
        SF.toast('Camera is not supported. Use Chrome or Edge.', 'error', 'Camera Error');
        return;
      }

      startBtn.disabled = true;
      setHud('Loading camera and face models…', false);

      try {
        await loadModels(function (message) { setHud(message, false); });
        stream = await startCamera(video);

        placeholder.classList.add('hidden');
        stopBtn.disabled = false;
        running = true;
        cooldownUntil = Date.now() + 1200;

        setHud('Scanning is active — keep your face in front of the camera.', true);
        showResult('ready', 'READY', 'Attendance will be marked automatically when a student’s face appears.');
        await loadSummary();
        loop();
      } catch (error) {
        startBtn.disabled = false;
        setHud(error.message, false);
        SF.toast(error.message, 'error', 'Camera Error');
      }
    }

    function stop() {
      running = false;
      if (loopTimer) { clearTimeout(loopTimer); loopTimer = null; }
      stopCamera(stream, video);
      stream = null;
      placeholder.classList.remove('hidden');
      startBtn.disabled = false;
      stopBtn.disabled = true;
      if (overlay) overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
      setHud('Camera is off — select Start Scanning.', false);
      showResult('ready', 'STOPPED', 'The camera has stopped. Select “Start Scanning” to start again.');
    }

    startBtn.addEventListener('click', start);
    stopBtn.addEventListener('click', stop);
    window.addEventListener('beforeunload', function () { stopCamera(stream, video); });

    if (document.getElementById('kioskClock') || document.getElementById('kioskDate')) {
      tickClock();
      setInterval(tickClock, 20000);
    }
    if (hasSummary) {
      loadSummary();
      setInterval(loadSummary, 15000);
    }
  }

  window.FaceEngine = {
    MODEL_URL: MODEL_URL,
    isSupported: isSupported,
    hasLibrary: hasLibrary,
    loadModels: loadModels,
    startCamera: startCamera,
    stopCamera: stopCamera,
    detect: detect,
    captureDescriptor: captureDescriptor,
    averageDescriptors: averageDescriptors,
    snapshot: snapshot,
    drawBox: drawBox,
    distance: distance,
    wait: wait,
    isReady: function () { return modelsReady; }
  };

  /* Attach the scanner on pages that include its camera component. */
  function boot() {
    if (document.getElementById('kioskVideo')) initKiosk();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
