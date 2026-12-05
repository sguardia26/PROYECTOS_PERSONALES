const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');

const server = require('../server');
const PSeIntEngine = require('../lib/pseint-evaluator');
const GestionLabEngine = require('../lib/gestion-evaluator');
const store = require('../lib/store');
const auth = require('../lib/auth');

function httpRequest(port, method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? JSON.stringify(body) : null;
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) headers.Authorization = `Bearer ${token}`;

    const req = http.request({ hostname: '127.0.0.1', port, path: urlPath, method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (_) {}
        resolve({ status: res.statusCode, text: data, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('=== INICIANDO SUITE DE PRUEBAS C.E.N. N° 406 INTEGRADORES (v2) ===\n');

  const dataDir = path.join(__dirname, '..', 'data');
  const backupSubs = fs.readFileSync(path.join(dataDir, 'submissions.json'), 'utf8');
  const backupQuestions = fs.readFileSync(path.join(dataDir, 'questions.json'), 'utf8');

  let passed = 0;
  function ok(name) {
    passed++;
    console.log(`  ✔ ${name}`);
  }

  try {
    // 1. Validate Institutional Divisions (ONLY 1° DIV. and 2° DIV.) and Pools
    const subjects = store.readJson('subjects.json');
    const questions = store.readJson('questions.json');
    const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

    assert.strictEqual(subjects.length, 4);
    for (const s of subjects) {
      assert.deepStrictEqual(s.divisions, ['1° DIV.', '2° DIV.'], `Divisiones de ${s.id} deben ser 1° DIV. y 2° DIV.`);
      const tPool = questions.theory[s.id] || [];
      assert(tPool.length >= 30, `${s.id} debe tener banco >= 30 preguntas para aleatoriedad`);
    }
    assert(html.includes('value="1° DIV."') && html.includes('value="2° DIV."') && !html.includes('División A'));
    ok('Divisiones institucionales verificadas: únicamente 1° DIV. y 2° DIV.');

    assert.strictEqual(questions.practice.et1.length, 6, 'ET I debe tener 6 prácticas secuenciales');
    assert.strictEqual(questions.practice.et2.length, 6, 'ET II debe tener 6 prácticas selectivas');
    assert.strictEqual(questions.practice.tic.length, 6, 'TIC debe tener 6 prácticas repetitivas');
    assert.strictEqual(questions.practice.tg.length, 4, 'TG debe tener 4 situaciones problema UML+DER');
    ok('Bancos aleatorios verificados: 30 teóricas/materia + 6 ET1 (secuencial) + 6 ET2 (selectiva) + 6 TIC (repetitiva) + 4 TG (Casos de Uso + DER)');

    // 2. Test all 18 PSeInt reference solutions -> 50 / 50%
    for (const sid of ['et1', 'et2', 'tic']) {
      for (const ex of questions.practice[sid]) {
        const res = PSeIntEngine.gradeExercise(ex.solutionHint, ex);
        assert.strictEqual(res.syntaxOk, true, `Sintaxis válida en ${ex.id}: ${res.syntaxError}`);
        assert.strictEqual(res.passedTests, res.totalTests, `Tests completos en ${ex.id}`);
        assert.strictEqual(res.score, 50, `Puntaje 50/50% esperado en ${ex.id}, dio ${res.score}`);
      }
    }
    ok('Las 18 soluciones de referencia PSeInt (ET I, ET II y TIC) obtienen 50/50%');

    // 3. Test flexible coding style (different variable names, no Definir, Mientras instead of Para, '=' instead of '<-')
    const ticSumEx = questions.practice.tic.find((e) => e.id === 'tic-rep-1');
    const altLogicCode = `
Proceso MiManeraDeResolver
    Leer cantidad
    total = 0
    k = 1
    Mientras k <= cantidad Hacer
        Leer dato
        total = total + dato
        k = k + 1
    FinMientras
    Escribir "El resultado final es ", total
FinProceso`;
    const altRes = PSeIntEngine.gradeExercise(altLogicCode, ticSumEx);
    assert.strictEqual(altRes.score, 50, `Lógica alternativa con Mientras y '=' debe obtener 50/50%, dio ${altRes.score}`);
    ok('Evaluación flexible PSeInt: distinta lógica/estilo con mismo resultado obtiene 50/50%');

    // Progressive partial credit when student has syntax mistake or partial progress
    const partialCode = `Algoritmo IntentoParcial
    Leer x, y
    res <- x * y
    Escribir res
    Si res > 10 Entonces`; // Missing FinSi
    const partialRes = PSeIntEngine.gradeExercise(partialCode, questions.practice.et1[0]);
    assert(partialRes.score > 0 && partialRes.score < 50, `Desarrollo parcial debe sumar puntos proporcionales, dio ${partialRes.score}`);
    ok(`Evaluación progresiva PSeInt: reconoce desarrollo lógico parcial (${partialRes.score}/50%)`);

    // 4. Test Tecnología de Gestión Use Case + DER Diagram Evaluator
    const tgCase1 = questions.practice.tg[0];
    const tgAnswer = {
      useCaseDiagram: {
        actors: [{ id: 'a1', name: 'Bibliotecario' }, { id: 'a2', name: 'Estudiante' }],
        useCases: [
          { id: 'u1', name: 'Registrar Préstamo' },
          { id: 'u2', name: 'Registrar Devolución' },
          { id: 'u3', name: 'Consultar Catálogo de Libros' },
          { id: 'u4', name: 'Ver Historial de Socio' }
        ],
        links: [
          { from: 'a1', to: 'u1', type: 'association' },
          { from: 'a1', to: 'u2', type: 'association' },
          { from: 'a2', to: 'u3', type: 'association' },
          { from: 'a2', to: 'u4', type: 'association' }
        ]
      },
      derDiagram: {
        entities: [
          { id: 'e1', name: 'ALUMNO', attributes: [{ name: 'dni', isPk: true, isFk: false }, { name: 'nombre', isPk: false, isFk: false }] },
          { id: 'e2', name: 'LIBRO', attributes: [{ name: 'isbn', isPk: true, isFk: false }, { name: 'titulo', isPk: false, isFk: false }] },
          { id: 'e3', name: 'PRESTAMO', attributes: [{ name: 'id_prestamo', isPk: true, isFk: false }, { name: 'dni_alumno', isPk: false, isFk: true }, { name: 'isbn_libro', isPk: false, isFk: true }] }
        ],
        relations: [
          { from: 'e1', to: 'e3', label: 'solicita', cardinality: '1:N' },
          { from: 'e2', to: 'e3', label: 'incluye', cardinality: '1:N' }
        ]
      }
    };
    const tgEval = GestionLabEngine.gradeDiagramExercise(tgAnswer, tgCase1);
    assert.strictEqual(tgEval.score, 50, `Diagramas Casos de Uso + DER completos deben dar 50/50%, dio ${tgEval.score}`);
    ok('Tecnología de Gestión: evaluador de Diagrama de Casos de Uso (25%) + DER (25%) = 50/50%');

    // 5. Start HTTP server for End-to-End API, Randomization, Critical Thinking & Security Tests
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    const secCheck = await httpRequest(port, 'GET', '/data/questions.json');
    assert.strictEqual(secCheck.status, 403);
    ok('Ciberseguridad HTTP: /data/questions.json bloqueado (403)');

    // Verify true randomness across sessions
    const sess1 = await httpRequest(port, 'POST', '/api/exam/start', {
      subjectId: 'et2',
      fullName: 'Alumna Uno',
      year: '2° Año',
      division: '1° DIV.'
    });
    const sess2 = await httpRequest(port, 'POST', '/api/exam/start', {
      subjectId: 'et2',
      fullName: 'Alumno Dos',
      year: '2° Año',
      division: '2° DIV.'
    });
    assert.strictEqual(sess1.status, 200);
    assert.strictEqual(sess2.status, 200);
    assert.strictEqual(sess1.json.theoryQuestions.length, 20);
    assert.strictEqual(sess1.json.practiceExercises.length, 1, 'Debe asignar exactamente 1 práctica aleatoria');
    assert.strictEqual(sess2.json.practiceExercises.length, 1, 'Debe asignar exactamente 1 práctica aleatoria');
    const qIds1 = sess1.json.theoryQuestions.map((q) => q.id).join(',');
    const qIds2 = sess2.json.theoryQuestions.map((q) => q.id).join(',');
    assert.notStrictEqual(qIds1, qIds2, 'Dos estudiantes deben recibir preguntas aleatorias en distinto conjunto/orden');
    ok('Aleatoriedad verificada: cada estudiante recibe 20 preguntas aleatorias + 1 práctica aleatoria');

    // Submit perfect randomized exam using shuffled optionOrders + critical-thinking own-words open answers!
    const decodedToken = auth.verifyToken(sess1.json.sessionToken);
    const perfectTheoryAnswers = {};
    for (const qId of decodedToken.assignedQuestionIds) {
      const origQ = questions.theory.et2.find((q) => q.id === qId);
      const order = decodedToken.optionOrders[qId];
      if (origQ.type === 'single') {
        const origCorrect = origQ.correctAnswers[0];
        perfectTheoryAnswers[qId] = order ? order.indexOf(origCorrect) : origCorrect;
      } else if (origQ.type === 'multiple') {
        perfectTheoryAnswers[qId] = origQ.correctAnswers.map((c) => (order ? order.indexOf(c) : c));
      } else {
        // Own-words argumentative answer demonstrating critical thinking
        const sampleTerms = (origQ.conceptGroups || []).map((g) => g[0]).join(', ');
        perfectTheoryAnswers[qId] = `Considero que esto funciona así porque permite comprender ${sampleTerms}, lo cual es fundamental en la práctica informática por ejemplo al desarrollar soluciones.`;
      }
    }
    const assignedPId = decodedToken.assignedPracticeIds[0];
    const origPractice = questions.practice.et2.find((p) => p.id === assignedPId);

    const submitPerfect = await httpRequest(port, 'POST', '/api/exam/submit', {
      sessionToken: sess1.json.sessionToken,
      subjectId: 'et2',
      theoryAnswers: perfectTheoryAnswers,
      practiceAnswers: { [assignedPId]: origPractice.solutionHint },
      security: { invalidated: false, awayEvents: [], copyAttempts: 0 }
    });
    assert.strictEqual(submitPerfect.status, 201);
    assert.strictEqual(submitPerfect.json.submission.theory.percentage, 50, `Teoría perfecta con pensamiento crítico debe ser 50%, dio ${submitPerfect.json.submission.theory.percentage}`);
    assert.strictEqual(submitPerfect.json.submission.practice.percentage, 50, `Práctica aleatoria perfecta debe ser 50%, dio ${submitPerfect.json.submission.practice.percentage}`);
    assert.strictEqual(submitPerfect.json.submission.totalPercentage, 100);
    assert.strictEqual(submitPerfect.json.submission.finalGrade, 10);
    ok('Entrega aleatoria completa con opciones barajadas + pensamiento crítico: 50% + 50% = 100% → Nota 10 (DIEZ)');

    // 60s Security invalidation check
    const submitInvalid = await httpRequest(port, 'POST', '/api/exam/submit', {
      sessionToken: sess2.json.sessionToken,
      subjectId: 'et2',
      theoryAnswers: {},
      practiceAnswers: {},
      security: { invalidated: false, awayEvents: [{ durationSeconds: 61, reason: 'Minimizó ventana' }], copyAttempts: 1 }
    });
    assert.strictEqual(submitInvalid.status, 201);
    assert.strictEqual(submitInvalid.json.submission.status, 'INVALIDADO');
    assert.strictEqual(submitInvalid.json.submission.finalGrade, 0);
    ok('Ciberseguridad 60s: salida > 60s invalida automáticamente el examen (Nota 0)');

    // Admin Login & CRUD check
    const goodLogin = await httpRequest(port, 'POST', '/api/admin/login', { username: 'sguardia', password: 'CEN406#2026' });
    assert.strictEqual(goodLogin.status, 200);
    const dash = await httpRequest(port, 'GET', '/api/admin/dashboard', null, goodLogin.json.token);
    assert.strictEqual(dash.status, 200);
    assert(dash.json.submissions.length >= 2);
    ok('Panel Administrador: login, dashboard y consulta de entregas verificados');

    server.close();
    console.log(`\n✅ TODAS LAS PRUEBAS PASARON EXITOSAMENTE (${passed}/${passed})\n`);
  } finally {
    fs.writeFileSync(path.join(dataDir, 'submissions.json'), backupSubs, 'utf8');
    fs.writeFileSync(path.join(dataDir, 'questions.json'), backupQuestions, 'utf8');
    try { server.close(); } catch (_) {}
  }
}

runTests().catch((err) => {
  console.error('\n❌ FALLÓ UNA PRUEBA:', err);
  process.exit(1);
});
