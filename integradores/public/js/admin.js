(function (global) {
  'use strict';

  const adminState = {
    rootEl: null,
    callbacks: null,
    dashboard: null,
    activeTab: 'submissions',
    selectedSubjectId: 'et1',
    filters: {
      subjectId: 'all',
      status: 'all',
      query: ''
    }
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, type = 'info') {
    adminState.callbacks?.showToast?.(msg, type);
  }

  function mount(rootEl, callbacks) {
    adminState.rootEl = rootEl;
    adminState.callbacks = callbacks || {};
    if (global.ApiClient.getToken()) {
      loadDashboard();
    } else {
      renderLogin();
    }
  }

  function renderLogin(errorMsg = '') {
    adminState.rootEl.innerHTML = `
      <div class="admin-login-box">
        <div class="admin-login-header">
          <img src="assets/logos/LOGO1.png" alt="Logo C.E.N. N° 406" />
          <h2>Panel de Administrador</h2>
          <p style="margin:0;font-size:0.86rem;color:#65524e">Acceso exclusivo docente · Tec. Sup. Guardia Sebastián Nicolás</p>
        </div>

        <form id="adminLoginForm" class="styled-form">
          <div class="form-group">
            <label for="admUser">USUARIO DOCENTE</label>
            <input type="text" id="admUser" required autocomplete="username" placeholder="Ej: sguardia" />
          </div>
          <div class="form-group">
            <label for="admPass">CONTRASEÑA</label>
            <input type="password" id="admPass" required autocomplete="current-password" placeholder="••••••••••" />
          </div>
          ${errorMsg ? `<div class="form-error">${escapeHtml(errorMsg)}</div>` : ''}
          <button type="submit" class="btn-primary-dark btn-block btn-lg" id="admLoginSubmit">Ingresar al Panel →</button>
          <button type="button" class="btn-outline-dark btn-block" id="admBackHomeBtn">← Volver a la Plataforma</button>
        </form>
      </div>
    `;

    document.getElementById('admBackHomeBtn').addEventListener('click', () => adminState.callbacks?.onBackHome?.());
    document.getElementById('adminLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = document.getElementById('admUser').value.trim();
      const pass = document.getElementById('admPass').value;
      const btn = document.getElementById('admLoginSubmit');
      btn.disabled = true;
      btn.textContent = 'Verificando credenciales...';
      try {
        await global.ApiClient.adminLogin(user, pass);
        toast('Sesión de administrador iniciada correctamente.', 'success');
        await loadDashboard();
      } catch (err) {
        renderLogin(err.message || 'Credenciales incorrectas.');
      }
    });
  }

  async function loadDashboard() {
    try {
      const data = await global.ApiClient.adminDashboard();
      adminState.dashboard = data;
      renderDashboard();
    } catch (err) {
      if (err.status === 401) {
        global.ApiClient.adminLogout();
        renderLogin('Tu sesión expiró. Inicia sesión nuevamente.');
      } else {
        adminState.rootEl.innerHTML = `<div class="form-error">Error cargando panel: ${escapeHtml(err.message)}</div>`;
      }
    }
  }

  function renderDashboard() {
    const d = adminState.dashboard;
    if (!d) return;

    const persistLabel = d.persistence === 'local-filesystem-json'
      ? 'Base JSON Local (data/*.json)'
      : 'Vercel Serverless JSON';

    adminState.rootEl.innerHTML = `
      <div class="admin-header-bar">
        <div>
          <h2>🔐 Panel de Control Docente — C.E.N. N° 406</h2>
          <p style="margin:0;font-size:0.86rem;opacity:0.9">
            Docente: <strong>${escapeHtml(d.config?.teacher?.name || 'Guardia Sebastián Nicolás')}</strong> ·
            Persistencia: <code>${escapeHtml(persistLabel)}</code>
          </p>
        </div>
        <div class="action-btns">
          <button type="button" class="btn-outline-gold btn-sm" id="admExportCsv">⬇ Exportar Planilla CSV</button>
          <button type="button" class="btn-outline-gold btn-sm" id="admExportJson">⬇ Respaldo JSON</button>
          <button type="button" class="btn-gold btn-sm" id="admRefreshBtn">↻ Actualizar</button>
          <button type="button" class="btn-danger btn-sm" id="admLogoutBtn">Cerrar Sesión</button>
        </div>
      </div>

      <div class="admin-kpi-grid">
        <div class="kpi-card"><span>Exámenes Rendidos</span><strong>${d.stats.total}</strong></div>
        <div class="kpi-card ok"><span>Aprobados</span><strong>${d.stats.approved}</strong></div>
        <div class="kpi-card"><span>Desaprobados</span><strong>${d.stats.failed}</strong></div>
        <div class="kpi-card bad"><span>Invalidados (60s)</span><strong>${d.stats.invalidated}</strong></div>
        <div class="kpi-card"><span>Promedio General</span><strong>${Number(d.stats.avgGrade || 0).toFixed(2)} / 10</strong></div>
      </div>

      <div class="admin-nav-tabs">
        <button type="button" class="admin-tab-btn ${adminState.activeTab === 'submissions' ? 'active' : ''}" data-tab="submissions">📋 Exámenes y Calificaciones (${d.submissions.length})</button>
        <button type="button" class="admin-tab-btn ${adminState.activeTab === 'questions' ? 'active' : ''}" data-tab="questions">📝 Banco de Preguntas Teóricas</button>
        <button type="button" class="admin-tab-btn ${adminState.activeTab === 'practice' ? 'active' : ''}" data-tab="practice">💻 Banco Práctico Aleatorio (PSeInt / UML-DER)</button>
        <button type="button" class="admin-tab-btn ${adminState.activeTab === 'config' ? 'active' : ''}" data-tab="config">⚙ Asignaturas y Ciberseguridad</button>
      </div>

      <div id="adminTabContent"></div>
      <div id="adminModalSlot"></div>
    `;

    document.getElementById('admLogoutBtn').addEventListener('click', () => {
      global.ApiClient.adminLogout();
      toast('Sesión cerrada.', 'info');
      renderLogin();
    });
    document.getElementById('admRefreshBtn').addEventListener('click', loadDashboard);
    document.getElementById('admExportCsv').addEventListener('click', exportCsv);
    document.getElementById('admExportJson').addEventListener('click', exportJson);

    adminState.rootEl.querySelectorAll('.admin-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        adminState.activeTab = btn.dataset.tab;
        renderDashboard();
      });
    });

    const tabContainer = document.getElementById('adminTabContent');
    if (adminState.activeTab === 'submissions') renderSubmissionsTab(tabContainer);
    else if (adminState.activeTab === 'questions') renderQuestionsTab(tabContainer);
    else if (adminState.activeTab === 'practice') renderPracticeTab(tabContainer);
    else if (adminState.activeTab === 'config') renderConfigTab(tabContainer);
  }

  // ==================== TAB 1: SUBMISSIONS & GRADING ====================
  function renderSubmissionsTab(container) {
    const d = adminState.dashboard;
    const f = adminState.filters;

    const filtered = (d.submissions || []).filter((s) => {
      if (f.subjectId !== 'all' && s.subjectId !== f.subjectId) return false;
      if (f.status !== 'all' && s.status !== f.status) return false;
      if (f.query) {
        const q = f.query.toLowerCase();
        const hay = `${s.student?.fullName} ${s.student?.year} ${s.student?.division} ${s.subjectName} ${s.verificationCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const subjOptions = d.subjects.map((s) =>
      `<option value="${escapeHtml(s.id)}" ${f.subjectId === s.id ? 'selected' : ''}>${escapeHtml(s.shortName)}</option>`
    ).join('');

    const rowsHtml = filtered.length === 0
      ? `<tr><td colspan="9" style="text-align:center;padding:24px;color:#65524e">No hay exámenes registrados con los filtros actuales.</td></tr>`
      : filtered.map((sub) => `
        <tr>
          <td>
            <strong>${escapeHtml(sub.student?.fullName)}</strong><br />
            <small style="color:#65524e">${escapeHtml(sub.student?.year)} · ${escapeHtml(sub.student?.division)} · <code>${escapeHtml(sub.verificationCode)}</code></small>
          </td>
          <td><span class="topic-badge">${escapeHtml(sub.subjectCode || sub.subjectId)}</span><br /><small>${escapeHtml(sub.subjectName)}</small></td>
          <td>${Number(sub.theory?.percentage || 0).toFixed(2)}%</td>
          <td>${Number(sub.practice?.percentage || 0).toFixed(2)}%</td>
          <td><strong>${Number(sub.totalPercentage || 0).toFixed(2)}%</strong></td>
          <td><strong style="font-size:1.05rem">${Number(sub.finalGrade || 0).toFixed(2)}</strong> / 10</td>
          <td><span class="status-badge ${escapeHtml(sub.status)}">${escapeHtml(sub.status)}</span></td>
          <td>
            <small>
              Salidas: <strong>${sub.security?.awayCount || 0}</strong> (máx ${sub.security?.maxAwaySeconds || 0}s)<br />
              Bloqueos: ${sub.security?.copyAttempts || 0}
            </small>
          </td>
          <td>
            <div class="action-btns">
              <button type="button" class="btn-primary-dark btn-sm adm-grade-btn" data-id="${escapeHtml(sub.id)}">✎ Revisar / Calificar</button>
              <button type="button" class="btn-outline-dark btn-sm adm-pdf-btn" data-id="${escapeHtml(sub.id)}">📄 PDF</button>
              <button type="button" class="btn-danger btn-sm adm-del-sub-btn" data-id="${escapeHtml(sub.id)}">🗑</button>
            </div>
          </td>
        </tr>
      `).join('');

    container.innerHTML = `
      <div class="admin-card">
        <div class="admin-toolbar">
          <div class="admin-filters">
            <input type="text" id="subSearchInput" placeholder="Buscar alumno, año, código..." value="${escapeHtml(f.query)}" />
            <select id="subSubjectFilter">
              <option value="all">Todas las asignaturas</option>
              ${subjOptions}
            </select>
            <select id="subStatusFilter">
              <option value="all" ${f.status === 'all' ? 'selected' : ''}>Todos los estados</option>
              <option value="APROBADO" ${f.status === 'APROBADO' ? 'selected' : ''}>Aprobados</option>
              <option value="DESAPROBADO" ${f.status === 'DESAPROBADO' ? 'selected' : ''}>Desaprobados</option>
              <option value="INVALIDADO" ${f.status === 'INVALIDADO' ? 'selected' : ''}>Invalidados</option>
            </select>
          </div>
          <button type="button" class="btn-primary-dark btn-sm" id="admAddManualSubBtn">+ Agregar Registro Manual</button>
        </div>

        <div class="table-scroll">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Estudiante</th>
                <th>Asignatura</th>
                <th>Teoría /50%</th>
                <th>Práctica /50%</th>
                <th>Total /100%</th>
                <th>Nota</th>
                <th>Estado</th>
                <th>Ciberseguridad</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('subSearchInput').addEventListener('input', (e) => {
      adminState.filters.query = e.target.value;
      renderSubmissionsTab(container);
    });
    document.getElementById('subSubjectFilter').addEventListener('change', (e) => {
      adminState.filters.subjectId = e.target.value;
      renderSubmissionsTab(container);
    });
    document.getElementById('subStatusFilter').addEventListener('change', (e) => {
      adminState.filters.status = e.target.value;
      renderSubmissionsTab(container);
    });
    document.getElementById('admAddManualSubBtn').addEventListener('click', openAddSubmissionModal);

    container.querySelectorAll('.adm-grade-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sub = d.submissions.find((s) => s.id === btn.dataset.id);
        if (sub) openGradeSubmissionModal(sub);
      });
    });

    container.querySelectorAll('.adm-pdf-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sub = d.submissions.find((s) => s.id === btn.dataset.id);
        if (sub) global.PdfGenerator.generateExamPDF(sub, d.config);
      });
    });

    container.querySelectorAll('.adm-del-sub-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Eliminar permanentemente este examen entregado?')) return;
        try {
          await global.ApiClient.adminDeleteSubmission(btn.dataset.id);
          toast('Examen eliminado correctamente.', 'success');
          await loadDashboard();
        } catch (err) {
          toast(err.message, 'danger');
        }
      });
    });
  }

  function openAddSubmissionModal() {
    const d = adminState.dashboard;
    const subjOpts = d.subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
    openModal('Agregar Registro Manual de Examen', `
      <form id="manualSubForm" class="styled-form">
        <div class="form-group">
          <label>Asignatura</label>
          <select id="msSubject" required>${subjOpts}</select>
        </div>
        <div class="form-group">
          <label>Apellido y Nombre</label>
          <input type="text" id="msName" required placeholder="Ej: López, Sofía" />
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label>Año</label>
            <select id="msYear" required>
              <option value="1° Año">1° Año</option>
              <option value="2° Año">2° Año</option>
              <option value="3° Año">3° Año</option>
              <option value="4° Año">4° Año</option>
              <option value="5° Año">5° Año</option>
              <option value="6° Año">6° Año</option>
            </select>
          </div>
          <div class="form-group">
            <label>División</label>
            <select id="msDiv" required>
              <option value="1° DIV.">1° DIV.</option>
              <option value="2° DIV.">2° DIV.</option>
            </select>
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label>Puntaje Teoría (0 a 50%)</label>
            <input type="number" id="msTheory" min="0" max="50" step="0.5" value="40" required />
          </div>
          <div class="form-group">
            <label>Puntaje Práctica (0 a 50%)</label>
            <input type="number" id="msPractice" min="0" max="50" step="0.5" value="40" required />
          </div>
        </div>
        <div class="form-group">
          <label>Observaciones del Docente</label>
          <textarea id="msNotes" rows="3" placeholder="Examen rendido presencialmente / recuperatorio..."></textarea>
        </div>
        <button type="submit" class="btn-primary-dark btn-block">Guardar Registro</button>
      </form>
    `);

    document.getElementById('manualSubForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await global.ApiClient.adminAddSubmission({
          subjectId: document.getElementById('msSubject').value,
          fullName: document.getElementById('msName').value.trim(),
          year: document.getElementById('msYear').value,
          division: document.getElementById('msDiv').value,
          theoryPercentage: Number(document.getElementById('msTheory').value),
          practicePercentage: Number(document.getElementById('msPractice').value),
          teacherNotes: document.getElementById('msNotes').value.trim()
        });
        closeModal();
        toast('Registro agregado correctamente.', 'success');
        await loadDashboard();
      } catch (err) {
        toast(err.message, 'danger');
      }
    });
  }

  function openGradeSubmissionModal(sub) {
    const breakdown = sub.theory?.breakdown || [];
    const openQs = breakdown.filter((b) => b.type === 'open');
    const practiceDetails = sub.practice?.details || [];

    const openQsHtml = openQs.length === 0
      ? '<p style="font-size:0.86rem;color:#65524e">Sin preguntas de desarrollo registradas en este examen.</p>'
      : openQs.map((q) => `
        <div class="der-item-card" style="margin-bottom:10px">
          <div style="font-weight:700;font-size:0.88rem;margin-bottom:6px">${escapeHtml(q.text)}</div>
          <div style="background:#fff;border:1px solid #e5dcc3;border-radius:8px;padding:10px;font-size:0.86rem;margin-bottom:8px">
            <strong>Respuesta del alumno:</strong><br />${escapeHtml(q.answer || '(Sin respuesta)')}
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <label style="font-size:0.8rem;font-weight:700">Puntaje (máx ${q.maxPts}):</label>
            <input type="number" class="open-q-score-inp" data-qid="${escapeHtml(q.questionId)}" min="0" max="${q.maxPts}" step="0.25" value="${Number(q.earned || 0)}" style="width:90px;padding:6px 8px;border:1.5px solid #d5cab0;border-radius:7px" />
            <small style="color:#65524e">${escapeHtml(q.feedback || '')}</small>
          </div>
        </div>
      `).join('');

    const practiceHtml = practiceDetails.length === 0
      ? '<p style="font-size:0.86rem;color:#65524e">Sin entregas prácticas registradas.</p>'
      : practiceDetails.map((pd, idx) => `
        <div class="der-item-card" style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px">
            <strong>${escapeHtml(pd.title || pd.exerciseId)}</strong>
            <span class="pts-chip">${Number(pd.score || 0).toFixed(2)}% / ${Number(pd.weight || 50)}%</span>
          </div>
          <p style="margin:0 0 8px;font-size:0.84rem;color:#65524e">${escapeHtml(pd.feedback || '')}</p>
          ${pd.diagramData ? `
            <div class="svg-canvas-box" style="margin-bottom:10px">
              <div class="svg-canvas-title">Diagrama de Casos de Uso entregado por el estudiante</div>
              ${global.GestionLabUI.renderUseCaseSvg(pd.diagramData.useCaseDiagram, pd.title)}
            </div>
            <div class="svg-canvas-box">
              <div class="svg-canvas-title">Diagrama Entidad-Relación (DER) entregado por el estudiante</div>
              ${global.GestionLabUI.renderDerSvg(pd.diagramData.derDiagram)}
            </div>
          ` : ''}
          ${pd.code ? `
            <pre class="code-preview">${escapeHtml(pd.code)}</pre>
            <div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <input type="text" class="adm-test-inputs" data-pidx="${idx}" placeholder="Entradas separadas por coma (ej: 8, 6)" style="flex:1;padding:6px 10px;border:1px solid #d5cab0;border-radius:7px;font-size:0.82rem" />
              <button type="button" class="btn-ide btn-run btn-sm adm-run-student-code" data-pidx="${idx}">▶ Probar Código</button>
            </div>
            <pre class="console-output-pre hidden" id="admCodeOut_${idx}" style="margin-top:8px;min-height:48px"></pre>
          ` : ''}
        </div>
      `).join('');

    openModal(`Revisar y Calificar — ${sub.student?.fullName}`, `
      <form id="gradeSubForm" class="styled-form">
        <div class="form-row-2">
          <div class="form-group">
            <label>Apellido y Nombre</label>
            <input type="text" id="gsName" value="${escapeHtml(sub.student?.fullName)}" required />
          </div>
          <div class="form-row-2">
            <div class="form-group">
              <label>Año</label>
              <input type="text" id="gsYear" value="${escapeHtml(sub.student?.year)}" required />
            </div>
            <div class="form-group">
              <label>División</label>
              <input type="text" id="gsDiv" value="${escapeHtml(sub.student?.division)}" required />
            </div>
          </div>
        </div>

        <div class="security-rules-box">
          <strong>Auditoría Ciberseguridad:</strong>
          Salidas de pestaña: <strong>${sub.security?.awayCount || 0}</strong> ·
          Máx. tiempo fuera: <strong>${sub.security?.maxAwaySeconds || 0}s</strong> ·
          Intentos bloqueados: <strong>${sub.security?.copyAttempts || 0}</strong>
          ${sub.security?.invalidReason ? `<div style="color:#991b1b;font-weight:700;margin-top:4px">${escapeHtml(sub.security.invalidReason)}</div>` : ''}
          <label class="accept-check" style="margin-top:8px">
            <input type="checkbox" id="gsInvalidated" ${sub.security?.invalidated ? 'checked' : ''} />
            <span>Marcar examen como INVALIDADO (Nota: 0)</span>
          </label>
        </div>

        <div>
          <h4 style="margin:4px 0 10px">Preguntas de Desarrollo (Revisión Docente)</h4>
          ${openQsHtml}
        </div>

        <div>
          <h4 style="margin:4px 0 10px">Práctica Desarrollada por el Alumno</h4>
          ${practiceHtml}
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label>Puntaje Teoría Final (0 a 50%) — deja igual para recalcular automático desde desarrollo</label>
            <input type="number" id="gsTheoryPct" min="0" max="50" step="0.01" value="${Number(sub.theory?.percentage || 0)}" />
          </div>
          <div class="form-group">
            <label>Puntaje Práctica Final (0 a 50%)</label>
            <input type="number" id="gsPracticePct" min="0" max="50" step="0.01" value="${Number(sub.practice?.percentage || 0)}" required />
          </div>
        </div>

        <div class="form-group">
          <label>Observaciones del Docente (se muestran en la constancia PDF)</label>
          <textarea id="gsNotes" rows="3" placeholder="Devolución pedagógica para el estudiante...">${escapeHtml(sub.teacherNotes || '')}</textarea>
        </div>

        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
          <button type="button" class="btn-outline-dark" id="gsDownloadPdf">📄 Descargar PDF</button>
          <button type="submit" class="btn-primary-dark">💾 Guardar Calificación Definitiva</button>
        </div>
      </form>
    `);

    // Live run student's PSeInt code inside admin modal
    document.querySelectorAll('.adm-run-student-code').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.pidx);
        const pd = practiceDetails[idx];
        const rawIn = document.querySelector(`.adm-test-inputs[data-pidx="${idx}"]`)?.value || '';
        const inputs = rawIn.trim() ? rawIn.split(',').map((s) => s.trim()) : [];
        const outEl = document.getElementById(`admCodeOut_${idx}`);
        const res = global.PSeIntEngine.run(pd.code || '', inputs);
        outEl.classList.remove('hidden');
        outEl.className = `console-output-pre ${res.ok ? 'ok' : 'err'}`;
        outEl.textContent = res.ok
          ? (res.outputText || '(Sin salida)')
          : `ERROR: ${res.error}\n${res.outputText || ''}`;
      });
    });

    const originalTheoryPct = Number(sub.theory?.percentage || 0);
    document.getElementById('gsDownloadPdf').addEventListener('click', () => {
      global.PdfGenerator.generateExamPDF(sub, adminState.dashboard.config);
    });

    document.getElementById('gradeSubForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const openUpdates = [...document.querySelectorAll('.open-q-score-inp')].map((inp) => ({
        questionId: inp.dataset.qid,
        earned: Number(inp.value || 0)
      }));
      const typedTheoryPct = Number(document.getElementById('gsTheoryPct').value);
      const payload = {
        student: {
          fullName: document.getElementById('gsName').value.trim(),
          year: document.getElementById('gsYear').value.trim(),
          division: document.getElementById('gsDiv').value.trim()
        },
        theoryBreakdownUpdates: openUpdates,
        practicePercentage: Number(document.getElementById('gsPracticePct').value),
        invalidated: document.getElementById('gsInvalidated').checked,
        teacherNotes: document.getElementById('gsNotes').value.trim()
      };
      // If teacher manually changed theory percentage directly, apply override
      if (Math.abs(typedTheoryPct - originalTheoryPct) > 0.001) {
        payload.theoryPercentage = typedTheoryPct;
      }

      try {
        await global.ApiClient.adminUpdateSubmission(sub.id, payload);
        closeModal();
        toast('Calificación guardada y nota final recalculada.', 'success');
        await loadDashboard();
      } catch (err) {
        toast(err.message, 'danger');
      }
    });
  }

  // ==================== TAB 2: THEORY QUESTION BANK CRUD ====================
  function renderQuestionsTab(container) {
    const d = adminState.dashboard;
    const subjId = adminState.selectedSubjectId;
    const list = d.questions?.theory?.[subjId] || [];

    const subjTabs = d.subjects.map((s) =>
      `<button type="button" class="admin-tab-btn ${s.id === subjId ? 'active' : ''}" data-sub="${escapeHtml(s.id)}">${escapeHtml(s.shortName)} (${(d.questions?.theory?.[s.id] || []).length})</button>`
    ).join('');

    const rowsHtml = list.map((q, idx) => {
      const tLabel = q.type === 'single' ? 'Única' : q.type === 'multiple' ? 'Múltiple' : 'Desarrollo';
      return `
        <tr>
          <td><strong>#${idx + 1}</strong></td>
          <td><small>${escapeHtml(q.topic)}</small></td>
          <td><span class="type-badge ${escapeHtml(q.type)}">${tLabel}</span></td>
          <td>${escapeHtml(q.text)}</td>
          <td><strong>${q.points}</strong></td>
          <td>
            <div class="action-btns">
              <button type="button" class="btn-outline-dark btn-sm adm-edit-q" data-qid="${escapeHtml(q.id)}">✎ Editar</button>
              <button type="button" class="btn-danger btn-sm adm-del-q" data-qid="${escapeHtml(q.id)}">🗑</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div class="admin-card">
        <div class="admin-toolbar">
          <div class="admin-filters">${subjTabs}</div>
          <button type="button" class="btn-primary-dark btn-sm" id="admAddQuestionBtn">+ Agregar Pregunta</button>
        </div>
        <div class="table-scroll">
          <table class="admin-table">
            <thead>
              <tr><th>#</th><th>Tema</th><th>Tipo</th><th>Enunciado</th><th>Pts</th><th>Acciones</th></tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        adminState.selectedSubjectId = btn.dataset.sub;
        renderQuestionsTab(container);
      });
    });

    document.getElementById('admAddQuestionBtn').addEventListener('click', () => openQuestionModal(subjId, null));

    container.querySelectorAll('.adm-edit-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = list.find((item) => item.id === btn.dataset.qid);
        if (q) openQuestionModal(subjId, q);
      });
    });

    container.querySelectorAll('.adm-del-q').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Eliminar esta pregunta del banco?')) return;
        try {
          await global.ApiClient.adminDeleteQuestion(subjId, btn.dataset.qid);
          toast('Pregunta eliminada.', 'success');
          await loadDashboard();
        } catch (err) {
          toast(err.message, 'danger');
        }
      });
    });
  }

  function openQuestionModal(subjectId, existing) {
    const isEdit = Boolean(existing);
    const type = existing?.type || 'single';
    const optsText = (existing?.options || ['', '', '', '']).join('\n');
    const correctStr = (existing?.correctAnswers || [0]).join(',');
    const kwStr = (existing?.keywords || []).join(', ');

    openModal(isEdit ? 'Editar Pregunta Teórica' : 'Agregar Pregunta Teórica', `
      <form id="qForm" class="styled-form">
        <div class="form-row-2">
          <div class="form-group">
            <label>Tema / Unidad</label>
            <input type="text" id="qfTopic" value="${escapeHtml(existing?.topic || 'TEMA GENERAL')}" required />
          </div>
          <div class="form-row-2">
            <div class="form-group">
              <label>Tipo de Pregunta</label>
              <select id="qfType">
                <option value="single" ${type === 'single' ? 'selected' : ''}>Opción Múltiple (1 correcta)</option>
                <option value="multiple" ${type === 'multiple' ? 'selected' : ''}>Opción Múltiple (Varias correctas)</option>
                <option value="open" ${type === 'open' ? 'selected' : ''}>Para Desarrollar</option>
              </select>
            </div>
            <div class="form-group">
              <label>Puntos</label>
              <input type="number" id="qfPoints" min="0.5" max="25" step="0.5" value="${existing?.points || 2.5}" required />
            </div>
          </div>
        </div>

        <div class="form-group">
          <label>Enunciado de la Pregunta</label>
          <textarea id="qfText" rows="3" required>${escapeHtml(existing?.text || '')}</textarea>
        </div>

        <div id="qfMcFields" class="${type === 'open' ? 'hidden' : ''}">
          <div class="form-group" style="margin-bottom:12px">
            <label>Opciones (una por línea — índice 0 es la primera opción)</label>
            <textarea id="qfOptions" rows="5">${escapeHtml(optsText)}</textarea>
          </div>
          <div class="form-group">
            <label>Índices de Respuesta(s) Correcta(s) separados por coma (ej: 0 o 0,1,2)</label>
            <input type="text" id="qfCorrect" value="${escapeHtml(correctStr)}" />
          </div>
        </div>

        <div id="qfOpenFields" class="${type === 'open' ? '' : 'hidden'}">
          <div class="form-group" style="margin-bottom:12px">
            <label>Palabras clave para evaluación preliminar (separadas por coma)</label>
            <input type="text" id="qfKeywords" value="${escapeHtml(kwStr)}" />
          </div>
          <div class="form-group">
            <label>Rúbrica / Criterio de corrección docente</label>
            <textarea id="qfRubric" rows="2">${escapeHtml(existing?.rubric || '')}</textarea>
          </div>
        </div>

        <button type="submit" class="btn-primary-dark btn-block">${isEdit ? 'Guardar Cambios' : 'Agregar al Banco'}</button>
      </form>
    `);

    const typeSel = document.getElementById('qfType');
    typeSel.addEventListener('change', () => {
      const isOpen = typeSel.value === 'open';
      document.getElementById('qfMcFields').classList.toggle('hidden', isOpen);
      document.getElementById('qfOpenFields').classList.toggle('hidden', !isOpen);
    });

    document.getElementById('qForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const qType = typeSel.value;
      const payload = {
        topic: document.getElementById('qfTopic').value.trim(),
        type: qType,
        points: Number(document.getElementById('qfPoints').value),
        text: document.getElementById('qfText').value.trim(),
        options: document.getElementById('qfOptions').value.split('\n').map((s) => s.trim()).filter(Boolean),
        correctAnswers: document.getElementById('qfCorrect').value.split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n)),
        keywords: document.getElementById('qfKeywords').value.split(',').map((s) => s.trim()).filter(Boolean),
        rubric: document.getElementById('qfRubric').value.trim()
      };

      try {
        if (isEdit) {
          await global.ApiClient.adminUpdateQuestion(subjectId, existing.id, payload);
          toast('Pregunta actualizada.', 'success');
        } else {
          await global.ApiClient.adminAddQuestion(subjectId, payload);
          toast('Pregunta agregada al banco.', 'success');
        }
        closeModal();
        await loadDashboard();
      } catch (err) {
        toast(err.message, 'danger');
      }
    });
  }

  // ==================== TAB 3: PRACTICAL EXERCISES CRUD ====================
  function renderPracticeTab(container) {
    const d = adminState.dashboard;
    const subjId = adminState.selectedSubjectId;
    const list = d.questions?.practice?.[subjId] || [];

    const subjTabs = d.subjects.map((s) =>
      `<button type="button" class="admin-tab-btn ${s.id === subjId ? 'active' : ''}" data-psub="${escapeHtml(s.id)}">${escapeHtml(s.shortName)} (${(d.questions?.practice?.[s.id] || []).length})</button>`
    ).join('');

    const cardsHtml = list.map((p) => `
      <div class="der-item-card" style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
          <div>
            <span class="topic-badge">${escapeHtml(p.topic)}</span>
            <h4 style="margin:6px 0 4px">${escapeHtml(p.title)} <span class="pts-chip">${p.weight || 25}%</span></h4>
          </div>
          <div class="action-btns">
            <button type="button" class="btn-outline-dark btn-sm adm-edit-p" data-pid="${escapeHtml(p.id)}">✎ Editar</button>
            <button type="button" class="btn-danger btn-sm adm-del-p" data-pid="${escapeHtml(p.id)}">🗑 Eliminar</button>
          </div>
        </div>
        <p style="font-size:0.88rem;white-space:pre-line">${escapeHtml(p.prompt)}</p>
        ${p.solutionHint ? `<details><summary style="cursor:pointer;font-size:0.82rem;font-weight:700">Ver solución de referencia (solo docente)</summary><pre class="code-preview" style="margin-top:8px">${escapeHtml(p.solutionHint)}</pre></details>` : ''}
      </div>
    `).join('');

    container.innerHTML = `
      <div class="admin-card">
        <div class="admin-toolbar">
          <div class="admin-filters">${subjTabs}</div>
          <button type="button" class="btn-primary-dark btn-sm" id="admAddPracticeBtn">+ Agregar Consigna PSeInt</button>
        </div>
        ${cardsHtml || '<p>No hay consignas prácticas registradas para esta asignatura.</p>'}
      </div>
    `;

    container.querySelectorAll('[data-psub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        adminState.selectedSubjectId = btn.dataset.psub;
        renderPracticeTab(container);
      });
    });

    document.getElementById('admAddPracticeBtn').addEventListener('click', () => openPracticeModal(subjId, null));
    container.querySelectorAll('.adm-edit-p').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = list.find((x) => x.id === btn.dataset.pid);
        if (p) openPracticeModal(subjId, p);
      });
    });
    container.querySelectorAll('.adm-del-p').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Eliminar esta consigna práctica?')) return;
        try {
          await global.ApiClient.adminDeletePractice(subjId, btn.dataset.pid);
          toast('Consigna práctica eliminada.', 'success');
          await loadDashboard();
        } catch (err) {
          toast(err.message, 'danger');
        }
      });
    });
  }

  function openPracticeModal(subjectId, existing) {
    const isEdit = Boolean(existing);
    openModal(isEdit ? 'Editar Consigna Práctica' : 'Agregar Consigna Práctica PSeInt', `
      <form id="pForm" class="styled-form">
        <div class="form-row-2">
          <div class="form-group">
            <label>Título</label>
            <input type="text" id="pfTitle" value="${escapeHtml(existing?.title || '')}" required />
          </div>
          <div class="form-group">
            <label>Peso en la Nota Final (%)</label>
            <input type="number" id="pfWeight" min="5" max="50" value="${existing?.weight || 50}" required />
          </div>
        </div>
        <div class="form-group">
          <label>Tema</label>
          <input type="text" id="pfTopic" value="${escapeHtml(existing?.topic || 'PSEUDOCÓDIGO')}" required />
        </div>
        <div class="form-group">
          <label>Consigna detallada</label>
          <textarea id="pfPrompt" rows="4" required>${escapeHtml(existing?.prompt || '')}</textarea>
        </div>
        <div class="form-group">
          <label>Plantilla inicial PSeInt</label>
          <textarea id="pfStarter" rows="5" style="font-family:var(--font-mono)">${escapeHtml(existing?.starterCode || 'Algoritmo Solucion\n    \nFinAlgoritmo')}</textarea>
        </div>
        <div class="form-group">
          <label>Estructuras requeridas (separadas por coma: definir, leer, escribir, si, sino, loop, dimension, funcion)</label>
          <input type="text" id="pfConstructs" value="${escapeHtml((existing?.requiredConstructs || ['definir', 'leer', 'escribir']).join(', '))}" />
        </div>
        <div class="form-group">
          <label>Casos de prueba (JSON)</label>
          <textarea id="pfTests" rows="5" style="font-family:var(--font-mono)">${escapeHtml(JSON.stringify(existing?.testCases || [{ description: 'Caso 1', inputs: ['5'], expectedContains: ['5'] }], null, 2))}</textarea>
        </div>
        <div class="form-group">
          <label>Solución de referencia (solo visible al docente)</label>
          <textarea id="pfSolution" rows="5" style="font-family:var(--font-mono)">${escapeHtml(existing?.solutionHint || '')}</textarea>
        </div>
        <button type="submit" class="btn-primary-dark btn-block">${isEdit ? 'Guardar Cambios' : 'Crear Consigna'}</button>
      </form>
    `);

    document.getElementById('pForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      let testCases = [];
      try {
        testCases = JSON.parse(document.getElementById('pfTests').value);
      } catch {
        toast('El JSON de casos de prueba tiene un error de sintaxis.', 'danger');
        return;
      }
      const payload = {
        title: document.getElementById('pfTitle').value.trim(),
        topic: document.getElementById('pfTopic').value.trim(),
        weight: Number(document.getElementById('pfWeight').value),
        prompt: document.getElementById('pfPrompt').value.trim(),
        starterCode: document.getElementById('pfStarter').value,
        requiredConstructs: document.getElementById('pfConstructs').value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
        testCases,
        solutionHint: document.getElementById('pfSolution').value
      };

      try {
        if (isEdit) {
          await global.ApiClient.adminUpdatePractice(subjectId, existing.id, payload);
          toast('Consigna práctica actualizada.', 'success');
        } else {
          await global.ApiClient.adminAddPractice(subjectId, payload);
          toast('Consigna práctica creada.', 'success');
        }
        closeModal();
        await loadDashboard();
      } catch (err) {
        toast(err.message, 'danger');
      }
    });
  }

  // ==================== TAB 4: SUBJECTS & SECURITY CONFIG ====================
  function renderConfigTab(container) {
    const d = adminState.dashboard;
    const subjectsHtml = d.subjects.map((sub) => `
      <div class="der-item-card" style="margin-bottom:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px">
          <div>
            <strong>${escapeHtml(sub.name)}</strong> <span class="topic-badge">${escapeHtml(sub.code)}</span>
          </div>
          <label class="accept-check">
            <input type="checkbox" class="cfg-sub-enabled" data-sid="${escapeHtml(sub.id)}" ${sub.enabled !== false ? 'checked' : ''} />
            <span>Habilitada para rendir</span>
          </label>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label>Duración (minutos)</label>
            <input type="number" class="cfg-sub-dur" data-sid="${escapeHtml(sub.id)}" min="10" max="180" value="${sub.durationMinutes || 70}" />
          </div>
          <div class="form-group">
            <label>Código de acceso opcional (dejar vacío para ingreso libre)</label>
            <input type="text" class="cfg-sub-code" data-sid="${escapeHtml(sub.id)}" value="${escapeHtml(sub.accessCode || '')}" placeholder="Sin código" />
          </div>
        </div>
        <div style="margin-top:10px;text-align:right">
          <button type="button" class="btn-primary-dark btn-sm cfg-save-sub" data-sid="${escapeHtml(sub.id)}">Guardar Asignatura</button>
        </div>
      </div>
    `).join('');

    container.innerHTML = `
      <div class="admin-card">
        <h3 style="margin-top:0">Parámetros Globales de Evaluación y Ciberseguridad</h3>
        <form id="globalCfgForm" class="styled-form">
          <div class="form-row-2">
            <div class="form-group">
              <label>Tiempo límite predeterminado (minutos)</label>
              <input type="number" id="cfgDur" min="10" max="180" value="${d.config?.exam?.durationMinutes || 70}" required />
            </div>
            <div class="form-group">
              <label>Tolerancia anti-copia fuera de pestaña (segundos)</label>
              <input type="number" id="cfgAway" min="15" max="180" value="${d.config?.security?.strictAwayTimeoutSeconds || 60}" required />
            </div>
          </div>
          <div class="form-row-2">
            <div class="form-group">
              <label>Porcentaje mínimo de aprobación (% — ej. 60 = nota 6)</label>
              <input type="number" id="cfgPass" min="30" max="90" value="${d.config?.exam?.passingPercentage || 60}" required />
            </div>
            <div class="form-group">
              <label>Cambiar contraseña de Administrador (opcional, mín. 6 caracteres)</label>
              <input type="password" id="cfgNewPass" placeholder="Dejar vacío para mantener la actual" />
            </div>
          </div>
          <button type="submit" class="btn-primary-dark">💾 Guardar Configuración Global</button>
        </form>
      </div>

      <div class="admin-card">
        <h3 style="margin-top:0">Control de Acceso por Asignatura</h3>
        ${subjectsHtml}
      </div>
    `;

    document.getElementById('globalCfgForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await global.ApiClient.adminUpdateConfig({
          exam: {
            durationMinutes: Number(document.getElementById('cfgDur').value),
            awayTimeoutSeconds: Number(document.getElementById('cfgAway').value),
            passingPercentage: Number(document.getElementById('cfgPass').value)
          },
          newPassword: document.getElementById('cfgNewPass').value.trim() || undefined
        });
        toast('Configuración global guardada.', 'success');
        await loadDashboard();
      } catch (err) {
        toast(err.message, 'danger');
      }
    });

    container.querySelectorAll('.cfg-save-sub').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sid = btn.dataset.sid;
        const enabled = container.querySelector(`.cfg-sub-enabled[data-sid="${sid}"]`).checked;
        const durationMinutes = Number(container.querySelector(`.cfg-sub-dur[data-sid="${sid}"]`).value);
        const accessCode = container.querySelector(`.cfg-sub-code[data-sid="${sid}"]`).value.trim();
        try {
          await global.ApiClient.adminUpdateSubject(sid, { enabled, durationMinutes, accessCode });
          toast('Configuración de asignatura actualizada.', 'success');
          await loadDashboard();
        } catch (err) {
          toast(err.message, 'danger');
        }
      });
    });
  }

  // ==================== EXPORTS & MODALS ====================
  function exportCsv() {
    const subs = adminState.dashboard?.submissions || [];
    const header = ['Codigo', 'Fecha', 'Apellido y Nombre', 'Anio', 'Division', 'Asignatura', 'Teoria %', 'Practica %', 'Total %', 'Nota Final', 'Estado', 'Salidas', 'Max Seg Fuera'];
    const rows = subs.map((s) => [
      s.verificationCode,
      s.submittedAt,
      `"${String(s.student?.fullName || '').replace(/"/g, '""')}"`,
      s.student?.year,
      s.student?.division,
      `"${String(s.subjectName || '').replace(/"/g, '""')}"`,
      s.theory?.percentage || 0,
      s.practice?.percentage || 0,
      s.totalPercentage || 0,
      s.finalGrade || 0,
      s.status,
      s.security?.awayCount || 0,
      s.security?.maxAwaySeconds || 0
    ].join(','));
    const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
    downloadBlob(csv, 'Planilla_Notas_CEN406_Integradores.csv', 'text/csv;charset=utf-8');
  }

  function exportJson() {
    const d = adminState.dashboard;
    const backup = {
      exportedAt: new Date().toISOString(),
      config: d.config,
      subjects: d.subjects,
      questions: d.questions,
      submissions: d.submissions
    };
    downloadBlob(JSON.stringify(backup, null, 2), 'Respaldo_BD_CEN406_Integradores.json', 'application/json');
  }

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function openModal(title, bodyHtml) {
    const slot = document.getElementById('adminModalSlot');
    if (!slot) return;
    slot.innerHTML = `
      <div class="modal-backdrop" id="admModalBackdrop">
        <div class="modal-panel">
          <div class="modal-header">
            <h3>${escapeHtml(title)}</h3>
            <button type="button" class="modal-close" id="admModalClose">✕</button>
          </div>
          <div class="modal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
    document.getElementById('admModalClose').addEventListener('click', closeModal);
    document.getElementById('admModalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'admModalBackdrop') closeModal();
    });
  }

  function closeModal() {
    const slot = document.getElementById('adminModalSlot');
    if (slot) slot.innerHTML = '';
  }

  global.AdminPanel = {
    mount
  };
})(window);
