const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');

const server = require('../server');
const PSeIntEngine = require('../lib/pseint-evaluator');
const GestionLabEngine = require('../lib/gestion-evaluator');
const store = require('../lib/store');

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
  console.log('=== INICIANDO SUITE DE PRUEBAS C.E.N. N° 406 INTEGRADORES ===\n');

  // Backup data files to leave repo completely clean after tests
  const dataDir = path.join(__dirname, '..', 'data');
  const backupSubs = fs.readFileSync(path.join(dataDir, 'submissions.json'), 'utf8');
  const backupQuestions = fs.readFileSync(path.join(dataDir, 'questions.json'), 'utf8');

  let passed = 0;
  function ok(name) {
    passed++;
    console.log(`  ✔ ${name}`);
  }

  try {
    // 1. Validate JSON Data Integrity
    const subjects = store.readJson('subjects.json');
    const questions = store.readJson('questions.json');
    assert.strictEqual(subjects.length, 4, 'Debe haber exactamente 4 asignaturas');
    ok('Existen las 4 asignaturas configuradas (ET I, ET II, TIC, TG)');

    for (const s of subjects) {
      const tList = questions.theory[s.id] || [];
      const pList = questions.practice[s.id] || [];
      assert(tList.length >= 20, `${s.id} debe tener al menos 20 preguntas teóricas`);
      assert(tList.some((q) => q.type === 'single'), `${s.id} debe incluir opción única`);
      assert(tList.some((q) => q.type === 'multiple'), `${s.id} debe incluir opción múltiple`);
      assert(tList.some((q) => q.type === 'open'), `${s.id} debe incluir preguntas a desarrollar`);
      assert(pList.length >= 2, `${s.id} debe tener al menos 2 ejercicios prácticos`);
    }
    ok('Cada asignatura tiene >= 20 preguntas teóricas (única, múltiple y desarrollo) y 2 prácticas');

    // 2. Test PSeInt Interpreter & Grader on all 6 reference solutions
    for (const sid of ['et1', 'et2', 'tic']) {
      for (const ex of questions.practice[sid]) {
        const res = PSeIntEngine.gradeExercise(ex.solutionHint, ex);
        assert.strictEqual(res.syntaxOk, true, `Sintaxis válida en ${ex.id}: ${res.syntaxError}`);
        assert.strictEqual(res.passedTests, res.totalTests, `Todos los tests deben pasar en ${ex.id}`);
        assert.strictEqual(res.score, ex.weight, `Puntaje completo esperado en ${ex.id}, obtenido ${res.score}`);
        // Starter code must score 0
        const emptyRes = PSeIntEngine.gradeExercise(ex.starterCode, ex);
        assert.strictEqual(emptyRes.score, 0, `Plantilla vacía debe dar 0 en ${ex.id}`);
      }
    }
    ok('Motor PSeInt ejecuta y califica con 25/25% todas las soluciones de ET I, ET II y TIC');

    // Infinite loop protection test
    const loopRes = PSeIntEngine.run('Algoritmo Infinito\nMientras 1 = 1 Hacer\nEscribir "x";\nFinMientras\nFinAlgoritmo', [], { maxSteps: 500 });
    assert.strictEqual(loopRes.ok, false);
    assert(loopRes.error.includes('bucle infinito'));
    ok('Motor PSeInt protege contra bucles infinitos');

    // 3. Test Tecnología de Gestión SQL & DER Evaluator
    const tgEx = questions.practice.tg;
    const perfectTgAnswers = {
      'tg-p1': {
        'sql-1': 'SELECT * FROM alumnos WHERE promedio >= 8;',
        'sql-2': "SELECT apellido, nombre, promedio FROM alumnos WHERE division = 'A' ORDER BY promedio DESC;",
        'sql-3': "SELECT * FROM proyectos WHERE estado = 'En curso';"
      },
      'tg-p2': {
        'der-1': 0,
        'der-2': 1,
        'der-3': 1,
        'der-4': 1,
        'der-5': 1,
        caseAnswer: 'Incluiría fecha de prestamo, fecha de devolucion y estado del prestamo. Usaría la etapa de pruebas y testing para validar el stock.'
      }
    };
    const tgRes = GestionLabEngine.gradeGestionPractice(perfectTgAnswers, tgEx);
    assert.strictEqual(tgRes.totalScore, 50, `TG práctica perfecta debe dar 50%, dio ${tgRes.totalScore}`);
    ok('Laboratorio SQL & DER de Tecnología de Gestión evalúa 50/50% correctamente');

    // 4. Start HTTP server on random port for End-to-End API & Security Tests
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    // Security check: cannot read /data/questions.json directly
    const secCheck = await httpRequest(port, 'GET', '/data/questions.json');
    assert.strictEqual(secCheck.status, 403, 'El acceso directo a /data/questions.json debe estar bloqueado (403)');
    ok('Ciberseguridad HTTP: /data/questions.json bloqueado con 403 Forbidden');

    // Static home page loads
    const homeRes = await httpRequest(port, 'GET', '/');
    assert.strictEqual(homeRes.status, 200);
    assert(homeRes.text.includes('Centro Educativo Nonogasta'));
    ok('Frontend index.html servido correctamente (HTTP 200)');

    // Bootstrap
    const boot = await httpRequest(port, 'GET', '/api/bootstrap');
    assert.strictEqual(boot.status, 200);
    assert.strictEqual(boot.json.subjects.length, 4);
    ok('GET /api/bootstrap devuelve las 4 asignaturas y configuración pública');

    // Start exam (verify answers stripped)
    const started = await httpRequest(port, 'POST', '/api/exam/start', {
      subjectId: 'et1',
      fullName: 'Gómez, Lucas Emiliano',
      year: '1° Año',
      division: 'A'
    });
    assert.strictEqual(started.status, 200);
    assert.strictEqual(started.json.theoryQuestions.length, 20);
    assert.strictEqual(started.json.theoryQuestions[0].correctAnswers, undefined, 'No debe exponer respuestas correctas al cliente');
    ok('POST /api/exam/start crea sesión segura sin exponer claves ni soluciones');

    // Submit perfect ET1 exam -> must get 100% = 10.00 DIEZ
    const perfectTheory = {};
    for (const q of questions.theory.et1) {
      if (q.type === 'single') perfectTheory[q.id] = q.correctAnswers[0];
      else if (q.type === 'multiple') perfectTheory[q.id] = q.correctAnswers;
      else perfectTheory[q.id] = `Respuesta completa explicando ${q.keywords.join(' ')} de forma clara y detallada.`;
    }
    const perfectPractice = {};
    for (const p of questions.practice.et1) {
      perfectPractice[p.id] = p.solutionHint;
    }

    const subPerfect = await httpRequest(port, 'POST', '/api/exam/submit', {
      sessionToken: started.json.sessionToken,
      subjectId: 'et1',
      theoryAnswers: perfectTheory,
      practiceAnswers: perfectPractice,
      security: { invalidated: false, awayEvents: [], copyAttempts: 0 }
    });
    assert.strictEqual(subPerfect.status, 201);
    assert.strictEqual(subPerfect.json.submission.theory.percentage, 50);
    assert.strictEqual(subPerfect.json.submission.practice.percentage, 50);
    assert.strictEqual(subPerfect.json.submission.totalPercentage, 100);
    assert.strictEqual(subPerfect.json.submission.finalGrade, 10);
    assert.strictEqual(subPerfect.json.submission.status, 'APROBADO');
    ok('POST /api/exam/submit califica examen perfecto: 50% + 50% = 100% → Nota 10 (DIEZ)');

    // Submit exam with 60s security violation -> INVALIDADO (Nota 0)
    const subInvalid = await httpRequest(port, 'POST', '/api/exam/submit', {
      sessionToken: started.json.sessionToken,
      subjectId: 'et1',
      theoryAnswers: perfectTheory,
      practiceAnswers: perfectPractice,
      security: {
        invalidated: false,
        awayEvents: [{ startedAt: new Date().toISOString(), durationSeconds: 62, reason: 'Cambio de pestaña' }],
        copyAttempts: 2
      }
    });
    assert.strictEqual(subInvalid.status, 201);
    assert.strictEqual(subInvalid.json.submission.status, 'INVALIDADO');
    assert.strictEqual(subInvalid.json.submission.finalGrade, 0);
    assert.strictEqual(subInvalid.json.submission.totalPercentage, 0);
    ok('Ciberseguridad 60s: salida de 62s invalida el examen automáticamente (Nota 0)');

    // Admin login negative & positive
    const badLogin = await httpRequest(port, 'POST', '/api/admin/login', { username: 'sguardia', password: 'wrong' });
    assert.strictEqual(badLogin.status, 401);
    const goodLogin = await httpRequest(port, 'POST', '/api/admin/login', { username: 'sguardia', password: 'CEN406#2026' });
    assert.strictEqual(goodLogin.status, 200);
    assert(goodLogin.json.token);
    const adminToken = goodLogin.json.token;
    ok('Autenticación Panel Administrador: rechaza clave inválida y genera token JWT válido');

    // Admin Dashboard + Edit Submission + Delete Submission
    const dash = await httpRequest(port, 'GET', '/api/admin/dashboard', null, adminToken);
    assert.strictEqual(dash.status, 200);
    assert(dash.json.submissions.length >= 2);

    const editSub = await httpRequest(port, 'PUT', `/api/admin/submissions/${subPerfect.json.submission.id}`, {
      theoryPercentage: 45,
      practicePercentage: 40,
      teacherNotes: 'Excelente defensa oral y código limpio.'
    }, adminToken);
    assert.strictEqual(editSub.status, 200);
    assert.strictEqual(editSub.json.submission.totalPercentage, 85);
    assert.strictEqual(editSub.json.submission.finalGrade, 8.5);
    ok('Panel Admin: edición y recalificación docente (85% → 8.50) funciona correctamente');

    // Admin Question CRUD
    const addQ = await httpRequest(port, 'POST', '/api/admin/questions/et1', {
      topic: 'TEMA PRUEBA',
      type: 'single',
      points: 2.5,
      text: '¿Pregunta de prueba CRUD?',
      options: ['Sí', 'No'],
      correctAnswers: [0]
    }, adminToken);
    assert.strictEqual(addQ.status, 201);
    const newQId = addQ.json.question.id;

    const editQ = await httpRequest(port, 'PUT', `/api/admin/questions/et1/${newQId}`, {
      text: '¿Pregunta editada CRUD?'
    }, adminToken);
    assert.strictEqual(editQ.status, 200);
    assert.strictEqual(editQ.json.question.text, '¿Pregunta editada CRUD?');

    const delQ = await httpRequest(port, 'DELETE', `/api/admin/questions/et1/${newQId}`, null, adminToken);
    assert.strictEqual(delQ.status, 200);
    ok('Panel Admin CRUD Preguntas (Agregar, Editar, Eliminar) funciona correctamente');

    server.close();
    console.log(`\n✅ TODAS LAS PRUEBAS PASARON EXITOSAMENTE (${passed}/${passed})\n`);
  } finally {
    // Restore clean data files
    fs.writeFileSync(path.join(dataDir, 'submissions.json'), backupSubs, 'utf8');
    fs.writeFileSync(path.join(dataDir, 'questions.json'), backupQuestions, 'utf8');
    try { server.close(); } catch (_) {}
  }
}

runTests().catch((err) => {
  console.error('\n❌ FALLÓ UNA PRUEBA:', err);
  process.exit(1);
});
