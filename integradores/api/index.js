const crypto = require('crypto');
const store = require('../lib/store');
const auth = require('../lib/auth');
const PSeIntEngine = require('../lib/pseint-evaluator');
const GestionLabEngine = require('../lib/gestion-evaluator');

function stripAccents(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') {
      return resolve(req.body);
    }
    if (typeof req.body === 'string') {
      try {
        return resolve(JSON.parse(req.body || '{}'));
      } catch {
        return resolve({});
      }
    }
    let data = '';
    let size = 0;
    const MAX_BODY = 2 * 1024 * 1024; // 2 MB
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Payload demasiado grande'));
        req.destroy();
        return;
      }
      data += chunk;
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('JSON inválido en el cuerpo de la petición'));
      }
    });
    req.on('error', reject);
  });
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.socket?.remoteAddress || 'local';
}

function sanitizeText(str, maxLen = 4000) {
  return String(str ?? '').trim().slice(0, maxLen);
}

function shuffleCrypto(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function selectRandomTheoryQuestions(pool, targetCount = 20) {
  if (!Array.isArray(pool) || pool.length <= targetCount) {
    return shuffleCrypto(pool || []);
  }
  const singles = shuffleCrypto(pool.filter((q) => q.type === 'single'));
  const multiples = shuffleCrypto(pool.filter((q) => q.type === 'multiple'));
  const opens = shuffleCrypto(pool.filter((q) => q.type === 'open'));

  const desiredOpen = Math.min(opens.length, 4);
  const desiredMulti = Math.min(multiples.length, 6);
  const desiredSingle = Math.min(singles.length, targetCount - desiredOpen - desiredMulti);

  const chosen = [
    ...singles.slice(0, desiredSingle),
    ...multiples.slice(0, desiredMulti),
    ...opens.slice(0, desiredOpen)
  ];

  // Fill remainder randomly if any bucket was short
  if (chosen.length < targetCount) {
    const chosenIds = new Set(chosen.map((q) => q.id));
    const remaining = shuffleCrypto(pool.filter((q) => !chosenIds.has(q.id)));
    chosen.push(...remaining.slice(0, targetCount - chosen.length));
  }

  return shuffleCrypto(chosen);
}

function evaluateOpenCriticalThinking(q, rawAnswer) {
  const maxPts = Number(q.points || 2.5);
  const text = sanitizeText(rawAnswer, 5000);
  if (!text) {
    return { earned: 0, status: 'unanswered', feedback: 'Sin respuesta.' };
  }

  const norm = stripAccents(text).toLowerCase();
  const words = norm.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const wordCount = words.length;

  // Argumentative / critical-thinking connectors
  const reasoningMarkers = [
    'porque', 'ya que', 'permite', 'sirve para', 'sirve', 'consiste', 'significa',
    'ejemplo', 'por ejemplo', 'diferencia', 'mientras que', 'en cambio', 'ayuda',
    'evita', 'garantiza', 'utiliza', 'necesita', 'mediante', 'para que', 'es decir',
    'cuando', 'entonces', 'siempre', 'permite que', 'funciona', 'objetivo'
  ];
  const hasReasoning = reasoningMarkers.some((m) => norm.includes(m));

  // Evaluate semantic concept groups (rewards synonyms & own-words technical understanding)
  const groups = Array.isArray(q.conceptGroups) && q.conceptGroups.length > 0 ? q.conceptGroups : null;
  let conceptRatio = 0;
  let matchedGroups = 0;

  if (groups) {
    for (const grp of groups) {
      const hit = grp.some((term) => norm.includes(stripAccents(term).toLowerCase()));
      if (hit) matchedGroups++;
    }
    conceptRatio = matchedGroups / groups.length;
  } else {
    const kws = Array.isArray(q.keywords) ? q.keywords : [];
    let kwHits = 0;
    for (const kw of kws) {
      if (norm.includes(stripAccents(kw).toLowerCase())) kwHits++;
    }
    const target = Math.max(1, Math.min(3, kws.length));
    conceptRatio = Math.min(1, kwHits / target);
    matchedGroups = kwHits;
  }

  // Critical thinking & technical approximation scoring:
  // If student covers most concepts OR explains coherently with reasoning approaching the definition -> VALID!
  let finalRatio = 0;
  let status = 'auto-low';
  let feedback = '';

  if (conceptRatio >= 0.65 && wordCount >= 8) {
    finalRatio = 1; // Full credit: valid answer demonstrating technical understanding!
    status = 'correct';
    feedback = 'Válida — Argumentación sólida y acercamiento técnico demostrado (pensamiento crítico).';
  } else if (conceptRatio >= 0.5 && (hasReasoning || wordCount >= 12)) {
    finalRatio = 0.9;
    status = 'correct';
    feedback = 'Válida — Buen criterio y aproximación a la definición técnica.';
  } else if (conceptRatio >= 0.33 && wordCount >= 6) {
    finalRatio = hasReasoning ? 0.75 : 0.6;
    status = 'partial';
    feedback = 'Acercamiento conceptual parcial válido; puede completarse con mayor detalle técnico.';
  } else if (wordCount >= 14 && hasReasoning && matchedGroups >= 1) {
    finalRatio = 0.6;
    status = 'partial';
    feedback = 'Argumentación con pensamiento crítico detectada; revisable por el docente.';
  } else if (matchedGroups >= 1) {
    finalRatio = 0.4;
    status = 'partial';
    feedback = 'Respuesta breve con idea relacionada; revisable por el docente.';
  } else {
    finalRatio = 0;
    status = 'incorrect';
    feedback = 'No se identificaron argumentos alineados a la consigna (revisable por el docente).';
  }

  const earned = Math.round(maxPts * finalRatio * 100) / 100;
  return { earned, status, feedback };
}

function gradeTheory(questions, answers, theoryWeight = 50, optionOrders = null) {
  const safeAnswers = answers && typeof answers === 'object' ? answers : {};
  const totalRawPoints = questions.reduce((acc, q) => acc + Number(q.points || 2.5), 0) || 1;
  let earnedRaw = 0;
  let correctCount = 0;
  let openPendingReview = 0;
  const breakdown = [];

  for (const q of questions) {
    const maxPts = Number(q.points || 2.5);
    const ans = safeAnswers[q.id];
    const order = optionOrders && Array.isArray(optionOrders[q.id]) ? optionOrders[q.id] : null;
    // Helper to map student's displayed option index back to original index
    const mapToOriginal = (dispIdx) => (order && order[dispIdx] !== undefined ? order[dispIdx] : dispIdx);

    let earned = 0;
    let status = 'incorrect';
    let feedback = '';

    if (q.type === 'single') {
      const correctIdx = Array.isArray(q.correctAnswers) ? Number(q.correctAnswers[0]) : 0;
      const selected = ans !== undefined && ans !== null && ans !== '' ? mapToOriginal(Number(ans)) : null;
      if (selected !== null && selected === correctIdx) {
        earned = maxPts;
        status = 'correct';
        correctCount++;
      } else if (selected === null) {
        status = 'unanswered';
      }
    } else if (q.type === 'multiple') {
      const correctSet = new Set((q.correctAnswers || []).map(Number));
      const selectedArr = Array.isArray(ans) ? [...new Set(ans.map((v) => mapToOriginal(Number(v))))] : [];
      if (selectedArr.length === 0) {
        status = 'unanswered';
      } else {
        let hits = 0;
        let wrongs = 0;
        for (const s of selectedArr) {
          if (correctSet.has(s)) hits++;
          else wrongs++;
        }
        const ratio = Math.max(0, (hits - wrongs * 0.5) / Math.max(1, correctSet.size));
        earned = Math.round(maxPts * ratio * 100) / 100;
        if (hits === correctSet.size && wrongs === 0) {
          status = 'correct';
          correctCount++;
        } else if (earned > 0) {
          status = 'partial';
        }
      }
    } else if (q.type === 'open') {
      openPendingReview++;
      const openEval = evaluateOpenCriticalThinking(q, ans);
      earned = openEval.earned;
      status = openEval.status;
      feedback = openEval.feedback;
      if (status === 'correct') correctCount++;
    }

    earnedRaw += earned;
    breakdown.push({
      questionId: q.id,
      topic: q.topic,
      type: q.type,
      text: q.text,
      answer: ans ?? null,
      earned,
      maxPts,
      status,
      feedback
    });
  }

  const percentage = Math.min(theoryWeight, Math.round((earnedRaw / totalRawPoints) * theoryWeight * 100) / 100);
  return {
    percentage,
    maxPercentage: theoryWeight,
    earnedRaw: Math.round(earnedRaw * 100) / 100,
    totalRawPoints: Math.round(totalRawPoints * 100) / 100,
    correctCount,
    totalQuestions: questions.length,
    openPendingReview,
    breakdown
  };
}

function gradePractice(subject, practiceExercises, practiceAnswers, practiceWeight = 50) {
  const safeAnswers = practiceAnswers && typeof practiceAnswers === 'object' ? practiceAnswers : {};
  const exercises = Array.isArray(practiceExercises) ? practiceExercises : [];
  const totalWeight = exercises.reduce((acc, ex) => acc + Number(ex.weight || 50), 0) || practiceWeight;

  if (subject.practiceType === 'gestion-diagram' || subject.practiceType === 'gestion-sql') {
    const res = GestionLabEngine.gradeGestionPractice(safeAnswers, exercises);
    const scaled = Math.min(practiceWeight, Math.round((res.totalScore / totalWeight) * practiceWeight * 100) / 100);
    return {
      percentage: scaled,
      maxPercentage: practiceWeight,
      details: res.details.map((d) => ({
        ...d,
        diagramData: safeAnswers[d.exerciseId] || null
      }))
    };
  }

  // PSeInt flexible logical evaluation
  const details = [];
  let sumScore = 0;
  for (const ex of exercises) {
    const studentCode = typeof safeAnswers[ex.id] === 'string' ? safeAnswers[ex.id] : '';
    const graded = PSeIntEngine.gradeExercise(studentCode, ex);
    sumScore += graded.score;
    details.push({
      ...graded,
      code: studentCode
    });
  }

  const scaled = Math.min(practiceWeight, Math.round((sumScore / totalWeight) * practiceWeight * 100) / 100);
  return {
    percentage: scaled,
    maxPercentage: practiceWeight,
    details
  };
}

function computeFinalOutcome(theoryPct, practicePct, invalidated, passingPercentage = 60) {
  if (invalidated) {
    return {
      totalPercentage: 0,
      finalGrade: 0,
      gradeLabel: 'INVALIDADO',
      status: 'INVALIDADO'
    };
  }
  const totalPercentage = Math.min(100, Math.max(0, Math.round((Number(theoryPct || 0) + Number(practicePct || 0)) * 100) / 100));
  const finalGrade = Math.min(10, Math.max(0, Math.round((totalPercentage / 10) * 100) / 100));
  const passed = totalPercentage >= Number(passingPercentage || 60);
  let gradeLabel = passed ? 'APROBADO' : 'DESAPROBADO';
  if (finalGrade >= 9.5) gradeLabel = 'SOBRESALIENTE (DIEZ)';
  else if (finalGrade >= 8) gradeLabel = 'MUY BUENO - APROBADO';
  else if (passed) gradeLabel = 'APROBADO';

  return {
    totalPercentage,
    finalGrade,
    gradeLabel,
    status: passed ? 'APROBADO' : 'DESAPROBADO'
  };
}

function generateVerificationCode(id) {
  const hash = crypto.createHash('sha256').update(`${id}:${Date.now()}:${Math.random()}`).digest('hex').slice(0, 8).toUpperCase();
  return `CEN406-${hash.slice(0, 4)}-${hash.slice(4, 8)}`;
}

function requireAdmin(req, res) {
  const token = auth.extractBearerToken(req);
  const payload = auth.verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    sendJson(res, 401, { error: 'Acceso no autorizado. Inicia sesión como administrador.' });
    return null;
  }
  return payload;
}

