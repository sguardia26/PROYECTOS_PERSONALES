(function (global) {
  'use strict';

  const PSEINT_SNIPPETS = [
    { label: 'Definir', title: 'Definir variable', code: '    Definir variable Como Entero;\n' },
    { label: 'Escribir', title: 'Mostrar salida por pantalla', code: '    Escribir "Mensaje: ", variable;\n' },
    { label: 'Leer', title: 'Leer entrada por teclado', code: '    Leer variable;\n' },
    { label: 'Asignar (←)', title: 'Asignar expresión', code: '    variable <- 0;\n' },
    { label: 'Si-Entonces', title: 'Estructura condicional', code: '    Si condicion Entonces\n        \n    SiNo\n        \n    FinSi\n' },
    { label: 'Según', title: 'Selección múltiple', code: '    Segun opcion Hacer\n        1:\n            \n        De Otro Modo:\n            \n    FinSegun\n' },
    { label: 'Mientras', title: 'Bucle Mientras', code: '    Mientras condicion Hacer\n        \n    FinMientras\n' },
    { label: 'Repetir', title: 'Bucle Repetir-Hasta Que', code: '    Repetir\n        \n    Hasta Que condicion\n' },
    { label: 'Para', title: 'Bucle Para', code: '    Para i <- 1 Hasta 5 Con Paso 1 Hacer\n        \n    FinPara\n' },
    { label: 'Dimension', title: 'Declarar arreglo/vector', code: '    Dimension vector[5];\n' },
    { label: 'Funcion', title: 'Declarar función con retorno', code: 'Funcion res <- NombreFuncion(param1)\n    res <- param1;\nFinFuncion\n' }
  ];

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function updateLineNumbers(textarea, gutterEl) {
    const lines = (textarea.value || '').split('\n').length;
    let html = '';
    for (let i = 1; i <= Math.max(lines, 14); i++) {
      html += `<span>${i}</span>`;
    }
    gutterEl.innerHTML = html;
  }

  function insertAtCursor(textarea, text) {
    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const val = textarea.value;
    textarea.value = val.slice(0, start) + text + val.slice(end);
    textarea.selectionStart = textarea.selectionEnd = start + text.length;
    textarea.focus();
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function parseConsoleInputs(raw) {
    const text = String(raw || '').trim();
    if (!text) return [];
    // Split by newline; if single line with commas or spaces, handle cleanly
    if (text.includes('\n')) {
      return text.split('\n').map((l) => l.trim()).filter((l) => l !== '');
    }
    if (text.includes(',')) {
      return text.split(',').map((l) => l.trim()).filter((l) => l !== '');
    }
    return text.split(/\s+/).filter(Boolean);
  }

  function renderPSeIntIDE(container, exercises, stateAnswers, onChange) {
    if (!container) return;
    let activeIdx = 0;

    // Initialize starter code if empty
    exercises.forEach((ex) => {
      if (stateAnswers[ex.id] === undefined) {
        stateAnswers[ex.id] = ex.starterCode || 'Algoritmo Solucion\n    \nFinAlgoritmo';
      }
    });

    const evalCache = {};

    function render() {
      const ex = exercises[activeIdx];
      if (!ex) {
        container.innerHTML = '<div class="empty-state">No hay ejercicios prácticos configurados para esta asignatura.</div>';
        return;
      }
      const code = stateAnswers[ex.id] || '';
      const cached = evalCache[ex.id] || null;
      const firstInputs = (ex.testCases && ex.testCases[0] && ex.testCases[0].inputs)
        ? ex.testCases[0].inputs.join('\n')
        : '';

      const tabsHtml = exercises.map((item, idx) => {
        const res = evalCache[item.id];
        const label = exercises.length === 1 ? 'Consigna Práctica Aleatoria' : `Práctica ${idx + 1}`;
        const pill = res ? `<span class="mini-score">${res.score}/${item.weight}%</span>` : `<span class="mini-score muted">${item.weight}%</span>`;
        return `<button type="button" class="ide-tab ${idx === activeIdx ? 'active' : ''}" data-idx="${idx}">
          <span>${label}</span>
          ${pill}
        </button>`;
      }).join('');

      const familyLabel = ex.requiredFamily === 'secuencial'
        ? 'ESTRUCTURA SECUENCIAL'
        : ex.requiredFamily === 'selectiva'
          ? 'ESTRUCTURAS SELECTIVAS (SIMPLE / DOBLE / MÚLTIPLE)'
          : ex.requiredFamily === 'repetitiva'
            ? 'ESTRUCTURAS REPETITIVAS (PARA / MIENTRAS / REPETIR)'
            : '';
      const constructsBadges = familyLabel
        ? `<span class="construct-pill">${escapeHtml(familyLabel)}</span><span class="construct-pill">LÓGICA LIBRE → RESULTADO VERIFICADO</span>`
        : (ex.requiredConstructs || []).map((c) => `<span class="construct-pill">${escapeHtml(c.toUpperCase())}</span>`).join('');

      const commandsHtml = PSEINT_SNIPPETS.map(
        (s, idx) => `<button type="button" class="cmd-btn" data-snippet="${idx}" title="${escapeHtml(s.title)}">${escapeHtml(s.label)}</button>`
      ).join('');

      container.innerHTML = `
        <div class="pseint-shell">
          <div class="pseint-top-tabs">
            <div class="ide-tabs-list">${tabsHtml}</div>
            <div class="pseint-brand-tag">
              <span class="dot-live"></span>
              <span>C.E.N. PSeInt Studio v1.0</span>
            </div>
          </div>

          <div class="pseint-prompt-box">
            <div class="pseint-prompt-header">
              <div>
                <span class="topic-badge">${escapeHtml(ex.topic || 'PRÁCTICA PSEINT')}</span>
                <h3>${escapeHtml(ex.title)}</h3>
              </div>
              <span class="weight-pill">Valor: ${Number(ex.weight || 50)}% de la nota final</span>
            </div>
            <p class="prompt-text">${escapeHtml(ex.prompt).replace(/\n/g, '<br>')}</p>
            ${constructsBadges ? `<div class="constructs-row"><span class="constructs-label">Estructuras evaluadas:</span> ${constructsBadges}</div>` : ''}
          </div>

          <div class="pseint-toolbar">
            <div class="toolbar-left">
              <button type="button" class="btn-ide btn-run" id="pseintRunBtn">▶ Ejecutar</button>
              <button type="button" class="btn-ide btn-eval" id="pseintEvalBtn">✓ Evaluar Práctica (${Number(ex.weight || 50)}%)</button>
              <button type="button" class="btn-ide btn-ghost" id="pseintLoadSampleBtn">⇣ Cargar datos de prueba</button>
              <button type="button" class="btn-ide btn-ghost" id="pseintResetBtn">↺ Plantilla</button>
            </div>
            <div class="toolbar-status" id="pseintSyntaxStatus">Listo para programar</div>
          </div>

          <div class="pseint-workspace">
            <div class="pseint-editor-wrap">
              <div class="pseint-gutter" id="pseintGutter"></div>
              <textarea
                id="pseintCodeArea"
                class="pseint-textarea"
                spellcheck="false"
                autocapitalize="off"
                autocomplete="off"
                autocorrect="off"
                placeholder="Escribe tu algoritmo PSeInt aquí..."
              >${escapeHtml(code)}</textarea>
            </div>

            <aside class="pseint-commands">
              <div class="commands-title">Comandos PSeInt</div>
              <div class="commands-grid">${commandsHtml}</div>
            </aside>
          </div>

          <div class="pseint-bottom-grid">
            <div class="console-input-panel">
              <label for="pseintInputBox"><strong>Entradas para <code>Leer</code></strong> (un dato por línea)</label>
              <textarea id="pseintInputBox" class="console-input-area" rows="4" placeholder="Ejemplo:\n8\n6">${escapeHtml(firstInputs)}</textarea>
            </div>
            <div class="console-output-panel">
              <div class="console-output-header">
                <strong>Consola de Ejecución PSeInt</strong>
                <button type="button" class="btn-mini-clear" id="pseintClearOut">Limpiar</button>
              </div>
              <pre id="pseintConsoleOut" class="console-output-pre">*** Presiona "▶ Ejecutar" para probar tu algoritmo o "✓ Evaluar Práctica" para comprobar tu puntaje. ***</pre>
            </div>
          </div>

          <div id="pseintEvalResults" class="eval-results-box ${cached ? '' : 'hidden'}">
            ${cached ? renderEvalSummaryHtml(cached) : ''}
          </div>
        </div>
      `;

      // Wire events
      container.querySelectorAll('.ide-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeIdx = Number(btn.dataset.idx);
          render();
        });
      });

      const codeArea = container.querySelector('#pseintCodeArea');
      const gutter = container.querySelector('#pseintGutter');
      const syntaxStatus = container.querySelector('#pseintSyntaxStatus');
      const inputBox = container.querySelector('#pseintInputBox');
      const consoleOut = container.querySelector('#pseintConsoleOut');
      const evalBox = container.querySelector('#pseintEvalResults');

      updateLineNumbers(codeArea, gutter);

      codeArea.addEventListener('scroll', () => {
        gutter.scrollTop = codeArea.scrollTop;
      });

      codeArea.addEventListener('input', () => {
        stateAnswers[ex.id] = codeArea.value;
        updateLineNumbers(codeArea, gutter);
        onChange(ex.id, codeArea.value);
        // Live syntax check
        try {
          global.PSeIntEngine.parseProgram(codeArea.value);
          syntaxStatus.textContent = '✓ Sintaxis PSeInt válida';
          syntaxStatus.className = 'toolbar-status ok';
        } catch (err) {
          syntaxStatus.textContent = `⚠ ${err.message}`;
          syntaxStatus.className = 'toolbar-status warn';
        }
      });

      codeArea.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
          e.preventDefault();
          insertAtCursor(codeArea, '    ');
        }
      });

      container.querySelectorAll('.cmd-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const snip = PSEINT_SNIPPETS[Number(btn.dataset.snippet)];
          if (snip) insertAtCursor(codeArea, snip.code);
        });
      });

      container.querySelector('#pseintLoadSampleBtn').addEventListener('click', () => {
        if (ex.testCases && ex.testCases[0]) {
          inputBox.value = (ex.testCases[0].inputs || []).join('\n');
        }
      });

      container.querySelector('#pseintResetBtn').addEventListener('click', () => {
        if (confirm('¿Restablecer el código de esta práctica a la plantilla inicial?')) {
          codeArea.value = ex.starterCode || '';
          codeArea.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });

      container.querySelector('#pseintClearOut').addEventListener('click', () => {
        consoleOut.textContent = '';
      });

      container.querySelector('#pseintRunBtn').addEventListener('click', () => {
        const inputs = parseConsoleInputs(inputBox.value);
        const res = global.PSeIntEngine.run(codeArea.value, inputs);
        const lines = ['*** Ejecución Iniciada ***'];
        if (res.output && res.output.length) {
          lines.push(...res.output);
        }
        if (res.ok) {
          lines.push('*** Ejecución Finalizada con Éxito ***');
          consoleOut.className = 'console-output-pre ok';
        } else {
          lines.push(`*** ERROR: ${res.error} ***`);
          consoleOut.className = 'console-output-pre err';
        }
        consoleOut.textContent = lines.join('\n');
      });

      container.querySelector('#pseintEvalBtn').addEventListener('click', () => {
        const graded = global.PSeIntEngine.gradeExercise(codeArea.value, ex);
        evalCache[ex.id] = graded;
        evalBox.classList.remove('hidden');
        evalBox.innerHTML = renderEvalSummaryHtml(graded);
        // Update tab pill score
        const activeTab = container.querySelector(`.ide-tab[data-idx="${activeIdx}"] .mini-score`);
        if (activeTab) {
          activeTab.textContent = `${graded.score}/${ex.weight}%`;
          activeTab.classList.remove('muted');
        }
      });
    }

    render();
  }

  function renderEvalSummaryHtml(graded) {
    const testsHtml = (graded.testResults || []).map((t) => `
      <div class="test-case-row ${t.passed ? 'pass' : 'fail'}">
        <span class="tc-icon">${t.passed ? '✔' : '✖'}</span>
        <div>
          <strong>${escapeHtml(t.description)}</strong>
          <div class="tc-meta">
            ${t.error ? `Error: ${escapeHtml(t.error)}` : `Salida obtenida: ${escapeHtml(t.output || '(vacía)')}`}
          </div>
        </div>
      </div>
    `).join('');

    return `
      <div class="eval-header">
        <div>
          <strong>Resultado de Evaluación Automática PSeInt</strong>
          <p class="eval-feedback">${escapeHtml(graded.feedback)}</p>
        </div>
        <div class="eval-score-badge">
          <span>${Number(graded.score || 0).toFixed(2)}%</span>
          <small>de ${Number(graded.weight || 25)}%</small>
        </div>
      </div>
      <div class="test-cases-list">${testsHtml}</div>
    `;
  }

  global.PSeIntUI = {
    renderPSeIntIDE,
    renderEvalSummaryHtml
  };
})(window);
