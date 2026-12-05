(function (global) {
  'use strict';

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderTableHtml(columns, rows) {
    if (!rows || rows.length === 0) {
      return '<div class="sql-empty">Consulta ejecutada correctamente: 0 filas devueltas.</div>';
    }
    const thead = columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
    const tbody = rows.map((r) => `<tr>${columns.map((c) => `<td>${escapeHtml(r[c])}</td>`).join('')}</tr>`).join('');
    return `<div class="table-scroll"><table class="sql-table"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`;
  }

  function renderGestionLab(container, exercises, stateAnswers, sampleDb, onChange) {
    if (!container) return;
    const db = sampleDb || global.GestionLabEngine.SAMPLE_DB;

    const sqlEx = exercises.find((e) => e.type === 'sql');
    const derEx = exercises.find((e) => e.type === 'der');

    if (sqlEx && !stateAnswers[sqlEx.id]) {
      stateAnswers[sqlEx.id] = {};
      (sqlEx.tasks || []).forEach((t) => {
        stateAnswers[sqlEx.id][t.id] = t.starter || '';
      });
    }
    if (derEx && !stateAnswers[derEx.id]) {
      stateAnswers[derEx.id] = {};
    }

    const schemaHtml = Object.entries(db).map(([tableName, rows]) => {
      const cols = rows.length ? Object.keys(rows[0]) : [];
      return `
        <div class="schema-card">
          <div class="schema-title">Tabla: <code>${escapeHtml(tableName)}</code> (${rows.length} registros)</div>
          ${renderTableHtml(cols, rows)}
        </div>
      `;
    }).join('');

    const sqlTasksHtml = sqlEx ? (sqlEx.tasks || []).map((t) => `
      <div class="sql-task-card">
        <label class="sql-task-label" for="sql_${escapeHtml(t.id)}">${escapeHtml(t.label)}</label>
        <div class="sql-input-row">
          <textarea id="sql_${escapeHtml(t.id)}" class="sql-textarea" rows="2" spellcheck="false" data-ex="${escapeHtml(sqlEx.id)}" data-task="${escapeHtml(t.id)}">${escapeHtml(stateAnswers[sqlEx.id][t.id] || '')}</textarea>
          <button type="button" class="btn-ide btn-run sql-run-btn" data-task="${escapeHtml(t.id)}" data-ex="${escapeHtml(sqlEx.id)}">▶ Ejecutar SQL</button>
        </div>
        <div id="sql_out_${escapeHtml(t.id)}" class="sql-output-box"></div>
      </div>
    `).join('') : '';

    const derItemsHtml = derEx ? (derEx.items || []).map((item, idx) => {
      const selected = stateAnswers[derEx.id][item.id];
      const opts = (item.options || []).map((opt, oIdx) => `
        <label class="option-row">
          <input type="radio" name="der_${escapeHtml(item.id)}" value="${oIdx}" ${selected !== undefined && Number(selected) === oIdx ? 'checked' : ''} data-ex="${escapeHtml(derEx.id)}" data-item="${escapeHtml(item.id)}">
          <span>${escapeHtml(opt)}</span>
        </label>
      `).join('');
      return `
        <div class="der-item-card">
          <div class="der-item-q"><strong>${idx + 1}.</strong> ${escapeHtml(item.label)} <span class="pts-chip">${item.points} pts</span></div>
          <div class="options-stack">${opts}</div>
        </div>
      `;
    }).join('') : '';

    container.innerHTML = `
      <div class="gestion-lab-shell">
        ${sqlEx ? `
          <section class="lab-section-card">
            <div class="pseint-prompt-header">
              <div>
                <span class="topic-badge">${escapeHtml(sqlEx.topic)}</span>
                <h3>${escapeHtml(sqlEx.title)}</h3>
              </div>
              <span class="weight-pill">Valor: ${sqlEx.weight || 25}%</span>
            </div>
            <p class="prompt-text">${escapeHtml(sqlEx.prompt)}</p>
            <details class="schema-details" open>
              <summary>Ver tablas y registros de la Base de Datos de práctica (<code>alumnos</code> y <code>proyectos</code>)</summary>
              <div class="schema-grid">${schemaHtml}</div>
            </details>
            <div class="sql-tasks-list">${sqlTasksHtml}</div>
          </section>
        ` : ''}

        ${derEx ? `
          <section class="lab-section-card">
            <div class="pseint-prompt-header">
              <div>
                <span class="topic-badge">${escapeHtml(derEx.topic)}</span>
                <h3>${escapeHtml(derEx.title)}</h3>
              </div>
              <span class="weight-pill">Valor: ${derEx.weight || 25}%</span>
            </div>
            <p class="prompt-text">${escapeHtml(derEx.prompt)}</p>
            <div class="der-items-grid">${derItemsHtml}</div>
            <div class="der-case-box">
              <label for="derCaseTextarea"><strong>${escapeHtml(derEx.casePrompt)}</strong></label>
              <textarea id="derCaseTextarea" class="open-textarea" rows="4" placeholder="Desarrolla tu propuesta técnica de atributos y etapa de validación...">${escapeHtml(stateAnswers[derEx.id].caseAnswer || '')}</textarea>
            </div>
          </section>
        ` : ''}

        <div class="lab-eval-bar">
          <button type="button" class="btn-ide btn-eval" id="gestionEvalBtn">✓ Verificar Laboratorio Práctico (50%)</button>
          <div id="gestionEvalOutput" class="gestion-eval-summary"></div>
        </div>
      </div>
    `;

    // Wire SQL inputs & run buttons
    container.querySelectorAll('.sql-textarea').forEach((ta) => {
      ta.addEventListener('input', () => {
        const exId = ta.dataset.ex;
        const tId = ta.dataset.task;
        stateAnswers[exId][tId] = ta.value;
        onChange(exId, stateAnswers[exId]);
      });
    });

    container.querySelectorAll('.sql-run-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exId = btn.dataset.ex;
        const tId = btn.dataset.task;
        const sql = stateAnswers[exId][tId] || '';
        const outEl = container.querySelector(`#sql_out_${tId}`);
        const res = global.GestionLabEngine.runSQL(sql);
        if (!res.ok) {
          outEl.innerHTML = `<div class="sql-error">⚠ ${escapeHtml(res.error)}</div>`;
        } else {
          outEl.innerHTML = `<div class="sql-ok-bar">✔ ${res.rows.length} fila(s) encontradas</div>${renderTableHtml(res.columns, res.rows)}`;
        }
      });
    });

    // Wire DER radio inputs
    container.querySelectorAll('input[type="radio"][data-item]').forEach((radio) => {
      radio.addEventListener('change', () => {
        const exId = radio.dataset.ex;
        const itemId = radio.dataset.item;
        stateAnswers[exId][itemId] = Number(radio.value);
        onChange(exId, stateAnswers[exId]);
      });
    });

    const caseTa = container.querySelector('#derCaseTextarea');
    if (caseTa && derEx) {
      caseTa.addEventListener('input', () => {
        stateAnswers[derEx.id].caseAnswer = caseTa.value;
        onChange(derEx.id, stateAnswers[derEx.id]);
      });
    }

    container.querySelector('#gestionEvalBtn').addEventListener('click', () => {
      const outEl = container.querySelector('#gestionEvalOutput');
      const res = global.GestionLabEngine.gradeGestionPractice(stateAnswers, exercises);
      outEl.innerHTML = `
        <div class="eval-header">
          <div>
            <strong>Puntaje Parcial Laboratorio Gestión &amp; SQL</strong>
            <p class="eval-feedback">${res.details.map((d) => escapeHtml(d.feedback)).join(' | ')}</p>
          </div>
          <div class="eval-score-badge">
            <span>${res.totalScore.toFixed(2)}%</span>
            <small>de 50%</small>
          </div>
        </div>
      `;
    });
  }

  global.GestionLabUI = {
    renderGestionLab
  };
})(window);