function stripSensitiveQuestionFields(q) {
  const clone = { ...q };
  delete clone.correctAnswers;
  delete clone.keywords;
  delete clone.conceptGroups;
  delete clone.rubric;
  return clone;
}

function stripSensitivePracticeFields(p) {
  const clone = { ...p };
  delete clone.solutionHint;
  delete clone.expected;
  if (Array.isArray(clone.tasks)) {
    clone.tasks = clone.tasks.map((t) => {
      const tc = { ...t };
      delete tc.solution;
      return tc;
    });
  }
  if (Array.isArray(clone.items)) {
    clone.items = clone.items.map((it) => {
      const ic = { ...it };
      delete ic.correct;
      return ic;
    });
  }
  delete clone.caseKeywords;
  return clone;
}

async function handler(req, res) {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';
    const method = (req.method || 'GET').toUpperCase();

    // CORS / Preflight safe handling
    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    // Health check
    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'CEN406 Integradores API',
        persistence: store.getPersistenceMode(),
        timestamp: new Date().toISOString()
      });
    }

    // Bootstrap public data
    if (method === 'GET' && pathname === '/api/bootstrap') {
      const config = store.readJson('config.json');
      const subjects = store.readJson('subjects.json');
      const questions = store.readJson('questions.json');
      const safeConfig = {
        institution: config.institution,
        teacher: config.teacher,
        exam: config.exam,
        security: config.security
      };
      const publicSubjects = subjects.map((s) => ({
        ...s,
        requiresCode: Boolean(s.accessCode && s.accessCode.trim()),
        accessCode: undefined,
        theoryCount: Math.min(Number(s.theoryQuestionsCount || 20), (questions.theory?.[s.id] || []).length),
        theoryPoolCount: (questions.theory?.[s.id] || []).length,
        practiceCount: Number(s.practiceExercisesCount || 1),
        practicePoolCount: (questions.practice?.[s.id] || []).length
      }));
      return sendJson(res, 200, {
        config: safeConfig,
        subjects: publicSubjects,
        persistence: store.getPersistenceMode()
      });
    }

    // Start exam
    if (method === 'POST' && pathname === '/api/exam/start') {
      const body = await readBody(req);
      const subjectId = sanitizeText(body.subjectId, 40);
      const fullName = sanitizeText(body.fullName, 120);
      const year = sanitizeText(body.year, 40);
      const division = sanitizeText(body.division, 20);
      const accessCode = sanitizeText(body.accessCode, 60);

      if (!subjectId || !fullName || !year || !division) {
        return sendJson(res, 400, { error: 'Debes completar Apellido y Nombre, Año, División y Asignatura.' });
      }

      const subjects = store.readJson('subjects.json');
      const subject = subjects.find((s) => s.id === subjectId);
      if (!subject) return sendJson(res, 404, { error: 'Asignatura no encontrada.' });
      if (subject.enabled === false) {
        return sendJson(res, 403, { error: 'Esta evaluación se encuentra temporalmente deshabilitada por el docente.' });
      }
      if (subject.accessCode && subject.accessCode.trim() !== '' && subject.accessCode.trim() !== accessCode) {
        return sendJson(res, 403, { error: 'Código de acceso de la asignatura incorrecto.' });
      }

      const config = store.readJson('config.json');
      const questionsDb = store.readJson('questions.json');
      const fullTheoryPool = questionsDb.theory?.[subjectId] || [];
      const fullPracticePool = questionsDb.practice?.[subjectId] || [];

      // Select 20 completely random theory questions + shuffle their options per student!
      const targetTheoryCount = Math.min(Number(subject.theoryQuestionsCount || 20), fullTheoryPool.length);
      const pickedTheory = selectRandomTheoryQuestions(fullTheoryPool, targetTheoryCount);
      const assignedQuestionIds = pickedTheory.map((q) => q.id);
      const optionOrders = {};

      const theoryQuestions = pickedTheory.map((q) => {
        const clean = stripSensitiveQuestionFields(q);
        if ((clean.type === 'single' || clean.type === 'multiple') && Array.isArray(clean.options) && clean.options.length > 1) {
          const indices = clean.options.map((_, i) => i);
          const shuffled = shuffleCrypto(indices);
          optionOrders[q.id] = shuffled;
          clean.options = shuffled.map((origIdx) => clean.options[origIdx]);
        }
        return clean;
      });

      // Select 1 single RANDOM practical exercise (worth 50%) so students don't get the same one!
      let pickedPractice = [];
      if (fullPracticePool.length > 0) {
        const randomPracticeIdx = crypto.randomInt(0, fullPracticePool.length);
        pickedPractice = [fullPracticePool[randomPracticeIdx]];
      }
      const assignedPracticeIds = pickedPractice.map((p) => p.id);
      const practiceExercises = pickedPractice.map(stripSensitivePracticeFields);

      const sessionId = `EX-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const startedAt = new Date().toISOString();
      const durationMinutes = Number(subject.durationMinutes || config.exam?.durationMinutes || 70);

      const sessionToken = auth.signToken(
        {
          role: 'student',
          sessionId,
          subjectId,
          fullName,
          year,
          division,
          startedAt,
          assignedQuestionIds,
          optionOrders,
          assignedPracticeIds
        },
        (durationMinutes + 30) * 60
      );

      return sendJson(res, 200, {
        sessionId,
        sessionToken,
        startedAt,
        durationMinutes,
        awayTimeoutSeconds: Number(config.security?.strictAwayTimeoutSeconds || config.exam?.awayTimeoutSeconds || 60),
        subject: {
          ...subject,
          accessCode: undefined
        },
        theoryQuestions,
        practiceExercises
      });
    }

    // Submit exam
    if (method === 'POST' && pathname === '/api/exam/submit') {
      const body = await readBody(req);
      const config = store.readJson('config.json');
      const subjects = store.readJson('subjects.json');
      const questionsDb = store.readJson('questions.json');

      const sessionPayload = auth.verifyToken(body.sessionToken);
      const subjectId = sanitizeText(sessionPayload?.subjectId || body.subjectId, 40);
      const fullName = sanitizeText(sessionPayload?.fullName || body.student?.fullName, 120);
      const year = sanitizeText(sessionPayload?.year || body.student?.year, 40);
      const division = sanitizeText(sessionPayload?.division || body.student?.division, 20);
      const startedAt = sessionPayload?.startedAt || body.startedAt || new Date().toISOString();

      const subject = subjects.find((s) => s.id === subjectId);
      if (!subject) return sendJson(res, 404, { error: 'Asignatura inválida.' });
      if (!fullName || !year || !division) {
        return sendJson(res, 400, { error: 'Faltan datos obligatorios del estudiante.' });
      }

      const allTheory = questionsDb.theory?.[subjectId] || [];
      const allPractice = questionsDb.practice?.[subjectId] || [];

      // Grade the EXACT randomized theory questions & practice exercise assigned to this student's session!
      const assignedQIds = Array.isArray(sessionPayload?.assignedQuestionIds) ? sessionPayload.assignedQuestionIds : null;
      const theoryQuestions = assignedQIds
        ? assignedQIds.map((id) => allTheory.find((q) => q.id === id)).filter(Boolean)
        : allTheory.slice(0, Number(subject.theoryQuestionsCount || 20));

      const assignedPIds = Array.isArray(sessionPayload?.assignedPracticeIds) ? sessionPayload.assignedPracticeIds : null;
      const practiceExercises = assignedPIds
        ? assignedPIds.map((id) => allPractice.find((p) => p.id === id)).filter(Boolean)
        : allPractice.slice(0, 1);

      const theoryWeight = Number(subject.theoryWeight || config.exam?.theoryWeight || 50);
      const practiceWeight = Number(subject.practiceWeight || config.exam?.practiceWeight || 50);
      const passingPercentage = Number(config.exam?.passingPercentage || 60);

      const security = body.security && typeof body.security === 'object' ? body.security : {};
      const awayEvents = Array.isArray(security.awayEvents) ? security.awayEvents.slice(0, 100) : [];
      const maxAwaySeconds = awayEvents.reduce((m, ev) => Math.max(m, Number(ev.durationSeconds || 0)), 0);
      const limitSeconds = Number(config.security?.strictAwayTimeoutSeconds || 60);
      const invalidated = Boolean(security.invalidated) || maxAwaySeconds >= limitSeconds;
      const invalidReason = invalidated
        ? sanitizeText(security.invalidReason || `Superó el límite de ${limitSeconds} segundos fuera de la pestaña/ventana de evaluación.`, 300)
        : '';

      const theoryEval = gradeTheory(theoryQuestions, body.theoryAnswers, theoryWeight, sessionPayload?.optionOrders || null);
      const practiceEval = gradePractice(subject, practiceExercises, body.practiceAnswers, practiceWeight);
      const outcome = computeFinalOutcome(theoryEval.percentage, practiceEval.percentage, invalidated, passingPercentage);

      const submittedAt = new Date().toISOString();
      const elapsedSeconds = Math.max(
        1,
        Math.round((new Date(submittedAt).getTime() - new Date(startedAt).getTime()) / 1000)
      );

      const id = `SUB-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const submission = {
        id,
        verificationCode: generateVerificationCode(id),
        sessionId: sessionPayload?.sessionId || body.sessionId || id,
        subjectId: subject.id,
        subjectName: subject.name,
        subjectCode: subject.code,
        practiceType: subject.practiceType,
        student: { fullName, year, division },
        startedAt,
        submittedAt,
        elapsedSeconds,
        autoSubmittedByTimeout: Boolean(body.autoSubmittedByTimeout),
        theory: theoryEval,
        practice: {
          ...practiceEval,
          rawAnswers: body.practiceAnswers || {}
        },
        security: {
          invalidated,
          invalidReason,
          awayCount: awayEvents.length,
          maxAwaySeconds,
          copyAttempts: Number(security.copyAttempts || 0),
          awayEvents
        },
        totalPercentage: outcome.totalPercentage,
        finalGrade: outcome.finalGrade,
        gradeLabel: outcome.gradeLabel,
        status: outcome.status,
        teacherReviewed: false,
        teacherNotes: ''
      };

      const submissions = store.readJson('submissions.json');
      submissions.unshift(submission);
      store.writeJson('submissions.json', submissions);

      return sendJson(res, 201, { submission });
    }

    // Execute PSeInt code (utility endpoint)
    if (method === 'POST' && pathname === '/api/pseint/run') {
      const body = await readBody(req);
      const code = String(body.code || '');
      const inputs = Array.isArray(body.inputs) ? body.inputs : [];
      const result = PSeIntEngine.run(code, inputs);
      return sendJson(res, 200, result);
    }

    // Admin Login
    if (method === 'POST' && pathname === '/api/admin/login') {
      const ip = getClientIp(req);
      const rl = auth.checkRateLimit(ip);
      if (!rl.allowed) {
        return sendJson(res, 429, {
          error: `Demasiados intentos fallidos. Intenta nuevamente en ${rl.retryAfterSeconds} segundos.`
        });
      }
      const body = await readBody(req);
      const config = store.readJson('config.json');
      const ok = auth.verifyAdminCredentials(body.username, body.password, config);
      if (!ok) {
        auth.recordFailedLogin(ip);
        return sendJson(res, 401, { error: 'Usuario o contraseña incorrectos.' });
      }
      auth.clearLoginAttempts(ip);
      const token = auth.signToken({ role: 'admin', username: sanitizeText(body.username, 50) }, 8 * 3600);
      return sendJson(res, 200, {
        token,
        user: {
          username: sanitizeText(body.username, 50),
          name: config.teacher?.name || 'Guardia Sebastián Nicolás',
          title: config.teacher?.title || 'Técnico Superior en Sistemas y Redes Informáticas'
        }
      });
    }

    // ==================== ADMIN PROTECTED ROUTES ====================
    if (pathname.startsWith('/api/admin/')) {
      const admin = requireAdmin(req, res);
      if (!admin) return;

      // Dashboard complete state
      if (method === 'GET' && pathname === '/api/admin/dashboard') {
        const config = store.readJson('config.json');
        const subjects = store.readJson('subjects.json');
        const questions = store.readJson('questions.json');
        const submissions = store.readJson('submissions.json');

        const total = submissions.length;
        const approved = submissions.filter((s) => s.status === 'APROBADO').length;
        const failed = submissions.filter((s) => s.status === 'DESAPROBADO').length;
        const invalidated = submissions.filter((s) => s.status === 'INVALIDADO').length;
        const avgGrade = total > 0
          ? Math.round((submissions.reduce((a, b) => a + Number(b.finalGrade || 0), 0) / total) * 100) / 100
          : 0;

        const safeConfig = {
          ...config,
          admin: { username: config.admin?.username || auth.DEFAULT_ADMIN_USER }
        };

        return sendJson(res, 200, {
          persistence: store.getPersistenceMode(),
          stats: { total, approved, failed, invalidated, avgGrade },
          config: safeConfig,
          subjects,
          questions,
          submissions
        });
      }

      // Submissions list
      if (method === 'GET' && pathname === '/api/admin/submissions') {
        return sendJson(res, 200, { submissions: store.readJson('submissions.json') });
      }

      // Add manual submission
      if (method === 'POST' && pathname === '/api/admin/submissions') {
        const body = await readBody(req);
        const subjects = store.readJson('subjects.json');
        const config = store.readJson('config.json');
        const subject = subjects.find((s) => s.id === body.subjectId);
        if (!subject) return sendJson(res, 400, { error: 'Asignatura inválida.' });

        const fullName = sanitizeText(body.fullName || body.student?.fullName, 120);
        const year = sanitizeText(body.year || body.student?.year, 40);
        const division = sanitizeText(body.division || body.student?.division, 20);
        if (!fullName || !year || !division) {
          return sendJson(res, 400, { error: 'Completa Apellido y Nombre, Año y División.' });
        }

        const theoryPct = Math.min(50, Math.max(0, Number(body.theoryPercentage || 0)));
        const practicePct = Math.min(50, Math.max(0, Number(body.practicePercentage || 0)));
        const invalidated = Boolean(body.invalidated);
        const outcome = computeFinalOutcome(theoryPct, practicePct, invalidated, config.exam?.passingPercentage || 60);

        const id = `SUB-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const nowIso = new Date().toISOString();
        const submission = {
          id,
          verificationCode: generateVerificationCode(id),
          sessionId: id,
          subjectId: subject.id,
          subjectName: subject.name,
          subjectCode: subject.code,
          practiceType: subject.practiceType,
          student: { fullName, year, division },
          startedAt: nowIso,
          submittedAt: nowIso,
          elapsedSeconds: Number(body.elapsedSeconds || 0),
          autoSubmittedByTimeout: false,
          theory: {
            percentage: theoryPct,
            maxPercentage: 50,
            earnedRaw: theoryPct,
            totalRawPoints: 50,
            correctCount: 0,
            totalQuestions: 0,
            openPendingReview: 0,
            breakdown: []
          },
          practice: {
            percentage: practicePct,
            maxPercentage: 50,
            details: [],
            rawAnswers: {}
          },
          security: {
            invalidated,
            invalidReason: invalidated ? sanitizeText(body.invalidReason || 'Invalidado manualmente por el docente.', 300) : '',
            awayCount: 0,
            maxAwaySeconds: 0,
            copyAttempts: 0,
            awayEvents: []
          },
          totalPercentage: outcome.totalPercentage,
          finalGrade: outcome.finalGrade,
          gradeLabel: outcome.gradeLabel,
          status: outcome.status,
          teacherReviewed: true,
          teacherNotes: sanitizeText(body.teacherNotes || 'Registro ingresado manualmente por el docente.', 2000)
        };

        const submissions = store.readJson('submissions.json');
        submissions.unshift(submission);
        store.writeJson('submissions.json', submissions);
        return sendJson(res, 201, { submission });
      }

      // Edit / Grade submission
      const subMatch = pathname.match(/^\/api\/admin\/submissions\/([^/]+)$/);
      if (subMatch) {
        const subId = decodeURIComponent(subMatch[1]);
        const submissions = store.readJson('submissions.json');
        const idx = submissions.findIndex((s) => s.id === subId);
        if (idx === -1) return sendJson(res, 404, { error: 'Examen no encontrado.' });

        if (method === 'DELETE') {
          const [deleted] = submissions.splice(idx, 1);
          store.writeJson('submissions.json', submissions);
          return sendJson(res, 200, { ok: true, deletedId: deleted.id });
        }

        if (method === 'PUT') {
          const body = await readBody(req);
          const config = store.readJson('config.json');
          const sub = submissions[idx];

          if (body.student) {
            if (body.student.fullName) sub.student.fullName = sanitizeText(body.student.fullName, 120);
            if (body.student.year) sub.student.year = sanitizeText(body.student.year, 40);
            if (body.student.division) sub.student.division = sanitizeText(body.student.division, 20);
          }

          if (Array.isArray(body.theoryBreakdownUpdates) && Array.isArray(sub.theory?.breakdown)) {
            for (const upd of body.theoryBreakdownUpdates) {
              const item = sub.theory.breakdown.find((b) => b.questionId === upd.questionId);
              if (item) {
                item.earned = Math.min(item.maxPts, Math.max(0, Number(upd.earned || 0)));
                item.status = item.earned >= item.maxPts * 0.9 ? 'correct' : item.earned > 0 ? 'partial' : 'incorrect';
                if (upd.feedback !== undefined) item.feedback = sanitizeText(upd.feedback, 500);
              }
            }
            const earnedRaw = sub.theory.breakdown.reduce((a, b) => a + Number(b.earned || 0), 0);
            const totalRaw = sub.theory.breakdown.reduce((a, b) => a + Number(b.maxPts || 2.5), 0) || 1;
            const maxPct = Number(sub.theory.maxPercentage || 50);
            sub.theory.earnedRaw = Math.round(earnedRaw * 100) / 100;
            sub.theory.percentage = Math.min(maxPct, Math.round((earnedRaw / totalRaw) * maxPct * 100) / 100);
          }

          if (body.theoryPercentage !== undefined && body.theoryPercentage !== null && body.theoryPercentage !== '') {
            sub.theory.percentage = Math.min(50, Math.max(0, Math.round(Number(body.theoryPercentage) * 100) / 100));
          }
          if (body.practicePercentage !== undefined && body.practicePercentage !== null && body.practicePercentage !== '') {
            sub.practice.percentage = Math.min(50, Math.max(0, Math.round(Number(body.practicePercentage) * 100) / 100));
          }
          if (body.invalidated !== undefined) {
            sub.security.invalidated = Boolean(body.invalidated);
            if (body.invalidReason !== undefined) {
              sub.security.invalidReason = sanitizeText(body.invalidReason, 300);
            }
          }
          if (body.teacherNotes !== undefined) {
            sub.teacherNotes = sanitizeText(body.teacherNotes, 2000);
          }

          const outcome = computeFinalOutcome(
            sub.theory.percentage,
            sub.practice.percentage,
            sub.security.invalidated,
            config.exam?.passingPercentage || 60
          );
          sub.totalPercentage = outcome.totalPercentage;
          sub.finalGrade = outcome.finalGrade;
          sub.gradeLabel = outcome.gradeLabel;
          sub.status = outcome.status;
          sub.teacherReviewed = true;
          sub.reviewedAt = new Date().toISOString();

          submissions[idx] = sub;
          store.writeJson('submissions.json', submissions);
          return sendJson(res, 200, { submission: sub });
        }
      }

      // Questions CRUD: /api/admin/questions/:subjectId[/:questionId]
      const qMatch = pathname.match(/^\/api\/admin\/questions\/([^/]+)(?:\/([^/]+))?$/);
      if (qMatch) {
        const subjectId = decodeURIComponent(qMatch[1]);
        const questionId = qMatch[2] ? decodeURIComponent(qMatch[2]) : null;
        const questionsDb = store.readJson('questions.json');
        if (!questionsDb.theory[subjectId]) questionsDb.theory[subjectId] = [];
        const list = questionsDb.theory[subjectId];

        if (method === 'GET' && !questionId) {
          return sendJson(res, 200, {
            theory: list,
            practice: questionsDb.practice?.[subjectId] || []
          });
        }

        if (method === 'POST' && !questionId) {
          const body = await readBody(req);
          const newQ = {
            id: `${subjectId}-q-${Date.now()}`,
            topic: sanitizeText(body.topic || 'TEMA GENERAL', 160),
            type: ['single', 'multiple', 'open'].includes(body.type) ? body.type : 'single',
            points: Math.max(0.5, Number(body.points || 2.5)),
            text: sanitizeText(body.text, 1500),
            options: Array.isArray(body.options) ? body.options.map((o) => sanitizeText(o, 500)).filter(Boolean) : [],
            correctAnswers: Array.isArray(body.correctAnswers) ? body.correctAnswers.map(Number) : [0],
            keywords: Array.isArray(body.keywords) ? body.keywords.map((k) => sanitizeText(k, 80)).filter(Boolean) : [],
            rubric: sanitizeText(body.rubric || '', 800)
          };
          if (!newQ.text) return sendJson(res, 400, { error: 'El enunciado de la pregunta es obligatorio.' });
          list.push(newQ);
          store.writeJson('questions.json', questionsDb);
          return sendJson(res, 201, { question: newQ });
        }

        if (questionId) {
          const qIdx = list.findIndex((q) => q.id === questionId);
          if (qIdx === -1) return sendJson(res, 404, { error: 'Pregunta no encontrada.' });

          if (method === 'DELETE') {
            list.splice(qIdx, 1);
            store.writeJson('questions.json', questionsDb);
            return sendJson(res, 200, { ok: true, deletedId: questionId });
          }

          if (method === 'PUT') {
            const body = await readBody(req);
            const cur = list[qIdx];
            list[qIdx] = {
              ...cur,
              topic: body.topic !== undefined ? sanitizeText(body.topic, 160) : cur.topic,
              type: ['single', 'multiple', 'open'].includes(body.type) ? body.type : cur.type,
              points: body.points !== undefined ? Math.max(0.5, Number(body.points)) : cur.points,
              text: body.text !== undefined ? sanitizeText(body.text, 1500) : cur.text,
              options: Array.isArray(body.options) ? body.options.map((o) => sanitizeText(o, 500)).filter(Boolean) : cur.options,
              correctAnswers: Array.isArray(body.correctAnswers) ? body.correctAnswers.map(Number) : cur.correctAnswers,
              keywords: Array.isArray(body.keywords) ? body.keywords.map((k) => sanitizeText(k, 80)).filter(Boolean) : cur.keywords,
              rubric: body.rubric !== undefined ? sanitizeText(body.rubric, 800) : cur.rubric
            };
            store.writeJson('questions.json', questionsDb);
            return sendJson(res, 200, { question: list[qIdx] });
          }
        }
      }

      // Practice Exercises CRUD: /api/admin/practice/:subjectId[/:practiceId]
      const pMatch = pathname.match(/^\/api\/admin\/practice\/([^/]+)(?:\/([^/]+))?$/);
      if (pMatch) {
        const subjectId = decodeURIComponent(pMatch[1]);
        const practiceId = pMatch[2] ? decodeURIComponent(pMatch[2]) : null;
        const questionsDb = store.readJson('questions.json');
        if (!questionsDb.practice[subjectId]) questionsDb.practice[subjectId] = [];
        const list = questionsDb.practice[subjectId];

        if (method === 'POST' && !practiceId) {
          const body = await readBody(req);
          const newP = {
            id: `${subjectId}-p-${Date.now()}`,
            title: sanitizeText(body.title, 200),
            topic: sanitizeText(body.topic || 'PRÁCTICA', 200),
            weight: Math.max(1, Number(body.weight || 25)),
            prompt: sanitizeText(body.prompt, 4000),
            starterCode: String(body.starterCode || 'Algoritmo Practica\n    \nFinAlgoritmo'),
            requiredConstructs: Array.isArray(body.requiredConstructs) ? body.requiredConstructs : ['leer', 'escribir'],
            testCases: Array.isArray(body.testCases) ? body.testCases : [],
            solutionHint: String(body.solutionHint || '')
          };
          if (!newP.title || !newP.prompt) return sendJson(res, 400, { error: 'Título y consigna son obligatorios.' });
          list.push(newP);
          store.writeJson('questions.json', questionsDb);
          return sendJson(res, 201, { practice: newP });
        }

        if (practiceId) {
          const pIdx = list.findIndex((p) => p.id === practiceId);
          if (pIdx === -1) return sendJson(res, 404, { error: 'Ejercicio práctico no encontrado.' });

          if (method === 'DELETE') {
            list.splice(pIdx, 1);
            store.writeJson('questions.json', questionsDb);
            return sendJson(res, 200, { ok: true, deletedId: practiceId });
          }

          if (method === 'PUT') {
            const body = await readBody(req);
            const cur = list[pIdx];
            list[pIdx] = {
              ...cur,
              title: body.title !== undefined ? sanitizeText(body.title, 200) : cur.title,
              topic: body.topic !== undefined ? sanitizeText(body.topic, 200) : cur.topic,
              weight: body.weight !== undefined ? Math.max(1, Number(body.weight)) : cur.weight,
              prompt: body.prompt !== undefined ? sanitizeText(body.prompt, 4000) : cur.prompt,
              starterCode: body.starterCode !== undefined ? String(body.starterCode) : cur.starterCode,
              requiredConstructs: Array.isArray(body.requiredConstructs) ? body.requiredConstructs : cur.requiredConstructs,
              testCases: Array.isArray(body.testCases) ? body.testCases : cur.testCases,
              solutionHint: body.solutionHint !== undefined ? String(body.solutionHint) : cur.solutionHint
            };
            store.writeJson('questions.json', questionsDb);
            return sendJson(res, 200, { practice: list[pIdx] });
          }
        }
      }

      // Subject settings update
      const subjMatch = pathname.match(/^\/api\/admin\/subjects\/([^/]+)$/);
      if (subjMatch && method === 'PUT') {
        const subjectId = decodeURIComponent(subjMatch[1]);
        const subjects = store.readJson('subjects.json');
        const idx = subjects.findIndex((s) => s.id === subjectId);
        if (idx === -1) return sendJson(res, 404, { error: 'Asignatura no encontrada.' });
        const body = await readBody(req);
        const cur = subjects[idx];
        subjects[idx] = {
          ...cur,
          enabled: body.enabled !== undefined ? Boolean(body.enabled) : cur.enabled,
          accessCode: body.accessCode !== undefined ? sanitizeText(body.accessCode, 60) : cur.accessCode,
          durationMinutes: body.durationMinutes !== undefined ? Math.max(5, Math.min(240, Number(body.durationMinutes))) : cur.durationMinutes,
          description: body.description !== undefined ? sanitizeText(body.description, 600) : cur.description
        };
        store.writeJson('subjects.json', subjects);
        return sendJson(res, 200, { subject: subjects[idx] });
      }

      // Platform config update
      if (method === 'PUT' && pathname === '/api/admin/config') {
        const body = await readBody(req);
        const config = store.readJson('config.json');
        if (body.exam) {
          if (body.exam.durationMinutes) config.exam.durationMinutes = Math.max(5, Math.min(240, Number(body.exam.durationMinutes)));
          if (body.exam.passingPercentage) config.exam.passingPercentage = Math.max(1, Math.min(100, Number(body.exam.passingPercentage)));
          if (body.exam.awayTimeoutSeconds) {
            const sec = Math.max(10, Math.min(300, Number(body.exam.awayTimeoutSeconds)));
            config.exam.awayTimeoutSeconds = sec;
            config.security.strictAwayTimeoutSeconds = sec;
          }
        }
        if (body.newPassword && String(body.newPassword).length >= 6) {
          config.admin = config.admin || {};
          config.admin.passwordHash = auth.hashPassword(String(body.newPassword));
        }
        store.writeJson('config.json', config);
        return sendJson(res, 200, { ok: true, config: { ...config, admin: { username: config.admin?.username || auth.DEFAULT_ADMIN_USER } } });
      }
    }

    return sendJson(res, 404, { error: `Ruta API no encontrada: ${method} ${pathname}` });
  } catch (err) {
    console.error('[API ERROR]', err);
    return sendJson(res, 500, { error: err.message || 'Error interno del servidor' });
  }
}

module.exports = handler;
module.exports.gradeTheory = gradeTheory;
module.exports.gradePractice = gradePractice;
module.exports.computeFinalOutcome = computeFinalOutcome;
