(function (global) {
  'use strict';

  const state = {
    config: null,
    subjects: [],
    selectedSubject: null,
    examSession: null,
    theoryAnswers: {},
    practiceAnswers: {},
    timerInterval: null,
    remainingSeconds: 0,
    securityGuard: null,
    submitting: false,
    lastSubmission: null
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(message, type = 'info', duration = 4500) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, duration);
  }

  function showView(viewId) {
    const views = ['viewHome', 'viewRegister', 'viewExam', 'viewResult', 'viewAdmin'];
    views.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', id !== viewId);
    });
    const inExam = viewId === 'viewExam';
    document.getElementById('mainHeader')?.classList.toggle('hidden', inExam);
    document.getElementById('mainFooter')?.classList.toggle('hidden', inExam);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function loadBootstrap() {
    const grid = document.getElementById('subjectsGrid');
    try {
      const data = await global.ApiClient.bootstrap();
      state.config = data.config;
      state.subjects = data.subjects || [];
      renderSubjects();
    } catch (err) {
      if (grid) {
        grid.innerHTML = `<div class="form-error">Error al conectar con el servidor: ${escapeHtml(err.message)}</div>`;
      }
    }
  }

  function renderSubjects() {
    const grid = document.getElementById('subjectsGrid');
    if (!grid) return;

    grid.innerHTML = state.subjects.map((sub) => {
      const disabled = sub.enabled === false;
      const topicsHtml = (sub.topics || []).slice(0, 5).map((t) => `<span class="topic-chip">${escapeHtml(t)}</span>`).join('');
      const extraCount = Math.max(0, (sub.topics || []).length - 5);
      return `
        <article class="subject-card">
          <div class="subject-card-top">
            <div>
              <span class="subject-code-tag">${escapeHtml(sub.code)}</span>
              <h3>${escapeHtml(sub.name)}</h3>
            </div>
            <span class="practice-badge">${escapeHtml(sub.badge || '50% / 50%')}</span>
          </div>
          <div class="subject-card-body">
            <p class="subject-desc">${escapeHtml(sub.description)}</p>
            <div class="subject-stats-row">
              <span class="stat-pill">📝 ${sub.theoryCount || 20} Preguntas Aleatorias (50%)</span>
              <span class="stat-pill">💻 1 Práctica Aleatoria (50%)</span>
              <span class="stat-pill">⏱ ${sub.durationMinutes || 70} min</span>
            </div>
            <div class="subject-topics-preview">
              ${topicsHtml}
              ${extraCount > 0 ? `<span class="topic-chip">+${extraCount} temas más</span>` : ''}
            </div>
          </div>
          <div class="subject-card-footer">
            ${disabled
              ? `<button type="button" class="btn-outline-dark btn-block" disabled>Evaluación Cerrada Temporalmente</button>`
              : `<button type="button" class="btn-primary-dark btn-block enter-subject-btn" data-id="${escapeHtml(sub.id)}">Ingresar a ${escapeHtml(sub.shortName)} →</button>`
            }
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('.enter-subject-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const subject = state.subjects.find((s) => s.id === btn.dataset.id);
        if (subject) openRegisterView(subject);
      });
    });
  }

  function openRegisterView(subject) {
    state.selectedSubject = subject;
    document.getElementById('regSubjectCode').textContent = subject.code;
    document.getElementById('regSubjectName').textContent = subject.name;
    document.getElementById('regSubjectDesc').textContent = subject.description;
    document.getElementById('regDuration').textContent = `${subject.durationMinutes || 70} minutos`;
    document.getElementById('regPracticeLabel').textContent = subject.practiceLabel || subject.badge;
    document.getElementById('ruleMinutes').textContent = `${subject.durationMinutes || 70} minutos`;
    document.getElementById('ruleAwaySec').textContent = `${state.config?.security?.strictAwayTimeoutSeconds || 60} segundos`;

    const topicsList = document.getElementById('regTopicsList');
    topicsList.innerHTML = (subject.topics || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('');

    const codeGroup = document.getElementById('accessCodeGroup');
    const codeInput = document.getElementById('stuAccessCode');
    if (subject.requiresCode) {
      codeGroup.classList.remove('hidden');
      codeInput.required = true;
    } else {
      codeGroup.classList.add('hidden');
      codeInput.required = false;
      codeInput.value = '';
    }

    // Pre-select suggested year if available
    const yearSel = document.getElementById('stuYear');
    if (subject.suggestedYears && subject.suggestedYears.length) {
      yearSel.value = subject.suggestedYears[0];
    }

    document.getElementById('regErrorMsg').classList.add('hidden');
    document.getElementById('acceptRulesCheck').checked = false;
    showView('viewRegister');
  }

  async function handleStartExam(e) {
    e.preventDefault();
    if (!state.selectedSubject) return;
    const errEl = document.getElementById('regErrorMsg');
    errEl.classList.add('hidden');

    const fullName = document.getElementById('stuFullName').value.trim();
    const year = document.getElementById('stuYear').value;
    const division = document.getElementById('stuDivision').value;
    const accessCode = document.getElementById('stuAccessCode').value.trim();

    if (!fullName || !year || !division) {
      errEl.textContent = 'Por favor completa Apellido y Nombre, Año y División.';
      errEl.classList.remove('hidden');
      return;
    }

    const startBtn = document.getElementById('startExamBtn');
    startBtn.disabled = true;
    startBtn.textContent = 'Preparando evaluación...';

    try {
      const data = await global.ApiClient.startExam({
        subjectId: state.selectedSubject.id,
        fullName,
        year,
        division,
        accessCode
      });

      state.examSession = {
        ...data,
        student: { fullName, year, division }
      };
      state.theoryAnswers = {};
      state.practiceAnswers = {};
      state.submitting = false;

      launchActiveExam();
    } catch (err) {
      errEl.textContent = err.message || 'No se pudo iniciar la evaluación.';
      errEl.classList.remove('hidden');
    } finally {
      startBtn.disabled = false;
      startBtn.textContent = 'Iniciar Examen Integrador →';
    }
  }

  function launchActiveExam() {
    const sess = state.examSession;
    showView('viewExam');

    document.getElementById('hudSubjectName').textContent = sess.subject.name;
    document.getElementById('hudStudentMeta').textContent = `${sess.student.fullName} · ${sess.student.year} · ${sess.student.division}`;
    document.getElementById('practiceTabTitle').textContent =
      sess.subject.practiceType === 'gestion-diagram' || sess.subject.practiceType === 'gestion-sql'
        ? 'Evaluación Práctica — Casos de Uso y DER (50%)'
        : 'Evaluación Práctica — Plataforma PSeInt (50%)';
    document.getElementById('practiceProgressBadge').textContent = '1 consigna aleatoria (50%)';

    renderTheoryQuestions();
    renderPracticeWorkspace();
    switchExamPart('theory');
    startCountdownTimer((sess.durationMinutes || 70) * 60);
    startSecurityGuard(sess.awayTimeoutSeconds || 60);
  }

  function renderTheoryQuestions() {
    const questions = state.examSession.theoryQuestions || [];
    const listEl = document.getElementById('theoryQuestionsList');
    const navEl = document.getElementById('theoryNavigator');

    navEl.innerHTML = questions.map((q, idx) =>
      `<button type="button" class="q-nav-pill" data-qidx="${idx}" id="qnav_${escapeHtml(q.id)}">${idx + 1}</button>`
    ).join('');

    navEl.querySelectorAll('.q-nav-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = questions[Number(btn.dataset.qidx)];
        const card = document.getElementById(`qcard_${q.id}`);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });

    listEl.innerHTML = questions.map((q, idx) => {
      const typeLabel =
        q.type === 'single'
          ? 'Opción Múltiple (1 correcta)'
          : q.type === 'multiple'
            ? 'Opción Múltiple (Varias correctas)'
            : 'Pregunta a Desarrollar';

      let inputHtml = '';
      if (q.type === 'single') {
        inputHtml = `<div class="options-stack">${(q.options || []).map((opt, oIdx) => `
          <label class="option-row">
            <input type="radio" name="q_${escapeHtml(q.id)}" value="${oIdx}" data-qid="${escapeHtml(q.id)}" data-qtype="single" />
            <span>${escapeHtml(opt)}</span>
          </label>
        `).join('')}</div>`;
      } else if (q.type === 'multiple') {
        inputHtml = `<div class="options-stack">${(q.options || []).map((opt, oIdx) => `
          <label class="option-row">
            <input type="checkbox" name="q_${escapeHtml(q.id)}" value="${oIdx}" data-qid="${escapeHtml(q.id)}" data-qtype="multiple" />
            <span>${escapeHtml(opt)}</span>
          </label>
        `).join('')}</div>`;
      } else {
        inputHtml = `<textarea class="open-textarea" data-qid="${escapeHtml(q.id)}" data-qtype="open" placeholder="Escribe tu respuesta desarrollada aquí con claridad y fundamentos técnicos..."></textarea>`;
      }

      return `
        <article class="question-card" id="qcard_${escapeHtml(q.id)}">
          <div class="question-meta">
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <span class="q-number-badge">Pregunta ${idx + 1}</span>
              <span class="topic-badge">${escapeHtml(q.topic)}</span>
            </div>
            <span class="type-badge ${escapeHtml(q.type)}">${typeLabel}</span>
          </div>
          <p class="question-text">${escapeHtml(q.text)}</p>
          ${inputHtml}
        </article>
      `;
    }).join('');

    listEl.querySelectorAll('input[data-qtype="single"]').forEach((inp) => {
      inp.addEventListener('change', () => {
        state.theoryAnswers[inp.dataset.qid] = Number(inp.value);
        updateTheoryProgress(inp.dataset.qid);
      });
    });

    listEl.querySelectorAll('input[data-qtype="multiple"]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const qid = inp.dataset.qid;
        const checked = [...listEl.querySelectorAll(`input[data-qid="${qid}"]:checked`)].map((c) => Number(c.value));
        state.theoryAnswers[qid] = checked;
        updateTheoryProgress(qid);
      });
    });

    listEl.querySelectorAll('textarea[data-qtype="open"]').forEach((ta) => {
      ta.addEventListener('input', () => {
        state.theoryAnswers[ta.dataset.qid] = ta.value;
        updateTheoryProgress(ta.dataset.qid);
      });
    });

    updateTheoryProgress();
  }

  function isQuestionAnswered(q) {
    const val = state.theoryAnswers[q.id];
    if (q.type === 'single') return val !== undefined && val !== null;
    if (q.type === 'multiple') return Array.isArray(val) && val.length > 0;
    return typeof val === 'string' && val.trim().length > 0;
  }

  function updateTheoryProgress(changedQid) {
    const questions = state.examSession?.theoryQuestions || [];
    let answered = 0;
    questions.forEach((q) => {
      const done = isQuestionAnswered(q);
      if (done) answered++;
      if (!changedQid || changedQid === q.id) {
        document.getElementById(`qnav_${q.id}`)?.classList.toggle('answered', done);
        document.getElementById(`qcard_${q.id}`)?.classList.toggle('answered-card', done);
      }
    });
    const badge = document.getElementById('theoryProgressBadge');
    if (badge) badge.textContent = `${answered} / ${questions.length} respondidas`;
  }

  function renderPracticeWorkspace() {
    const container = document.getElementById('practiceWorkspaceContainer');
    const sess = state.examSession;
    if (sess.subject.practiceType === 'gestion-diagram' || sess.subject.practiceType === 'gestion-sql') {
      global.GestionLabUI.renderGestionLab(
        container,
        sess.practiceExercises || [],
        state.practiceAnswers,
        null,
        () => {}
      );
    } else {
      global.PSeIntUI.renderPSeIntIDE(
        container,
        sess.practiceExercises || [],
        state.practiceAnswers,
        () => {}
      );
    }
  }

  function switchExamPart(part) {
    const isTheory = part === 'theory';
    document.getElementById('tabTheoryBtn').classList.toggle('active', isTheory);
    document.getElementById('tabPracticeBtn').classList.toggle('active', !isTheory);
    document.getElementById('examTheoryPanel').classList.toggle('hidden', !isTheory);
    document.getElementById('examPracticePanel').classList.toggle('hidden', isTheory);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startCountdownTimer(totalSeconds) {
    stopCountdownTimer();
    const endAt = Date.now() + totalSeconds * 1000;
    state.remainingSeconds = totalSeconds;

    const renderTimer = () => {
      const rem = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      state.remainingSeconds = rem;
      const mins = Math.floor(rem / 60);
      const secs = rem % 60;
      const disp = document.getElementById('examTimerDisplay');
      const pill = document.getElementById('examTimerPill');
      if (disp) disp.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      if (pill) {
        pill.classList.toggle('warn', rem <= 600 && rem > 300);
        pill.classList.toggle('critical', rem <= 300);
      }
      if (rem === 600) showToast('Quedan 10 minutos para finalizar la evaluación.', 'info');
      if (rem === 300) showToast('¡Atención! Quedan 5 minutos. Revisa tus respuestas y código.', 'danger');
      if (rem <= 0) {
        stopCountdownTimer();
        showToast('Se agotó el tiempo de 70 minutos. Enviando evaluación automáticamente...', 'danger', 6000);
        finalizeExam({ autoSubmittedByTimeout: true });
      }
    };

    renderTimer();
    state.timerInterval = setInterval(renderTimer, 500);
  }

  function stopCountdownTimer() {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
  }

  function startSecurityGuard(awayLimitSeconds) {
    if (state.securityGuard) state.securityGuard.stop();
    const overlay = document.getElementById('securityOverlay');
    const countdownNum = document.getElementById('secCountdownNumber');
    const reasonEl = document.getElementById('secOverlayReason');
    const hudBadge = document.getElementById('hudSecurityBadge');

    const updateHudBadge = (snap) => {
      if (!hudBadge) return;
      const count = snap.awayCount || 0;
      hudBadge.textContent = count === 0 ? '🛡 Seguro (0 salidas)' : `⚠ ${count} salida(s) registrada(s)`;
      hudBadge.classList.toggle('alert', count > 0 || (snap.copyAttempts || 0) > 0);
    };

    state.securityGuard = new global.ExamSecurityGuard({
      awayLimitSeconds,
      onWarning: (msg) => {
        showToast(msg, 'danger', 4500);
        updateHudBadge(state.securityGuard.getSnapshot());
      },
      onAwayTick: ({ remaining, reason }) => {
        if (overlay) overlay.classList.remove('hidden');
        if (countdownNum) countdownNum.textContent = String(remaining);
        if (reasonEl) reasonEl.textContent = reason || 'Saliste de la pestaña de evaluación.';
      },
      onReturn: (ev, snap) => {
        if (overlay) overlay.classList.add('hidden');
        updateHudBadge(snap);
        showToast(
          `⚠ Regresaste tras ${ev.durationSeconds}s fuera (máximo permitido: ${awayLimitSeconds}s). Incidencia registrada.`,
          'danger',
          6000
        );
      },
      onInvalidate: (reason, snap) => {
        if (overlay) overlay.classList.add('hidden');
        updateHudBadge(snap);
        showToast(`EXAMEN INVALIDADO: ${reason}`, 'danger', 8000);
        finalizeExam({ securitySnapshot: snap });
      }
    });

    state.securityGuard.start();
  }

  async function finalizeExam(opts = {}) {
    if (state.submitting || !state.examSession) return;
    state.submitting = true;
    stopCountdownTimer();

    const securitySnap = opts.securitySnapshot || (state.securityGuard ? state.securityGuard.getSnapshot() : {
      invalidated: false,
      invalidReason: '',
      awayEvents: [],
      copyAttempts: 0
    });

    if (state.securityGuard) {
      state.securityGuard.stop();
      state.securityGuard = null;
    }
    document.getElementById('securityOverlay')?.classList.add('hidden');

    const sess = state.examSession;
    try {
      const res = await global.ApiClient.submitExam({
        sessionToken: sess.sessionToken,
        sessionId: sess.sessionId,
        subjectId: sess.subject.id,
        student: sess.student,
        startedAt: sess.startedAt,
        theoryAnswers: state.theoryAnswers,
        practiceAnswers: state.practiceAnswers,
        security: securitySnap,
        autoSubmittedByTimeout: Boolean(opts.autoSubmittedByTimeout)
      });

      state.lastSubmission = res.submission;
      state.examSession = null;
      renderResultView(res.submission);
    } catch (err) {
      state.submitting = false;
      showToast(`Error al enviar el examen: ${err.message}. Reintenta finalizar.`, 'danger', 7000);
    }
  }

  function renderResultView(sub) {
    showView('viewResult');
    const container = document.getElementById('resultContent');
    const isInvalid = sub.status === 'INVALIDADO';

    const practiceHtml = (sub.practice?.details || []).map((pd) => `
      <div class="der-item-card" style="margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap">
          <strong>${escapeHtml(pd.title || pd.exerciseId)}</strong>
          <span class="pts-chip">${Number(pd.score || 0).toFixed(2)}% / ${Number(pd.weight || 25)}%</span>
        </div>
        <p style="margin:6px 0 0;font-size:0.86rem;color:#65524e">${escapeHtml(pd.feedback || '')}</p>
      </div>
    `).join('');

    container.innerHTML = `
      <div class="result-hero ${isInvalid ? 'invalid' : ''}">
        <div class="result-hero-top">
          <div>
            <span class="result-status-pill">${escapeHtml(sub.gradeLabel || sub.status)}</span>
            <h2 style="margin:0 0 6px">${escapeHtml(sub.subjectName)}</h2>
            <p style="margin:0;opacity:0.9">
              <strong>${escapeHtml(sub.student?.fullName)}</strong> · ${escapeHtml(sub.student?.year)} · ${escapeHtml(sub.student?.division)} · Código: <code>${escapeHtml(sub.verificationCode)}</code>
            </p>
            ${isInvalid ? `<p style="margin:10px 0 0;color:#fecaca;font-weight:700">Motivo de invalidación: ${escapeHtml(sub.security?.invalidReason)}</p>` : ''}
            ${sub.autoSubmittedByTimeout ? `<p style="margin:8px 0 0;color:#fde68a;font-weight:600">⏱ Examen entregado automáticamente al finalizar los 70 minutos reglamentarios.</p>` : ''}
          </div>
          <div class="result-grade-circle">
            <strong>${Number(sub.finalGrade || 0).toFixed(2)}</strong>
            <span>NOTA / 10</span>
          </div>
        </div>

        <div class="result-score-grid">
          <div class="r-score-box">
            <span>Teoría (50%)</span>
            <strong>${Number(sub.theory?.percentage || 0).toFixed(2)}%</strong>
          </div>
          <div class="r-score-box">
            <span>Práctica (50%)</span>
            <strong>${Number(sub.practice?.percentage || 0).toFixed(2)}%</strong>
          </div>
          <div class="r-score-box">
            <span>Puntaje Total</span>
            <strong>${Number(sub.totalPercentage || 0).toFixed(2)}%</strong>
          </div>
          <div class="r-score-box">
            <span>Tiempo Empleado</span>
            <strong>${global.PdfGenerator.formatDuration(sub.elapsedSeconds)}</strong>
          </div>
        </div>
      </div>

      <div class="result-actions-bar">
        <button type="button" class="btn-primary-dark btn-lg" id="downloadPdfBtn">📄 Descargar Constancia en .PDF</button>
        <button type="button" class="btn-outline-dark btn-lg" id="printResultBtn">🖨 Imprimir</button>
        <button type="button" class="btn-gold btn-lg" id="resultBackHomeBtn">← Volver al Inicio</button>
      </div>

      <div class="result-detail-card">
        <h3>Resumen de Evaluación Práctica (${Number(sub.practice?.percentage || 0).toFixed(2)}% / 50%)</h3>
        ${practiceHtml || '<p>Sin detalles prácticos.</p>'}
      </div>

      <div class="result-detail-card">
        <h3>Auditoría de Ciberseguridad</h3>
        <p style="margin:0;font-size:0.9rem">
          <strong>Salidas de pestaña/ventana:</strong> ${sub.security?.awayCount || 0} ·
          <strong>Tiempo máximo fuera:</strong> ${sub.security?.maxAwaySeconds || 0}s (límite 60s) ·
          <strong>Intentos bloqueados de copia/atajos:</strong> ${sub.security?.copyAttempts || 0}
        </p>
      </div>

      <div class="result-detail-card">
        <h3>Criterio de Pensamiento Crítico y Revisión Docente</h3>
        <p style="margin:0;font-size:0.9rem;color:#65524e">
          Las preguntas de desarrollo se evalúan reconociendo tu argumentación, pensamiento crítico y acercamiento a la definición técnica. En la práctica se valora tu desarrollo lógico hacia el resultado final. El docente <strong>Tec. Sup. Guardia Sebastián Nicolás</strong> puede revisar tus respuestas, código o diagramas desde el Panel Administrador.
        </p>
      </div>
    `;

    document.getElementById('downloadPdfBtn').addEventListener('click', () => {
      global.PdfGenerator.generateExamPDF(sub, state.config);
    });
    document.getElementById('printResultBtn').addEventListener('click', () => window.print());
    document.getElementById('resultBackHomeBtn').addEventListener('click', () => {
      loadBootstrap();
      showView('viewHome');
    });
  }

  function wireGlobalEvents() {
    document.getElementById('brandHomeBtn').addEventListener('click', () => {
      if (state.examSession) return;
      loadBootstrap();
      showView('viewHome');
    });
    document.getElementById('navHomeBtn').addEventListener('click', () => {
      if (state.examSession) return;
      loadBootstrap();
      showView('viewHome');
    });
    document.getElementById('navAdminBtn').addEventListener('click', () => {
      if (state.examSession) return;
      showView('viewAdmin');
      global.AdminPanel.mount(document.getElementById('adminRoot'), {
        onBackHome: () => {
          loadBootstrap();
          showView('viewHome');
        },
        showToast
      });
    });

    document.getElementById('regBackBtn').addEventListener('click', () => showView('viewHome'));
    document.getElementById('studentRegisterForm').addEventListener('submit', handleStartExam);

    document.getElementById('tabTheoryBtn').addEventListener('click', () => switchExamPart('theory'));
    document.getElementById('tabPracticeBtn').addEventListener('click', () => switchExamPart('practice'));
    document.getElementById('goToPracticeBtn').addEventListener('click', () => switchExamPart('practice'));
    document.getElementById('backToTheoryBtn').addEventListener('click', () => switchExamPart('theory'));

    const askConfirmFinish = () => {
      const qs = state.examSession?.theoryQuestions || [];
      const answered = qs.filter(isQuestionAnswered).length;
      const msg = answered < qs.length
        ? `Has respondido ${answered} de ${qs.length} preguntas teóricas. ¿Deseas finalizar y entregar el examen ahora?`
        : '¿Confirmas que deseas finalizar y entregar tu examen integrador para ver tu nota final?';
      if (confirm(msg)) {
        finalizeExam();
      }
    };

    document.getElementById('finishExamBtn').addEventListener('click', askConfirmFinish);
    document.getElementById('finishExamBottomBtn').addEventListener('click', askConfirmFinish);

    document.getElementById('hudFullscreenBtn').addEventListener('click', () => {
      state.securityGuard?.requestFullscreenSafe();
    });

    document.getElementById('secReturnBtn').addEventListener('click', () => {
      state.securityGuard?.requestFullscreenSafe();
      document.getElementById('securityOverlay')?.classList.add('hidden');
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    wireGlobalEvents();
    loadBootstrap();
  });

  global.IntegradoresApp = {
    state,
    showToast,
    showView,
    loadBootstrap
  };
})(window);
