(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GestionLabEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SAMPLE_DB = {
    alumnos: [
      { id_alumno: 1, apellido: 'Gómez', nombre: 'Lucía', anio: '5° Año', division: 'A', promedio: 9.2 },
      { id_alumno: 2, apellido: 'Martínez', nombre: 'Mateo', anio: '5° Año', division: 'A', promedio: 7.5 },
      { id_alumno: 3, apellido: 'Pérez', nombre: 'Sofía', anio: '5° Año', division: 'B', promedio: 8.8 },
      { id_alumno: 4, apellido: 'Rodríguez', nombre: 'Thiago', anio: '5° Año', division: 'A', promedio: 8.4 },
      { id_alumno: 5, apellido: 'Sánchez', nombre: 'Valentina', anio: '5° Año', division: 'B', promedio: 6.5 },
      { id_alumno: 6, apellido: 'Díaz', nombre: 'Benjamín', anio: '5° Año', division: 'B', promedio: 9.5 }
    ],
    proyectos: [
      { id_proyecto: 101, titulo: 'Sistema Biblioteca CEN', metodologia: 'Scrum', estado: 'En curso', presupuesto: 45000 },
      { id_proyecto: 102, titulo: 'Portal Alumnos Web', metodologia: 'Kanban', estado: 'Finalizado', presupuesto: 38000 },
      { id_proyecto: 103, titulo: 'App Control Asistencia', metodologia: 'Scrum', estado: 'En curso', presupuesto: 52000 },
      { id_proyecto: 104, titulo: 'Inventario Laboratorio', metodologia: 'Cascada', estado: 'Planificado', presupuesto: 25000 }
    ]
  };

  function stripAccents(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function runSQL(query) {
    const raw = String(query || '').trim().replace(/;+\s*$/, '');
    if (!raw) return { ok: false, error: 'Escribe una consulta SQL válida (ej: SELECT * FROM alumnos;)', rows: [], columns: [] };

    const match = raw.match(
      /^SELECT\s+(.+?)\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+(.+?))?(?:\s+ORDER\s+BY\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(ASC|DESC))?)?$/i
    );
    if (!match) {
      return {
        ok: false,
        error: 'Sintaxis SQL no reconocida. Formato soportado: SELECT columnas FROM tabla [WHERE condición] [ORDER BY columna ASC|DESC]',
        rows: [],
        columns: []
      };
    }

    const colsRaw = match[1].trim();
    const tableName = match[2].toLowerCase();
    const whereRaw = match[3] ? match[3].trim() : null;
    const orderCol = match[4] ? match[4].toLowerCase() : null;
    const orderDir = match[5] ? match[5].toUpperCase() : 'ASC';

    const table = SAMPLE_DB[tableName];
    if (!table) {
      return {
        ok: false,
        error: `La tabla '${tableName}' no existe. Tablas disponibles: alumnos, proyectos.`,
        rows: [],
        columns: []
      };
    }

    let rows = table.map((r) => ({ ...r }));

    if (whereRaw) {
      const conds = whereRaw.split(/\s+AND\s+/i);
      for (const c of conds) {
        const cm = c.trim().match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*(>=|<=|<>|!=|=|>|<)\s*(.+)$/);
        if (!cm) {
          return { ok: false, error: `Condición WHERE inválida: "${c}"`, rows: [], columns: [] };
        }
        const field = cm[1].toLowerCase();
        const op = cm[2];
        let valStr = cm[3].trim();
        let val;
        if ((valStr.startsWith("'") && valStr.endsWith("'")) || (valStr.startsWith('"') && valStr.endsWith('"'))) {
          val = valStr.slice(1, -1);
        } else if (!Number.isNaN(Number(valStr))) {
          val = Number(valStr);
        } else {
          val = valStr;
        }

        rows = rows.filter((row) => {
          if (!Object.prototype.hasOwnProperty.call(row, field)) return false;
          const rv = row[field];
          const a = typeof rv === 'string' && typeof val === 'string' ? stripAccents(rv).toLowerCase() : rv;
          const b = typeof rv === 'string' && typeof val === 'string' ? stripAccents(val).toLowerCase() : val;
          switch (op) {
            case '=': return a == b; // eslint-disable-line eqeqeq
            case '!=': case '<>': return a != b; // eslint-disable-line eqeqeq
            case '>': return Number(a) > Number(b);
            case '>=': return Number(a) >= Number(b);
            case '<': return Number(a) < Number(b);
            case '<=': return Number(a) <= Number(b);
            default: return false;
          }
        });
      }
    }

    if (orderCol) {
      if (table.length && !Object.prototype.hasOwnProperty.call(table[0], orderCol)) {
        return { ok: false, error: `Columna '${orderCol}' no existe en la tabla '${tableName}'.`, rows: [], columns: [] };
      }
      rows.sort((a, b) => {
        const va = a[orderCol];
        const vb = b[orderCol];
        if (va === vb) return 0;
        const cmp = va > vb ? 1 : -1;
        return orderDir === 'DESC' ? -cmp : cmp;
      });
    }

    const allCols = Object.keys(table[0]);
    let selectedCols = allCols;
    if (colsRaw !== '*') {
      selectedCols = colsRaw.split(',').map((c) => c.trim().toLowerCase()).filter(Boolean);
      for (const col of selectedCols) {
        if (!allCols.includes(col)) {
          return { ok: false, error: `Columna '${col}' no existe en '${tableName}'. Disponibles: ${allCols.join(', ')}`, rows: [], columns: [] };
        }
      }
    }

    const projected = rows.map((r) => {
      const obj = {};
      for (const col of selectedCols) obj[col] = r[col];
      return obj;
    });

    return { ok: true, error: null, rows: projected, columns: selectedCols };
  }

  function gradeGestionPractice(practiceAnswers, exercises) {
    const details = [];
    let totalScore = 0;

    for (const ex of exercises || []) {
      const weight = Number(ex.weight || 25);
      if (ex.type === 'sql') {
        const answers = (practiceAnswers && practiceAnswers[ex.id]) || {};
        const taskWeights = [8, 8, 9];
        let exScore = 0;
        const taskResults = [];

        (ex.tasks || []).forEach((task, idx) => {
          const maxPts = taskWeights[idx] || Math.round((weight / ex.tasks.length) * 100) / 100;
          const userSql = String(answers[task.id] || '').trim();
          const res = runSQL(userSql);
          const normSql = stripAccents(userSql).toLowerCase();
          const tokensOk = (task.requiredTokens || []).every((t) => normSql.includes(t.toLowerCase()));
          const countOk = res.ok && res.rows.length === task.expectedRowsCount;

          let pts = 0;
          if (res.ok && countOk && tokensOk) pts = maxPts;
          else if (res.ok && countOk) pts = maxPts * 0.85;
          else if (res.ok && tokensOk) pts = maxPts * 0.5;
          else if (tokensOk) pts = maxPts * 0.25;

          pts = Math.round(pts * 100) / 100;
          exScore += pts;
          taskResults.push({
            id: task.id,
            passed: pts >= maxPts * 0.85,
            score: pts,
            maxPts,
            rowsCount: res.rows.length,
            error: res.error
          });
        });

        exScore = Math.min(weight, Math.round(exScore * 100) / 100);
        totalScore += exScore;
        details.push({
          exerciseId: ex.id,
          title: ex.title,
          weight,
          score: exScore,
          taskResults,
          feedback: `Consultas SQL evaluadas: ${taskResults.filter((t) => t.passed).length}/${taskResults.length} correctas.`
        });
      } else if (ex.type === 'der') {
        const answers = (practiceAnswers && practiceAnswers[ex.id]) || {};
        let exScore = 0;
        let correctItems = 0;

        for (const item of ex.items || []) {
          const selected = answers[item.id];
          if (selected !== undefined && Number(selected) === Number(item.correct)) {
            exScore += Number(item.points || 4);
            correctItems++;
          }
        }

        const caseText = stripAccents(String(answers.caseAnswer || '')).toLowerCase();
        const kws = ex.caseKeywords || [];
        let matchedKws = 0;
        for (const kw of kws) {
          if (caseText.includes(stripAccents(kw).toLowerCase())) matchedKws++;
        }
        const casePts = caseText.trim().length >= 20
          ? Math.min(Number(ex.casePoints || 4), Number(ex.casePoints || 4) * Math.min(1, matchedKws / 3))
          : 0;

        exScore = Math.min(weight, Math.round((exScore + casePts) * 100) / 100);
        totalScore += exScore;
        details.push({
          exerciseId: ex.id,
          title: ex.title,
          weight,
          score: exScore,
          correctItems,
          totalItems: (ex.items || []).length,
          feedback: `Modelado DER: ${correctItems}/${(ex.items || []).length} respuestas correctas + caso práctico (${Math.round(casePts * 10) / 10}/${ex.casePoints || 4} pts).`
        });
      }
    }

    return {
      totalScore: Math.round(totalScore * 100) / 100,
      details
    };
  }

  return {
    SAMPLE_DB,
    runSQL,
    gradeGestionPractice
  };
});
