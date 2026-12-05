(function (global) {
  'use strict';

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderUseCaseSvg(ucData, systemName) {
    const actors = ucData?.actors || [];
    const useCases = ucData?.useCases || [];
    const links = ucData?.links || [];

    const rowCount = Math.max(actors.length, useCases.length, 3);
    const width = 760;
    const height = Math.max(300, rowCount * 74 + 80);

    // Split actors left/right if more than 2
    const actorCoords = {};
    actors.forEach((a, idx) => {
      const onRight = idx >= 2 && idx % 2 === 1;
      const sideIdx = onRight ? Math.floor((idx - 1) / 2) : (idx < 2 ? idx : Math.floor(idx / 2));
      const x = onRight ? width - 72 : 72;
      const y = 90 + sideIdx * 105;
      actorCoords[a.id] = { x, y, name: a.name, onRight };
    });

    const ucCoords = {};
    const sysX = 185;
    const sysW = width - 370;
    const sysY = 26;
    const sysH = height - 46;

    useCases.forEach((u, idx) => {
      const x = sysX + sysW / 2;
      const step = (sysH - 70) / Math.max(1, useCases.length);
      const y = sysY + 62 + idx * step;
      ucCoords[u.id] = { x, y, name: u.name };
    });

    let svg = `<svg viewBox="0 0 ${width} ${height}" class="diagram-svg" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="ucArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#4f120d" />
        </marker>
      </defs>
      <rect x="0" y="0" width="${width}" height="${height}" rx="12" fill="#fffdf6" />
      <rect x="${sysX}" y="${sysY}" width="${sysW}" height="${sysH}" rx="10" fill="#ffffff" stroke="#240402" stroke-width="2.2" />
      <rect x="${sysX}" y="${sysY}" width="${sysW}" height="32" rx="8" fill="#240402" />
      <text x="${sysX + sysW / 2}" y="${sysY + 21}" text-anchor="middle" fill="#fbf69c" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="700">${escapeHtml(systemName || 'Límite del Sistema')}</text>
    `;

    // Draw Links first so ovals stay crisp on top
    links.forEach((lk) => {
      const fromActor = actorCoords[lk.from];
      const fromUc = ucCoords[lk.from];
      const toUc = ucCoords[lk.to];
      if (!toUc) return;
      if (fromActor) {
        const x1 = fromActor.onRight ? fromActor.x - 22 : fromActor.x + 22;
        const y1 = fromActor.y + 8;
        const x2 = fromActor.onRight ? toUc.x + 112 : toUc.x - 112;
        const y2 = toUc.y;
        svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#380906" stroke-width="1.8" />`;
      } else if (fromUc && lk.from !== lk.to) {
        const x1 = fromUc.x + 95;
        const y1 = fromUc.y;
        const x2 = toUc.x + 95;
        const y2 = toUc.y;
        const midX = Math.min(sysX + sysW - 18, x1 + 48);
        const midY = (y1 + y2) / 2;
        const label = lk.type === 'extend' ? '«extend»' : '«include»';
        svg += `<path d="M ${x1} ${y1} Q ${midX} ${midY} ${x2} ${y2}" fill="none" stroke="#4f120d" stroke-width="1.5" stroke-dasharray="5,4" marker-end="url(#ucArrow)" />`;
        svg += `<text x="${midX - 6}" y="${midY}" text-anchor="middle" fill="#4f120d" font-size="10.5" font-weight="700">${label}</text>`;
      }
    });

    // Draw Actors (UML stick figures)
    Object.values(actorCoords).forEach((a) => {
      svg += `
        <g transform="translate(${a.x}, ${a.y})">
          <circle cx="0" cy="-16" r="11" fill="#fbf69c" stroke="#240402" stroke-width="2.2" />
          <line x1="0" y1="-5" x2="0" y2="20" stroke="#240402" stroke-width="2.2" />
          <line x1="-16" y1="4" x2="16" y2="4" stroke="#240402" stroke-width="2.2" />
          <line x1="0" y1="20" x2="-13" y2="38" stroke="#240402" stroke-width="2.2" />
          <line x1="0" y1="20" x2="13" y2="38" stroke="#240402" stroke-width="2.2" />
          <text x="0" y="54" text-anchor="middle" fill="#240402" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="700">${escapeHtml(a.name)}</text>
        </g>
      `;
    });

    // Draw Use Cases (UML Ovals)
    Object.values(ucCoords).forEach((u) => {
      svg += `
        <g transform="translate(${u.x}, ${u.y})">
          <ellipse cx="0" cy="0" rx="112" ry="23" fill="#fffbe6" stroke="#240402" stroke-width="2" />
          <text x="0" y="4" text-anchor="middle" fill="#240402" font-family="Inter, Arial, sans-serif" font-size="11.5" font-weight="600">${escapeHtml(u.name.slice(0, 34))}</text>
        </g>
      `;
    });

    if (actors.length === 0 && useCases.length === 0) {
      svg += `<text x="${sysX + sysW / 2}" y="${height / 2}" text-anchor="middle" fill="#8b7765" font-size="13">Agrega Actores y Casos de Uso arriba para ver tu Diagrama UML aquí</text>`;
    }

    svg += '</svg>';
    return svg;
  }

  function renderDerSvg(derData) {
    const entities = derData?.entities || [];
    const relations = derData?.relations || [];

    const cols = Math.min(3, Math.max(1, entities.length));
    const cardW = 210;
    const gapX = 58;
    const width = Math.max(760, cols * (cardW + gapX) + 50);

    const entPos = {};
    let maxRowBottom = 220;

    entities.forEach((ent, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const attrs = ent.attributes || [];
      const cardH = Math.max(78, 42 + attrs.length * 20 + 10);
      const x = 35 + col * (cardW + gapX);
      const y = 30 + row * 210;
      entPos[ent.id] = { x, y, w: cardW, h: cardH, cx: x + cardW / 2, cy: y + cardH / 2, ent };
      if (y + cardH + 60 > maxRowBottom) maxRowBottom = y + cardH + 60;
    });

    const height = Math.max(290, maxRowBottom + (relations.length > 0 ? 40 : 0));

    let svg = `<svg viewBox="0 0 ${width} ${height}" class="diagram-svg" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${width}" height="${height}" rx="12" fill="#fffdf6" />
    `;

    // Draw Relations
    relations.forEach((rel, idx) => {
      const a = entPos[rel.from];
      const b = entPos[rel.to];
      if (!a || !b) return;
      const midX = (a.cx + b.cx) / 2;
      const midY = (a.cy + b.cy) / 2 + (idx % 2 === 0 ? -12 : 12);
      svg += `<line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="#380906" stroke-width="2.2" />`;
      // Relation diamond/pill badge at midpoint
      svg += `
        <g transform="translate(${midX}, ${midY})">
          <rect x="-54" y="-17" width="108" height="34" rx="16" fill="#fbf69c" stroke="#240402" stroke-width="1.8" />
          <text x="0" y="-2" text-anchor="middle" fill="#240402" font-family="Inter, Arial, sans-serif" font-size="10.5" font-weight="800">${escapeHtml((rel.label || 'relaciona').slice(0, 16))}</text>
          <text x="0" y="12" text-anchor="middle" fill="#4f120d" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="800">${escapeHtml(rel.cardinality || '1:N')}</text>
        </g>
      `;
    });

    // Draw Entity Boxes
    Object.values(entPos).forEach(({ x, y, w, h, ent }) => {
      const attrs = ent.attributes || [];
      svg += `
        <g>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#ffffff" stroke="#240402" stroke-width="2.2" />
          <rect x="${x}" y="${y}" width="${w}" height="32" rx="6" fill="#240402" />
          <text x="${x + w / 2}" y="${y + 21}" text-anchor="middle" fill="#fbf69c" font-family="Inter, Arial, sans-serif" font-size="12.5" font-weight="800">${escapeHtml(String(ent.name || '').toUpperCase())}</text>
      `;
      if (attrs.length === 0) {
        svg += `<text x="${x + 12}" y="${y + 52}" fill="#8b7765" font-size="11">(Sin atributos aún)</text>`;
      } else {
        attrs.forEach((at, aIdx) => {
          const ay = y + 50 + aIdx * 20;
          const badge = at.isPk && at.isFk ? 'PK/FK' : at.isPk ? 'PK' : at.isFk ? 'FK' : '•';
          const color = at.isPk ? '#92400e' : at.isFk ? '#1d4ed8' : '#221412';
          const weight = at.isPk ? '800' : '500';
          const deco = at.isPk ? 'underline' : 'none';
          svg += `<text x="${x + 10}" y="${ay}" fill="${color}" font-family="JetBrains Mono, monospace" font-size="11" font-weight="${weight}" text-decoration="${deco}">[${badge}] ${escapeHtml(at.name)}</text>`;
        });
      }
      svg += '</g>';
    });

    if (entities.length === 0) {
      svg += `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#8b7765" font-size="13">Agrega Entidades, Atributos (PK / FK) y Relaciones con Cardinalidad para construir tu DER aquí</text>`;
    }

    svg += '</svg>';
    return svg;
  }

  function renderGestionLab(container, exercises, stateAnswers, _sampleDb, onChange) {
    if (!container) return;
    const ex = exercises && exercises[0];
    if (!ex) {
      container.innerHTML = '<div class="empty-state">No hay situación problema asignada.</div>';
      return;
    }

    if (!stateAnswers[ex.id] || !stateAnswers[ex.id].useCaseDiagram) {
      stateAnswers[ex.id] = {
        useCaseDiagram: { actors: [], useCases: [], links: [] },
        derDiagram: { entities: [], relations: [] }
      };
    }

    let activeSubTab = 'usecase'; // 'usecase' | 'der'
    let evalResult = null;

    function getData() {
      return stateAnswers[ex.id];
    }

    function notify() {
      onChange(ex.id, getData());
    }

    function render() {
      const data = getData();
      const uc = data.useCaseDiagram;
      const der = data.derDiagram;

      const actorChips = uc.actors.map((a) => `
        <span class="diagram-chip">👤 ${escapeHtml(a.name)} <button type="button" class="chip-del" data-del-actor="${escapeHtml(a.id)}">×</button></span>
      `).join('');

      const ucChips = uc.useCases.map((u) => `
        <span class="diagram-chip gold">⬭ ${escapeHtml(u.name)} <button type="button" class="chip-del" data-del-uc="${escapeHtml(u.id)}">×</button></span>
      `).join('');

      const fromOptions = [
        ...uc.actors.map((a) => `<option value="${escapeHtml(a.id)}">Actor: ${escapeHtml(a.name)}</option>`),
        ...uc.useCases.map((u) => `<option value="${escapeHtml(u.id)}">Caso de Uso: ${escapeHtml(u.name)}</option>`)
      ].join('');
      const toOptions = uc.useCases.map((u) => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.name)}</option>`).join('');

      const ucLinksList = uc.links.map((lk, idx) => {
        const src = uc.actors.find((a) => a.id === lk.from)?.name || uc.useCases.find((u) => u.id === lk.from)?.name || '?';
        const dst = uc.useCases.find((u) => u.id === lk.to)?.name || '?';
        const relLabel = lk.type === 'include' ? '«include»' : lk.type === 'extend' ? '«extend»' : '→';
        return `<span class="diagram-chip soft">${escapeHtml(src)} <strong>${relLabel}</strong> ${escapeHtml(dst)} <button type="button" class="chip-del" data-del-uclink="${idx}">×</button></span>`;
      }).join('');

      const entityCardsHtml = der.entities.map((ent) => {
        const attrsHtml = (ent.attributes || []).map((at, aIdx) => `
          <span class="diagram-chip ${at.isPk ? 'gold' : 'soft'}">
            ${at.isPk ? '🔑 PK ' : ''}${at.isFk ? '🔗 FK ' : ''}${escapeHtml(at.name)}
            <button type="button" class="chip-del" data-del-attr-ent="${escapeHtml(ent.id)}" data-del-attr-idx="${aIdx}">×</button>
          </span>
        `).join('');

        return `
          <div class="der-entity-editor">
            <div class="der-ent-head">
              <strong>📦 ${escapeHtml(ent.name.toUpperCase())}</strong>
              <button type="button" class="btn-danger btn-sm" data-del-ent="${escapeHtml(ent.id)}">Eliminar Entidad</button>
            </div>
            <div class="chips-wrap">${attrsHtml || '<small style="color:#65524e">Sin atributos aún (agrega al menos PK y atributos clave).</small>'}</div>
            <div class="inline-builder-row">
              <input type="text" class="attr-name-input" data-ent="${escapeHtml(ent.id)}" placeholder="Ej: id_alumno, dni, nombre..." />
              <label class="mini-check"><input type="checkbox" class="attr-pk-chk" data-ent="${escapeHtml(ent.id)}" /> PK</label>
              <label class="mini-check"><input type="checkbox" class="attr-fk-chk" data-ent="${escapeHtml(ent.id)}" /> FK</label>
              <button type="button" class="btn-primary-dark btn-sm add-attr-btn" data-ent="${escapeHtml(ent.id)}">+ Atributo</button>
            </div>
          </div>
        `;
      }).join('');

      const entSelectOpts = der.entities.map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name.toUpperCase())}</option>`).join('');
      const derRelsList = der.relations.map((r, idx) => {
        const e1 = der.entities.find((e) => e.id === r.from)?.name || '?';
        const e2 = der.entities.find((e) => e.id === r.to)?.name || '?';
        return `<span class="diagram-chip soft">${escapeHtml(e1.toUpperCase())} — <em>${escapeHtml(r.label)}</em> <strong>(${escapeHtml(r.cardinality)})</strong> — ${escapeHtml(e2.toUpperCase())} <button type="button" class="chip-del" data-del-derrel="${idx}">×</button></span>`;
      }).join('');

      container.innerHTML = `
        <div class="gestion-lab-shell">
          <section class="lab-section-card">
            <div class="pseint-prompt-header">
              <div>
                <span class="topic-badge">SITUACIÓN PROBLEMA ALEATORIA · ${escapeHtml(ex.topic || 'MODELADO')}</span>
                <h3>${escapeHtml(ex.title)}</h3>
              </div>
              <span class="weight-pill">Valor total: 50% (25% Casos de Uso + 25% DER)</span>
            </div>
            <p class="prompt-text" style="white-space:pre-line">${escapeHtml(ex.prompt)}</p>
          </section>

          <div class="diagram-subtabs">
            <button type="button" class="admin-tab-btn ${activeSubTab === 'usecase' ? 'active' : ''}" data-subtab="usecase">
              1️⃣ Diagrama de Casos de Uso (UML · 25%) — ${uc.actors.length} actores · ${uc.useCases.length} casos
            </button>
            <button type="button" class="admin-tab-btn ${activeSubTab === 'der' ? 'active' : ''}" data-subtab="der">
              2️⃣ Diagrama Entidad-Relación (DER Base de Datos · 25%) — ${der.entities.length} entidades · ${der.relations.length} rel.
            </button>
          </div>

          <!-- SUBTAB 1: USE CASE DIAGRAM -->
          <section class="lab-section-card ${activeSubTab === 'usecase' ? '' : 'hidden'}">
            <h4 style="margin-top:0;color:#240402">Constructor de Diagrama de Casos de Uso (${escapeHtml(ex.systemName || 'Sistema')})</h4>
            <div class="diagram-controls-grid">
              <div class="builder-box">
                <label><strong>1. Agregar Actores</strong> (quién interactúa con el sistema)</label>
                <div class="inline-builder-row">
                  <input type="text" id="ucActorInput" placeholder="Ej: Bibliotecario, Alumno..." />
                  <button type="button" class="btn-primary-dark btn-sm" id="ucAddActorBtn">+ Actor</button>
                </div>
                <div class="chips-wrap">${actorChips || '<small style="color:#65524e">Aún no agregaste actores.</small>'}</div>
              </div>

              <div class="builder-box">
                <label><strong>2. Agregar Casos de Uso</strong> (acciones/funcionalidades del sistema)</label>
                <div class="inline-builder-row">
                  <input type="text" id="ucNameInput" placeholder="Ej: Registrar Préstamo, Consultar Catálogo..." />
                  <button type="button" class="btn-primary-dark btn-sm" id="ucAddCaseBtn">+ Caso de Uso</button>
                </div>
                <div class="chips-wrap">${ucChips || '<small style="color:#65524e">Aún no agregaste casos de uso.</small>'}</div>
              </div>
            </div>

            <div class="builder-box" style="margin-top:14px">
              <label><strong>3. Conectar Relaciones</strong> (Actor → Caso de Uso, o «include» / «extend» entre Casos de Uso)</label>
              <div class="inline-builder-row">
                <select id="ucLinkFrom">${fromOptions || '<option value="">Agrega actores/casos primero</option>'}</select>
                <select id="ucLinkType">
                  <option value="association">Asociación (→)</option>
                  <option value="include">«include»</option>
                  <option value="extend">«extend»</option>
                </select>
                <select id="ucLinkTo">${toOptions || '<option value="">Agrega casos de uso primero</option>'}</select>
                <button type="button" class="btn-primary-dark btn-sm" id="ucAddLinkBtn">+ Conectar</button>
              </div>
              <div class="chips-wrap">${ucLinksList || '<small style="color:#65524e">Conecta tus actores con los casos de uso.</small>'}</div>
            </div>

            <div class="svg-canvas-box">
              <div class="svg-canvas-title">Vista Previa en Tiempo Real — Diagrama UML de Casos de Uso</div>
              ${renderUseCaseSvg(uc, ex.systemName)}
            </div>
          </section>

          <!-- SUBTAB 2: DER DIAGRAM -->
          <section class="lab-section-card ${activeSubTab === 'der' ? '' : 'hidden'}">
            <h4 style="margin-top:0;color:#240402">Constructor de Diagrama Entidad-Relación (DER) para la Base de Datos</h4>

            <div class="builder-box">
              <label><strong>1. Crear Entidades (Tablas de la Base de Datos)</strong></label>
              <div class="inline-builder-row">
                <input type="text" id="derEntityInput" placeholder="Ej: ALUMNO, LIBRO, PRESTAMO..." />
                <button type="button" class="btn-primary-dark btn-sm" id="derAddEntBtn">+ Agregar Entidad</button>
              </div>
            </div>

            <div class="der-entities-list">${entityCardsHtml || '<p style="color:#65524e;font-size:0.88rem">Crea las entidades principales de la situación problema y define sus atributos (marcando PK y FK).</p>'}</div>

            <div class="builder-box" style="margin-top:14px">
              <label><strong>2. Definir Relaciones y Cardinalidades entre Entidades</strong></label>
              <div class="inline-builder-row">
                <select id="derRelFrom">${entSelectOpts || '<option value="">Entidad A</option>'}</select>
                <input type="text" id="derRelLabel" placeholder="Verbo (ej: solicita, tiene)" />
                <select id="derRelCard">
                  <option value="1:N">1:N (Uno a Muchos)</option>
                  <option value="1:1">1:1 (Uno a Uno)</option>
                  <option value="N:M">N:M (Muchos a Muchos)</option>
                  <option value="N:1">N:1 (Muchos a Uno)</option>
                </select>
                <select id="derRelTo">${entSelectOpts || '<option value="">Entidad B</option>'}</select>
                <button type="button" class="btn-primary-dark btn-sm" id="derAddRelBtn">+ Relación</button>
              </div>
              <div class="chips-wrap">${derRelsList || '<small style="color:#65524e">Vincula las entidades indicando la cardinalidad.</small>'}</div>
            </div>

            <div class="svg-canvas-box">
              <div class="svg-canvas-title">Vista Previa en Tiempo Real — Diagrama Entidad-Relación (DER)</div>
              ${renderDerSvg(der)}
            </div>
          </section>

          <div class="lab-eval-bar">
            <button type="button" class="btn-ide btn-eval" id="gestionEvalBtn">✓ Evaluar Diagramas (Casos de Uso + DER · 50%)</button>
            <div id="gestionEvalOutput" class="gestion-eval-summary">
              ${evalResult ? renderEvalHtml(evalResult) : ''}
            </div>
          </div>
        </div>
      `;

      // Subtab switch
      container.querySelectorAll('[data-subtab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeSubTab = btn.dataset.subtab;
          render();
        });
      });

      // Use case events
      const addActor = () => {
        const inp = container.querySelector('#ucActorInput');
        const val = inp.value.trim();
        if (!val) return;
        uc.actors.push({ id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: val });
        notify();
        render();
      };
      container.querySelector('#ucAddActorBtn')?.addEventListener('click', addActor);
      container.querySelector('#ucActorInput')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addActor(); } });

      const addUseCase = () => {
        const inp = container.querySelector('#ucNameInput');
        const val = inp.value.trim();
        if (!val) return;
        uc.useCases.push({ id: `uc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: val });
        notify();
        render();
      };
      container.querySelector('#ucAddCaseBtn')?.addEventListener('click', addUseCase);
      container.querySelector('#ucNameInput')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addUseCase(); } });

      container.querySelector('#ucAddLinkBtn')?.addEventListener('click', () => {
        const from = container.querySelector('#ucLinkFrom').value;
        const type = container.querySelector('#ucLinkType').value;
        const to = container.querySelector('#ucLinkTo').value;
        if (!from || !to || from === to) return;
        uc.links.push({ from, type, to });
        notify();
        render();
      });

      container.querySelectorAll('[data-del-actor]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.delActor;
          uc.actors = uc.actors.filter((a) => a.id !== id);
          uc.links = uc.links.filter((l) => l.from !== id && l.to !== id);
          notify();
          render();
        });
      });

      container.querySelectorAll('[data-del-uc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.delUc;
          uc.useCases = uc.useCases.filter((u) => u.id !== id);
          uc.links = uc.links.filter((l) => l.from !== id && l.to !== id);
          notify();
          render();
        });
      });

      container.querySelectorAll('[data-del-uclink]').forEach((btn) => {
        btn.addEventListener('click', () => {
          uc.links.splice(Number(btn.dataset.delUclink), 1);
          notify();
          render();
        });
      });

      // DER events
      const addEntity = () => {
        const inp = container.querySelector('#derEntityInput');
        const val = inp.value.trim();
        if (!val) return;
        der.entities.push({ id: `ent_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: val, attributes: [] });
        notify();
        render();
      };
      container.querySelector('#derAddEntBtn')?.addEventListener('click', addEntity);
      container.querySelector('#derEntityInput')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addEntity(); } });

      container.querySelectorAll('[data-del-ent]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.delEnt;
          der.entities = der.entities.filter((e) => e.id !== id);
          der.relations = der.relations.filter((r) => r.from !== id && r.to !== id);
          notify();
          render();
        });
      });

      container.querySelectorAll('.add-attr-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const entId = btn.dataset.ent;
          const ent = der.entities.find((e) => e.id === entId);
          const nameInp = container.querySelector(`.attr-name-input[data-ent="${entId}"]`);
          const pkChk = container.querySelector(`.attr-pk-chk[data-ent="${entId}"]`);
          const fkChk = container.querySelector(`.attr-fk-chk[data-ent="${entId}"]`);
          const name = nameInp?.value.trim();
          if (!ent || !name) return;
          ent.attributes.push({ name, isPk: Boolean(pkChk?.checked), isFk: Boolean(fkChk?.checked) });
          notify();
          render();
        });
      });

      container.querySelectorAll('[data-del-attr-ent]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ent = der.entities.find((e) => e.id === btn.dataset.delAttrEnt);
          if (ent) ent.attributes.splice(Number(btn.dataset.delAttrIdx), 1);
          notify();
          render();
        });
      });

      container.querySelector('#derAddRelBtn')?.addEventListener('click', () => {
        const from = container.querySelector('#derRelFrom').value;
        const to = container.querySelector('#derRelTo').value;
        const label = container.querySelector('#derRelLabel').value.trim() || 'relaciona';
        const cardinality = container.querySelector('#derRelCard').value;
        if (!from || !to) return;
        der.relations.push({ from, to, label, cardinality });
        notify();
        render();
      });

      container.querySelectorAll('[data-del-derrel]').forEach((btn) => {
        btn.addEventListener('click', () => {
          der.relations.splice(Number(btn.dataset.delDerrel), 1);
          notify();
          render();
        });
      });

      // Evaluate button
      container.querySelector('#gestionEvalBtn')?.addEventListener('click', () => {
        evalResult = global.GestionLabEngine.gradeDiagramExercise(getData(), ex);
        container.querySelector('#gestionEvalOutput').innerHTML = renderEvalHtml(evalResult);
      });
    }

    function renderEvalHtml(res) {
      return `
        <div class="eval-header">
          <div>
            <strong>Evaluación de Modelado (Casos de Uso + DER)</strong>
            <p class="eval-feedback">${escapeHtml(res.feedback)}</p>
          </div>
          <div class="eval-score-badge">
            <span>${Number(res.score || 0).toFixed(2)}%</span>
            <small>de 50%</small>
          </div>
        </div>
      `;
    }

    render();
  }

  global.GestionLabUI = {
    renderGestionLab,
    renderUseCaseSvg,
    renderDerSvg
  };
})(window);
