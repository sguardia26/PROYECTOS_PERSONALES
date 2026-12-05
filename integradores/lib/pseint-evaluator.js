(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PSeIntEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function stripAccents(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function normalizeIdent(name) {
    return stripAccents(String(name || '').trim()).toLowerCase();
  }

  function stripInlineComment(line) {
    let inDouble = false;
    let inSingle = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (!inDouble && !inSingle && ch === '/' && line[i + 1] === '/') {
        return line.slice(0, i);
      }
    }
    return line;
  }

  // Expression Tokenizer
  function tokenizeExpr(expr) {
    const tokens = [];
    let i = 0;
    const len = expr.length;

    while (i < len) {
      const ch = expr[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      if (ch === '"' || ch === "'") {
        const quote = ch;
        let str = '';
        i++;
        while (i < len && expr[i] !== quote) {
          if (expr[i] === '\\' && i + 1 < len) {
            i++;
            str += expr[i];
          } else {
            str += expr[i];
          }
          i++;
        }
        if (i >= len) throw new Error('Cadena de texto sin comilla de cierre');
        i++;
        tokens.push({ type: 'STRING', value: str });
        continue;
      }

      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(expr[i + 1] || ''))) {
        let numStr = '';
        let dots = 0;
        while (i < len && (/[0-9]/.test(expr[i]) || (expr[i] === '.' && dots === 0))) {
          if (expr[i] === '.') dots++;
          numStr += expr[i++];
        }
        tokens.push({ type: 'NUMBER', value: parseFloat(numStr) });
        continue;
      }

      const two = expr.slice(i, i + 2);
      if (['<=', '>=', '<>', '!=', '==', '<-', '&&', '||'].includes(two)) {
        tokens.push({ type: 'OP', value: two });
        i += 2;
        continue;
      }

      if ('+-*/^%<>=()[]{},:&|~'.includes(ch)) {
        if ('()[]{},'.includes(ch)) {
          tokens.push({ type: 'PUNCT', value: ch });
        } else {
          tokens.push({ type: 'OP', value: ch });
        }
        i++;
        continue;
      }

      if (/[A-Za-zÁÉÍÓÚáéíóúÑñ_]/.test(ch)) {
        let id = '';
        while (i < len && /[A-Za-zÁÉÍÓÚáéíóúÑñ0-9_]/.test(expr[i])) {
          id += expr[i++];
        }
        const norm = normalizeIdent(id);
        if (norm === 'verdadero' || norm === 'true') {
          tokens.push({ type: 'BOOL', value: true });
        } else if (norm === 'falso' || norm === 'false') {
          tokens.push({ type: 'BOOL', value: false });
        } else if (norm === 'mod') {
          tokens.push({ type: 'OP', value: 'MOD' });
        } else if (norm === 'y' || norm === 'and') {
          tokens.push({ type: 'OP', value: 'Y' });
        } else if (norm === 'o' || norm === 'or') {
          tokens.push({ type: 'OP', value: 'O' });
        } else if (norm === 'no' || norm === 'not') {
          tokens.push({ type: 'OP', value: 'NO' });
        } else {
          tokens.push({ type: 'IDENT', value: id, norm });
        }
        continue;
      }

      throw new Error(`Símbolo no reconocido en expresión: '${ch}'`);
    }

    tokens.push({ type: 'EOF', value: null });
    return tokens;
  }

  // Split comma-separated expressions respecting parentheses, brackets and quotes
  function splitTopLevelCommas(str) {
    const parts = [];
    let current = '';
    let depthParen = 0;
    let depthBracket = 0;
    let inDouble = false;
    let inSingle = false;

    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (!inDouble && !inSingle) {
        if (ch === '(') depthParen++;
        else if (ch === ')') depthParen--;
        else if (ch === '[') depthBracket++;
        else if (ch === ']') depthBracket--;
        else if (ch === ',' && depthParen === 0 && depthBracket === 0) {
          parts.push(current.trim());
          current = '';
          continue;
        }
      }
      current += ch;
    }
    if (current.trim().length > 0) parts.push(current.trim());
    return parts;
  }

  function findAssignmentOutsideQuotes(line) {
    let inDouble = false;
    let inSingle = false;
    let depthParen = 0;
    let depthBracket = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (!inDouble && !inSingle) {
        if (ch === '(') depthParen++;
        else if (ch === ')') depthParen--;
        else if (ch === '[') depthBracket++;
        else if (ch === ']') depthBracket--;
        else if (depthParen === 0 && depthBracket === 0) {
          if (ch === '<' && line[i + 1] === '-') {
            return { index: i, opLen: 2 };
          }
        }
      }
    }
    // Check single '=' assignment only if not <=, >=, ==, !=, <>
    inDouble = false;
    inSingle = false;
    depthParen = 0;
    depthBracket = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (!inDouble && !inSingle) {
        if (ch === '(') depthParen++;
        else if (ch === ')') depthParen--;
        else if (ch === '[') depthBracket++;
        else if (ch === ']') depthBracket--;
        else if (depthParen === 0 && depthBracket === 0 && ch === '=') {
          const prev = line[i - 1] || '';
          const next = line[i + 1] || '';
          if (!'<>=!'.includes(prev) && next !== '=') {
            return { index: i, opLen: 1 };
          }
        }
      }
    }
    return null;
  }

  function parseProgram(source) {
    const rawLines = String(source || '').replace(/\r\n/g, '\n').split('\n');
    const lines = [];
    for (let idx = 0; idx < rawLines.length; idx++) {
      let cleaned = stripInlineComment(rawLines[idx]).trim();
      if (!cleaned) continue;
      if (cleaned.endsWith(';')) cleaned = cleaned.slice(0, -1).trim();
      if (!cleaned) continue;
      lines.push({ num: idx + 1, text: cleaned, norm: stripAccents(cleaned).toLowerCase() });
    }

    const functions = {};
    let mainBlock = null;
    let mainName = 'SinTitulo';
    let pos = 0;

    function parseStatements(stopCheck) {
      const stmts = [];
      while (pos < lines.length) {
        const line = lines[pos];
        if (stopCheck && stopCheck(line)) break;
        stmts.push(parseStatement());
      }
      return stmts;
    }

    function parseStatement() {
      const line = lines[pos];
      const text = line.text;
      const norm = line.norm;

      // Definir ... Como ...
      if (/^definir\s+/i.test(norm)) {
        const m = text.match(/^definir\s+(.+?)\s+como\s+([A-Za-zÁÉÍÓÚáéíóúÑñ]+)/i);
        if (!m) throw new Error(`Línea ${line.num}: Sintaxis inválida en Definir. Usa: Definir var Como Entero|Real|Caracter|Logico`);
        const vars = m[1].split(',').map((v) => v.trim()).filter(Boolean);
        const dataType = normalizeIdent(m[2]);
        pos++;
        return { type: 'DEFINIR', line: line.num, vars, dataType };
      }

      // Dimension arr[n] o Dimension mat[f,c]
      if (/^dimension\s+/i.test(norm)) {
        const rest = text.replace(/^dimensi[oó]n\s+/i, '').trim();
        const decls = [];
        const regex = /([A-Za-zÁÉÍÓÚáéíóúÑñ_][A-Za-zÁÉÍÓÚáéíóúÑñ0-9_]*)\s*[\[\(]([^\]\)]+)[\]\)]/g;
        let match;
        while ((match = regex.exec(rest)) !== null) {
          const name = match[1].trim();
          const dims = splitTopLevelCommas(match[2]);
          decls.push({ name, dims });
        }
        if (decls.length === 0) {
          throw new Error(`Línea ${line.num}: Sintaxis inválida en Dimension. Ejemplo: Dimension vector[5]`);
        }
        pos++;
        return { type: 'DIMENSION', line: line.num, decls };
      }

      // Escribir / Imprimir / Mostrar
      if (/^(escribir|imprimir|mostrar)\b/i.test(norm)) {
        let rest = text.replace(/^(escribir|imprimir|mostrar)\b/i, '').trim();
        let noNewline = false;
        if (/^sin\s+saltar\b/i.test(stripAccents(rest))) {
          noNewline = true;
          rest = rest.replace(/^sin\s+saltar\b/i, '').trim();
        } else if (/\bsin\s+saltar$/i.test(stripAccents(rest))) {
          noNewline = true;
          rest = rest.replace(/\bsin\s+saltar$/i, '').trim();
        }
        const exprs = rest ? splitTopLevelCommas(rest) : ['""'];
        pos++;
        return { type: 'ESCRIBIR', line: line.num, exprs, noNewline };
      }

      // Leer
      if (/^leer\s+/i.test(norm)) {
        const rest = text.replace(/^leer\s+/i, '').trim();
        const targets = splitTopLevelCommas(rest);
        if (targets.length === 0) throw new Error(`Línea ${line.num}: Falta especificar la variable en Leer`);
        pos++;
        return { type: 'LEER', line: line.num, targets };
      }

      // Si ... Entonces
      if (/^si\s+/i.test(norm) && !/^sino\b/i.test(norm)) {
        const m = text.match(/^si\s+(.+?)\s+entonces$/i);
        if (!m) throw new Error(`Línea ${line.num}: Falta 'Entonces' en la estructura Si`);
        const condition = m[1].trim();
        const startLine = line.num;
        pos++;

        const thenBranch = parseStatements((l) => /^sino\b/i.test(l.norm) || /^fin\s*si\b/i.test(l.norm));
        let elseBranch = [];

        if (pos < lines.length && /^sino\s+si\b/i.test(lines[pos].norm)) {
          // Desugar "SiNo Si cond Entonces" into nested Si inside elseBranch
          const elifLine = lines[pos];
          const rewritten = elifLine.text.replace(/^sino\s+/i, '');
          lines[pos] = { num: elifLine.num, text: rewritten, norm: stripAccents(rewritten).toLowerCase() };
          elseBranch = [parseStatement()];
          return { type: 'SI', line: startLine, condition, thenBranch, elseBranch };
        }

        if (pos < lines.length && /^sino$/i.test(lines[pos].norm)) {
          pos++;
          elseBranch = parseStatements((l) => /^fin\s*si\b/i.test(l.norm));
        }

        if (pos >= lines.length || !/^fin\s*si\b/i.test(lines[pos].norm)) {
          throw new Error(`Línea ${startLine}: Falta 'FinSi' para cerrar la estructura Si`);
        }
        pos++;
        return { type: 'SI', line: startLine, condition, thenBranch, elseBranch };
      }

      // Segun expr Hacer
      if (/^segun\s+/i.test(norm)) {
        const m = text.match(/^seg[uú]n\s+(.+?)\s+hacer$/i);
        if (!m) throw new Error(`Línea ${line.num}: Sintaxis inválida en Segun. Usa: Segun variable Hacer`);
        const expr = m[1].trim();
        const startLine = line.num;
        pos++;
        const cases = [];
        let defaultBranch = [];

        while (pos < lines.length && !/^fin\s*segun\b/i.test(lines[pos].norm)) {
          const cur = lines[pos];
          if (/^de\s+otro\s+modo\s*:?/i.test(cur.norm)) {
            const inlineDefault = cur.text.replace(/^de\s+otro\s+modo\s*:?\s*/i, '').trim();
            pos++;
            if (inlineDefault) {
              lines.splice(pos, 0, { num: cur.num, text: inlineDefault, norm: stripAccents(inlineDefault).toLowerCase() });
            }
            defaultBranch = parseStatements((l) => /^fin\s*segun\b/i.test(l.norm));
          } else {
            const colonIdx = cur.text.indexOf(':');
            if (colonIdx === -1) {
              throw new Error(`Línea ${cur.num}: Se esperaba un caso terminado en ':' dentro de Segun`);
            }
            const valuesStr = cur.text.slice(0, colonIdx).trim();
            const inlineStmt = cur.text.slice(colonIdx + 1).trim();
            const values = splitTopLevelCommas(valuesStr);
            pos++;
            const body = [];
            if (inlineStmt) {
              lines.splice(pos, 0, { num: cur.num, text: inlineStmt, norm: stripAccents(inlineStmt).toLowerCase() });
            }
            while (pos < lines.length) {
              const nextL = lines[pos];
              if (/^fin\s*segun\b/i.test(nextL.norm) || /^de\s+otro\s+modo\s*:?/i.test(nextL.norm)) break;
              if (/^[^"']+:(\s|$)/.test(nextL.text) && !/^(escribir|si|para|mientras|repetir|leer|definir)/i.test(nextL.norm)) break;
              body.push(parseStatement());
            }
            cases.push({ values, body });
          }
        }

        if (pos >= lines.length || !/^fin\s*segun\b/i.test(lines[pos].norm)) {
          throw new Error(`Línea ${startLine}: Falta 'FinSegun'`);
        }
        pos++;
        return { type: 'SEGUN', line: startLine, expr, cases, defaultBranch };
      }

      // Para var <- inicio Hasta fin [Con Paso paso] Hacer
      if (/^para\s+/i.test(norm)) {
        const m = text.match(/^para\s+([A-Za-zÁÉÍÓÚáéíóúÑñ_][A-Za-zÁÉÍÓÚáéíóúÑñ0-9_]*)\s*(?:<-|=)\s*(.+?)\s+hasta\s+(.+?)(?:\s+con\s+paso\s+(.+?))?\s+hacer$/i);
        if (!m) {
          throw new Error(`Línea ${line.num}: Sintaxis inválida en Para. Usa: Para i <- 1 Hasta N Con Paso 1 Hacer`);
        }
        const startLine = line.num;
        pos++;
        const body = parseStatements((l) => /^fin\s*para\b/i.test(l.norm));
        if (pos >= lines.length || !/^fin\s*para\b/i.test(lines[pos].norm)) {
          throw new Error(`Línea ${startLine}: Falta 'FinPara'`);
        }
        pos++;
        return {
          type: 'PARA',
          line: startLine,
          varName: m[1].trim(),
          startExpr: m[2].trim(),
          endExpr: m[3].trim(),
          stepExpr: m[4] ? m[4].trim() : null,
          body
        };
      }

      // Mientras cond Hacer
      if (/^mientras\s+/i.test(norm)) {
        const m = text.match(/^mientras\s+(.+?)\s+hacer$/i);
        if (!m) throw new Error(`Línea ${line.num}: Falta 'Hacer' en la estructura Mientras`);
        const startLine = line.num;
        pos++;
        const body = parseStatements((l) => /^fin\s*mientras\b/i.test(l.norm));
        if (pos >= lines.length || !/^fin\s*mientras\b/i.test(lines[pos].norm)) {
          throw new Error(`Línea ${startLine}: Falta 'FinMientras'`);
        }
        pos++;
        return { type: 'MIENTRAS', line: startLine, condition: m[1].trim(), body };
      }

      // Repetir ... Hasta Que cond
      if (/^repetir$/i.test(norm)) {
        const startLine = line.num;
        pos++;
        const body = parseStatements((l) => /^hasta\s+que\s+/i.test(l.norm));
        if (pos >= lines.length || !/^hasta\s+que\s+/i.test(lines[pos].norm)) {
          throw new Error(`Línea ${startLine}: Falta 'Hasta Que <condición>' para cerrar Repetir`);
        }
        const condMatch = lines[pos].text.match(/^hasta\s+que\s+(.+)$/i);
        pos++;
        return { type: 'REPETIR', line: startLine, condition: condMatch[1].trim(), body };
      }

      // Borrar Pantalla / Limpiar Pantalla / Esperar Tecla
      if (/^(borrar|limpiar)\s+pantalla$/i.test(norm) || /^esperar\b/i.test(norm)) {
        pos++;
        return { type: 'NOOP', line: line.num };
      }

      // Assignment: lhs <- rhs or lhs = rhs
      const assign = findAssignmentOutsideQuotes(text);
      if (assign) {
        const lhs = text.slice(0, assign.index).trim();
        const rhs = text.slice(assign.index + assign.opLen).trim();
        if (!lhs || !rhs) throw new Error(`Línea ${line.num}: Asignación incompleta`);
        pos++;
        return { type: 'ASSIGN', line: line.num, lhs, rhs };
      }

      // Standalone SubProceso / Function call: MiSub(a, b)
      const callMatch = text.match(/^([A-Za-zÁÉÍÓÚáéíóúÑñ_][A-Za-zÁÉÍÓÚáéíóúÑñ0-9_]*)\s*\((.*)\)$/);
      if (callMatch) {
        pos++;
        return {
          type: 'CALL',
          line: line.num,
          name: callMatch[1].trim(),
          args: callMatch[2].trim() ? splitTopLevelCommas(callMatch[2].trim()) : []
        };
      }

      throw new Error(`Línea ${line.num}: Instrucción no reconocida: "${text}"`);
    }

    // Top-level parsing: Funciones/SubProcesos and Algoritmo/Proceso
    while (pos < lines.length) {
      const line = lines[pos];
      if (/^(funcion|subproceso|subalgoritmo)\s+/i.test(line.norm)) {
        const startLine = line.num;
        const rest = line.text.replace(/^(funci[oó]n|subproceso|subalgoritmo)\s+/i, '').trim();
        let retVar = null;
        let sig = rest;
        const retMatch = rest.match(/^([A-Za-zÁÉÍÓÚáéíóúÑñ_][A-Za-zÁÉÍÓÚáéíóúÑñ0-9_]*)\s*(?:<-|=)\s*(.+)$/);
        if (retMatch) {
          retVar = retMatch[1].trim();
          sig = retMatch[2].trim();
        }
        const fnMatch = sig.match(/^([A-Za-zÁÉÍÓÚáéíóúÑñ_][A-Za-zÁÉÍÓÚáéíóúÑñ0-9_]*)(?:\s*\((.*)\))?$/);
        if (!fnMatch) {
          throw new Error(`Línea ${startLine}: Encabezado de Función/SubProceso inválido`);
        }
        const fnName = fnMatch[1].trim();
        const rawParams = fnMatch[2] ? splitTopLevelCommas(fnMatch[2]) : [];
        const params = rawParams.map((p) => {
          const byRef = /\bpor\s+referencia\b/i.test(stripAccents(p));
          const clean = p.replace(/\bpor\s+(valor|referencia)\b/i, '').trim();
          return { name: clean, byRef };
        }).filter((p) => p.name);

        pos++;
        const body = parseStatements((l) => /^fin\s*(funcion|subproceso|subalgoritmo)\b/i.test(l.norm));
        if (pos >= lines.length) {
          throw new Error(`Línea ${startLine}: Falta 'FinFuncion' o 'FinSubProceso'`);
        }
        pos++;
        functions[normalizeIdent(fnName)] = { name: fnName, retVar, params, body, line: startLine };
        continue;
      }

      if (/^(algoritmo|proceso)\b/i.test(line.norm)) {
        const startLine = line.num;
        mainName = line.text.replace(/^(algoritmo|proceso)\b/i, '').trim() || 'Principal';
        pos++;
        mainBlock = parseStatements((l) => /^fin\s*(algoritmo|proceso)\b/i.test(l.norm));
        if (pos >= lines.length) {
          throw new Error(`Línea ${startLine}: Falta 'FinAlgoritmo' o 'FinProceso'`);
        }
        pos++;
        continue;
      }

      // Allow scripts written without Algoritmo wrapper gracefully
      if (!mainBlock) {
        mainBlock = parseStatements(() => false);
      } else {
        throw new Error(`Línea ${line.num}: Código fuera de Algoritmo o Función: "${line.text}"`);
      }
    }

    if (!mainBlock) {
      throw new Error('No se encontró un bloque Algoritmo ... FinAlgoritmo.');
    }

    return { mainName, mainBlock, functions };
  }

  function run(source, inputs = [], options = {}) {
    const maxSteps = options.maxSteps || 20000;
    const output = [];
    let currentLineBuffer = '';
    let inputIndex = 0;
    let steps = 0;

    function tick(lineNum) {
      steps++;
      if (steps > maxSteps) {
        throw new Error(`Línea ${lineNum}: Límite de ejecución excedido (posible bucle infinito).`);
      }
    }

    let ast;
    try {
      ast = parseProgram(source);
    } catch (err) {
      return {
        ok: false,
        error: err.message,
        output: [],
        outputText: '',
        steps: 0
      };
    }

    function createScope() {
      return {
        vars: Object.create(null),
        types: Object.create(null),
        arrays: Object.create(null)
      };
    }

    function defaultForType(dataType) {
      if (dataType === 'entero' || dataType === 'real' || dataType === 'numerico' || dataType === 'numero') return 0;
      if (dataType === 'logico') return false;
      return '';
    }

    function parseTarget(targetStr, scope) {
      const m = targetStr.trim().match(/^([A-Za-zÁÉÍÓÚáéíóúÑñ_][A-Za-zÁÉÍÓÚáéíóúÑñ0-9_]*)\s*(?:[\[\(](.+)[\]\)])?$/);
      if (!m) throw new Error(`Identificador de variable inválido: "${targetStr}"`);
      const name = normalizeIdent(m[1]);
      if (!m[2]) return { name, indices: null };
      const idxExprs = splitTopLevelCommas(m[2]);
      const indices = idxExprs.map((ex) => Math.trunc(Number(evalExpr(ex, scope))));
      return { name, indices };
    }

    function getVarValue(name, indices, scope) {
      const norm = normalizeIdent(name);
      if (indices && indices.length > 0) {
        const arr = scope.arrays[norm];
        if (!arr) throw new Error(`El arreglo '${name}' no fue declarado con Dimension.`);
        const key = indices.join(',');
        return Object.prototype.hasOwnProperty.call(arr.data, key) ? arr.data[key] : defaultForType(scope.types[norm] || 'real');
      }
      if (Object.prototype.hasOwnProperty.call(scope.vars, norm)) {
        return scope.vars[norm];
      }
      return 0;
    }

    function setVarValue(name, indices, value, scope) {
      const norm = normalizeIdent(name);
      const declaredType = scope.types[norm];
      let coerced = value;
      if (declaredType === 'entero') {
        const n = Number(value);
        if (!Number.isNaN(n)) coerced = Math.trunc(n);
      } else if (declaredType === 'real' || declaredType === 'numerico') {
        const n = Number(value);
        if (!Number.isNaN(n)) coerced = n;
      } else if (declaredType === 'logico') {
        coerced = Boolean(value);
      } else if (declaredType === 'caracter' || declaredType === 'cadena' || declaredType === 'texto') {
        coerced = String(value);
      }

      if (indices && indices.length > 0) {
        if (!scope.arrays[norm]) {
          scope.arrays[norm] = { dims: [100], data: Object.create(null) };
        }
        scope.arrays[norm].data[indices.join(',')] = coerced;
        return;
      }
      scope.vars[norm] = coerced;
    }

    function callBuiltinOrUser(fnNorm, args, scope) {
      switch (fnNorm) {
        case 'trunc': return Math.trunc(Number(args[0] || 0));
        case 'redon': return Math.round(Number(args[0] || 0));
        case 'abs': return Math.abs(Number(args[0] || 0));
        case 'raiz': case 'rc': return Math.sqrt(Number(args[0] || 0));
        case 'sen': return Math.sin(Number(args[0] || 0));
        case 'cos': return Math.cos(Number(args[0] || 0));
        case 'tan': return Math.tan(Number(args[0] || 0));
        case 'ln': return Math.log(Number(args[0] || 1));
        case 'exp': return Math.exp(Number(args[0] || 0));
        case 'azar': return Math.floor(Math.random() * Math.max(1, Number(args[0] || 1)));
        case 'aleatorio': {
          const min = Number(args[0] || 0);
          const max = Number(args[1] || 10);
          return Math.floor(Math.random() * (max - min + 1)) + min;
        }
        case 'longitud': return String(args[0] ?? '').length;
        case 'mayusculas': return String(args[0] ?? '').toUpperCase();
        case 'minusculas': return String(args[0] ?? '').toLowerCase();
        case 'concatenar': return String(args[0] ?? '') + String(args[1] ?? '');
        case 'subcadena': {
          const s = String(args[0] ?? '');
          const start = Math.max(0, Math.trunc(Number(args[1] || 1)) - 1);
          const end = Math.trunc(Number(args[2] || s.length));
          return s.slice(start, end);
        }
        case 'convertiranumero': return Number(args[0] || 0);
        case 'convertiratexto': return String(args[0] ?? '');
        default: break;
      }

      const fn = ast.functions[fnNorm];
      if (!fn) throw new Error(`Función o arreglo no definido: '${fnNorm}'`);
      const fnScope = createScope();
      if (fn.retVar) {
        fnScope.vars[normalizeIdent(fn.retVar)] = 0;
      }
      for (let i = 0; i < fn.params.length; i++) {
        const pNorm = normalizeIdent(fn.params[i].name);
        fnScope.vars[pNorm] = args[i] !== undefined ? args[i] : 0;
      }
      execBlock(fn.body, fnScope);
      return fn.retVar ? fnScope.vars[normalizeIdent(fn.retVar)] : undefined;
    }

    function evalExpr(exprStr, scope) {
      const tokens = tokenizeExpr(exprStr);
      let idx = 0;

      function peek() { return tokens[idx]; }
      function next() { return tokens[idx++]; }

      function parseOr() {
        let left = parseAnd();
        while (peek().type === 'OP' && (peek().value === 'O' || peek().value === '||' || peek().value === '|')) {
          next();
          const right = parseAnd();
          left = Boolean(left) || Boolean(right);
        }
        return left;
      }

      function parseAnd() {
        let left = parseNot();
        while (peek().type === 'OP' && (peek().value === 'Y' || peek().value === '&&' || peek().value === '&')) {
          next();
          const right = parseNot();
          left = Boolean(left) && Boolean(right);
        }
        return left;
      }

      function parseNot() {
        if (peek().type === 'OP' && (peek().value === 'NO' || peek().value === '~')) {
          next();
          return !Boolean(parseNot());
        }
        return parseCompare();
      }

      function parseCompare() {
        let left = parseAddSub();
        while (peek().type === 'OP' && ['=', '==', '<>', '!=', '<', '<=', '>', '>='].includes(peek().value)) {
          const op = next().value;
          const right = parseAddSub();
          switch (op) {
            case '=': case '==': left = left == right; break; // eslint-disable-line eqeqeq
            case '<>': case '!=': left = left != right; break; // eslint-disable-line eqeqeq
            case '<': left = left < right; break;
            case '<=': left = left <= right; break;
            case '>': left = left > right; break;
            case '>=': left = left >= right; break;
          }
        }
        return left;
      }

      function parseAddSub() {
        let left = parseMulDiv();
        while (peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
          const op = next().value;
          const right = parseMulDiv();
          if (op === '+') {
            if (typeof left === 'string' || typeof right === 'string') left = String(left) + String(right);
            else left = Number(left) + Number(right);
          } else {
            left = Number(left) - Number(right);
          }
        }
        return left;
      }

      function parseMulDiv() {
        let left = parsePow();
        while (peek().type === 'OP' && ['*', '/', '%', 'MOD'].includes(peek().value)) {
          const op = next().value;
          const right = parsePow();
          if (op === '*') left = Number(left) * Number(right);
          else if (op === '/') {
            if (Number(right) === 0) throw new Error('División por cero');
            left = Number(left) / Number(right);
          } else {
            if (Number(right) === 0) throw new Error('Módulo por cero');
            left = Number(left) % Number(right);
          }
        }
        return left;
      }

      function parsePow() {
        let left = parseUnary();
        while (peek().type === 'OP' && peek().value === '^') {
          next();
          const right = parseUnary();
          left = Math.pow(Number(left), Number(right));
        }
        return left;
      }

      function parseUnary() {
        if (peek().type === 'OP' && peek().value === '-') {
          next();
          return -Number(parseUnary());
        }
        if (peek().type === 'OP' && peek().value === '+') {
          next();
          return +Number(parseUnary());
        }
        return parsePrimary();
      }

      function parsePrimary() {
        const tok = peek();
        if (tok.type === 'NUMBER' || tok.type === 'STRING' || tok.type === 'BOOL') {
          next();
          return tok.value;
        }
        if (tok.type === 'PUNCT' && tok.value === '(') {
          next();
          const val = parseOr();
          if (peek().type !== 'PUNCT' || peek().value !== ')') {
            throw new Error('Falta paréntesis de cierre ")"');
          }
          next();
          return val;
        }
        if (tok.type === 'IDENT') {
          next();
          // Array indexing with [...]
          if (peek().type === 'PUNCT' && peek().value === '[') {
            next();
            const indices = [];
            if (!(peek().type === 'PUNCT' && peek().value === ']')) {
              indices.push(Math.trunc(Number(parseOr())));
              while (peek().type === 'PUNCT' && peek().value === ',') {
                next();
                indices.push(Math.trunc(Number(parseOr())));
              }
            }
            if (peek().type !== 'PUNCT' || peek().value !== ']') {
              throw new Error('Falta corchete de cierre "]"');
            }
            next();
            return getVarValue(tok.value, indices, scope);
          }
          // Function call or array indexing with (...)
          if (peek().type === 'PUNCT' && tok.norm !== '' && peek().value === '(') {
            next();
            const args = [];
            if (!(peek().type === 'PUNCT' && peek().value === ')')) {
              args.push(parseOr());
              while (peek().type === 'PUNCT' && peek().value === ',') {
                next();
                args.push(parseOr());
              }
            }
            if (peek().type !== 'PUNCT' || peek().value !== ')') {
              throw new Error(`Falta paréntesis de cierre en llamada a ${tok.value}`);
            }
            next();
            if (scope.arrays[tok.norm] && !ast.functions[tok.norm]) {
              return getVarValue(tok.value, args.map((a) => Math.trunc(Number(a))), scope);
            }
            return callBuiltinOrUser(tok.norm, args, scope);
          }
          return getVarValue(tok.value, null, scope);
        }
        throw new Error(`Expresión inesperada cerca de '${tok.value ?? 'fin de línea'}'`);
      }

      const result = parseOr();
      if (peek().type !== 'EOF') {
        throw new Error(`Token inesperado '${peek().value}' en la expresión`);
      }
      return result;
    }

    function formatValue(val) {
      if (typeof val === 'boolean') return val ? 'Verdadero' : 'Falso';
      if (typeof val === 'number') {
        if (!Number.isFinite(val)) return String(val);
        return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(4)));
      }
      return String(val ?? '');
    }

    function execBlock(stmts, scope) {
      for (const stmt of stmts) {
        tick(stmt.line);
        try {
          execStmt(stmt, scope);
        } catch (err) {
          if (err.message.startsWith('Línea ')) throw err;
          throw new Error(`Línea ${stmt.line}: ${err.message}`);
        }
      }
    }

    function execStmt(stmt, scope) {
      switch (stmt.type) {
        case 'NOOP':
          return;
        case 'DEFINIR':
          for (const v of stmt.vars) {
            const norm = normalizeIdent(v);
            scope.types[norm] = stmt.dataType;
            if (!Object.prototype.hasOwnProperty.call(scope.vars, norm)) {
              scope.vars[norm] = defaultForType(stmt.dataType);
            }
          }
          return;
        case 'DIMENSION':
          for (const d of stmt.decls) {
            const norm = normalizeIdent(d.name);
            const dims = d.dims.map((ex) => Math.trunc(Number(evalExpr(ex, scope))));
            scope.arrays[norm] = { dims, data: Object.create(null) };
          }
          return;
        case 'ESCRIBIR': {
          const text = stmt.exprs.map((ex) => formatValue(evalExpr(ex, scope))).join('');
          if (stmt.noNewline) {
            currentLineBuffer += text;
          } else {
            output.push(currentLineBuffer + text);
            currentLineBuffer = '';
          }
          return;
        }
        case 'LEER': {
          for (const targetStr of stmt.targets) {
            const parsed = parseTarget(targetStr, scope);
            if (inputIndex >= inputs.length) {
              throw new Error(`El algoritmo solicitó un dato con Leer (${targetStr}), pero no hay más entradas disponibles.`);
            }
            const rawInput = inputs[inputIndex++];
            const declared = scope.types[parsed.name];
            let val = rawInput;
            if (declared === 'caracter' || declared === 'cadena' || declared === 'texto') {
              val = String(rawInput);
            } else if (declared === 'logico') {
              const normIn = normalizeIdent(rawInput);
              val = normIn === 'verdadero' || normIn === 'true' || normIn === '1';
            } else {
              const trimmed = String(rawInput).trim();
              if (trimmed !== '' && !Number.isNaN(Number(trimmed))) {
                val = Number(trimmed);
              } else {
                val = String(rawInput);
              }
            }
            setVarValue(parsed.name, parsed.indices, val, scope);
          }
          return;
        }
        case 'ASSIGN': {
          const parsed = parseTarget(stmt.lhs, scope);
          const val = evalExpr(stmt.rhs, scope);
          setVarValue(parsed.name, parsed.indices, val, scope);
          return;
        }
        case 'SI': {
          if (Boolean(evalExpr(stmt.condition, scope))) {
            execBlock(stmt.thenBranch, scope);
          } else if (stmt.elseBranch && stmt.elseBranch.length) {
            execBlock(stmt.elseBranch, scope);
          }
          return;
        }
        case 'SEGUN': {
          const val = evalExpr(stmt.expr, scope);
          let matched = false;
          for (const c of stmt.cases) {
            for (const vExpr of c.values) {
              const cv = evalExpr(vExpr, scope);
              if (val == cv) { // eslint-disable-line eqeqeq
                execBlock(c.body, scope);
                matched = true;
                break;
              }
            }
            if (matched) break;
          }
          if (!matched && stmt.defaultBranch && stmt.defaultBranch.length) {
            execBlock(stmt.defaultBranch, scope);
          }
          return;
        }
        case 'PARA': {
          const startVal = Number(evalExpr(stmt.startExpr, scope));
          const endVal = Number(evalExpr(stmt.endExpr, scope));
          const stepVal = stmt.stepExpr !== null
            ? Number(evalExpr(stmt.stepExpr, scope))
            : (startVal <= endVal ? 1 : -1);
          if (stepVal === 0) throw new Error('El paso del ciclo Para no puede ser 0');
          const normVar = normalizeIdent(stmt.varName);
          if (stepVal > 0) {
            for (let v = startVal; v <= endVal; v += stepVal) {
              tick(stmt.line);
              scope.vars[normVar] = v;
              execBlock(stmt.body, scope);
            }
          } else {
            for (let v = startVal; v >= endVal; v += stepVal) {
              tick(stmt.line);
              scope.vars[normVar] = v;
              execBlock(stmt.body, scope);
            }
          }
          return;
        }
        case 'MIENTRAS': {
          while (Boolean(evalExpr(stmt.condition, scope))) {
            tick(stmt.line);
            execBlock(stmt.body, scope);
          }
          return;
        }
        case 'REPETIR': {
          do {
            tick(stmt.line);
            execBlock(stmt.body, scope);
          } while (!Boolean(evalExpr(stmt.condition, scope)));
          return;
        }
        case 'CALL': {
          const args = stmt.args.map((a) => evalExpr(a, scope));
          callBuiltinOrUser(normalizeIdent(stmt.name), args, scope);
          return;
        }
        default:
          return;
      }
    }

    const globalScope = createScope();
    try {
      execBlock(ast.mainBlock, globalScope);
      if (currentLineBuffer.length > 0) {
        output.push(currentLineBuffer);
      }
      return {
        ok: true,
        error: null,
        output,
        outputText: output.join('\n'),
        steps
      };
    } catch (err) {
      if (currentLineBuffer.length > 0) output.push(currentLineBuffer);
      return {
        ok: false,
        error: err.message,
        output,
        outputText: output.join('\n'),
        steps
      };
    }
  }

  function detectConstructs(source) {
    const clean = stripAccents(String(source || '')).toLowerCase();
    return {
      definir: /\bdefinir\b/.test(clean),
      leer: /\bleer\b/.test(clean),
      escribir: /\b(escribir|imprimir|mostrar)\b/.test(clean),
      assign: /(<-|=)/.test(clean),
      calc: /[\+\-\*\/]/.test(clean),
      si: /\bsi\b/.test(clean) && /\bentonces\b/.test(clean),
      sino: /\bsino\b/.test(clean),
      segun: /\bsegun\b/.test(clean) && /\bhacer\b/.test(clean),
      selectiva: (/\bsi\b/.test(clean) && /\bentonces\b/.test(clean)) || (/\bsegun\b/.test(clean) && /\bhacer\b/.test(clean)),
      loop: /\b(para|mientras|repetir)\b/.test(clean),
      repetitiva: /\b(para|mientras|repetir)\b/.test(clean),
      dimension: /\bdimension\b/.test(clean),
      funcion: /\b(funcion|subproceso|subalgoritmo)\b/.test(clean)
    };
  }

  function normalizeForMatch(text) {
    return stripAccents(String(text || '')).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function extractNumbers(text) {
    const cleaned = String(text || '').replace(/(\d),(\d)/g, '$1.$2');
    const matches = cleaned.match(/-?\d+(?:\.\d+)?/g);
    return matches ? matches.map(Number).filter((n) => !Number.isNaN(n)) : [];
  }

  function hasNumberApprox(numbers, expected, tol = 0.05) {
    return numbers.some((n) => Math.abs(n - expected) <= tol);
  }

  function evaluateTestCase(execRes, tc) {
    if (!execRes.ok) {
      return { passed: false, partialRatio: 0 };
    }
    const normOut = normalizeForMatch(execRes.outputText);
    const nums = extractNumbers(execRes.outputText);

    let checks = 0;
    let hits = 0;

    if (Array.isArray(tc.expectedNumbers) && tc.expectedNumbers.length > 0) {
      for (const expNum of tc.expectedNumbers) {
        checks++;
        if (hasNumberApprox(nums, Number(expNum), tc.tolerance || 0.05)) hits++;
      }
    }

    if (Array.isArray(tc.expectedContains) && tc.expectedContains.length > 0) {
      for (const expStr of tc.expectedContains) {
        checks++;
        if (normOut.includes(normalizeForMatch(expStr))) hits++;
      }
    }

    let forbiddenHit = false;
    if (Array.isArray(tc.expectedNotContains) && tc.expectedNotContains.length > 0) {
      for (const forb of tc.expectedNotContains) {
        if (normOut.includes(normalizeForMatch(forb))) {
          forbiddenHit = true;
          break;
        }
      }
    }

    if (checks === 0) {
      return { passed: !forbiddenHit && normOut.length > 0, partialRatio: !forbiddenHit && normOut.length > 0 ? 1 : 0 };
    }

    const passed = !forbiddenHit && hits === checks;
    const partialRatio = forbiddenHit ? Math.max(0, (hits / checks) * 0.5) : hits / checks;
    return { passed, partialRatio };
  }

  function gradeExercise(source, exercise) {
    const weight = Number(exercise.weight || 50);
    const trimmed = String(source || '').trim();
    const starterTrimmed = String(exercise.starterCode || '').trim();

    if (!trimmed || trimmed === starterTrimmed) {
      return {
        exerciseId: exercise.id,
        title: exercise.title,
        weight,
        score: 0,
        syntaxOk: false,
        structureOk: false,
        passedTests: 0,
        totalTests: (exercise.testCases || []).length,
        testResults: [],
        feedback: 'No se desarrolló código para esta práctica.'
      };
    }

    // 1. Check syntax by parsing
    let syntaxOk = true;
    let syntaxError = null;
    try {
      parseProgram(trimmed);
    } catch (err) {
      syntaxOk = false;
      syntaxError = err.message;
    }

    // 2. Flexible logical development analysis (respects any valid coding style!)
    const detected = detectConstructs(trimmed);
    const family = exercise.requiredFamily || exercise.structureType || '';

    let devPoints = 0;
    let devTotal = 3; // entrada (leer), proceso (assign/calc/control), salida (escribir)
    if (detected.leer) devPoints += 1;
    if (detected.escribir) devPoints += 1;
    if (detected.assign || detected.calc) devPoints += 1;

    let structureOk = true;
    let structureNote = '';
    if (family === 'selectiva') {
      devTotal += 1;
      if (detected.selectiva) devPoints += 1;
      else {
        structureOk = false;
        structureNote = 'Se esperaba una estructura selectiva (Si-Entonces / SiNo / Segun).';
      }
    } else if (family === 'repetitiva') {
      devTotal += 1;
      if (detected.repetitiva) devPoints += 1;
      else {
        structureOk = false;
        structureNote = 'Se esperaba una estructura repetitiva (Para / Mientras / Repetir).';
      }
    } else if (family === 'secuencial') {
      // Secuencial accepts any linear sequence of Leer -> cálculos -> Escribir
      structureOk = detected.leer && detected.escribir;
      if (!structureOk) structureNote = 'Incluye lectura de datos (Leer) y salida de resultados (Escribir).';
    }

    // Support legacy requiredConstructs if teacher creates custom exercise in admin
    if (Array.isArray(exercise.requiredConstructs) && exercise.requiredConstructs.length > 0) {
      let matched = 0;
      for (const c of exercise.requiredConstructs) {
        if (detected[c]) matched++;
      }
      devPoints += matched;
      devTotal += exercise.requiredConstructs.length;
    }

    const devRatio = Math.min(1, devPoints / Math.max(1, devTotal));

    // 3. Execute test cases flexibly (outcome-driven regardless of variable names/style)
    const testCases = exercise.testCases || [];
    const testResults = [];
    let passedTests = 0;
    let accumulatedTestRatio = 0;

    for (const tc of testCases) {
      if (!syntaxOk) {
        testResults.push({
          description: tc.description,
          passed: false,
          output: '',
          error: syntaxError
        });
        continue;
      }

      const execRes = run(trimmed, tc.inputs || []);
      const evalTc = evaluateTestCase(execRes, tc);
      if (evalTc.passed) passedTests++;
      accumulatedTestRatio += evalTc.partialRatio;

      testResults.push({
        description: tc.description,
        passed: evalTc.passed,
        output: execRes.outputText,
        error: execRes.error
      });
    }

    const testRatio = testCases.length > 0 ? accumulatedTestRatio / testCases.length : (syntaxOk ? 1 : 0);

    // Fair progressive grading:
    // - If syntax is valid AND all test cases pass AND structure family matches -> 100% of weight (50%)
    // - Otherwise sum progressive credit: 15% syntax + 15% logical development + 70% test results
    // - Even with a small syntax error, give up to 25% of weight for logical development written!
    let score = 0;
    if (syntaxOk && testCases.length > 0 && passedTests === testCases.length && structureOk) {
      score = weight;
    } else if (syntaxOk) {
      const structureFactor = structureOk ? 1 : 0.78;
      score = weight * (0.15 + 0.15 * devRatio + 0.70 * testRatio) * structureFactor;
    } else {
      // Partial credit for logical planteo written despite syntax error
      score = weight * (0.25 * devRatio);
    }

    score = Math.min(weight, Math.max(0, Math.round(score * 100) / 100));

    const notes = [];
    if (!syntaxOk) {
      notes.push(`Error de sintaxis (${syntaxError}), se reconoce avance parcial por el planteo lógico.`);
    } else if (passedTests === testCases.length && structureOk) {
      notes.push('¡Excelente! Solución lógica válida y todos los resultados esperados coinciden.');
    } else {
      notes.push('Sintaxis PSeInt válida.');
    }
    if (structureNote) notes.push(structureNote);
    notes.push(`Casos de prueba superados: ${passedTests}/${testCases.length}.`);

    return {
      exerciseId: exercise.id,
      title: exercise.title,
      weight,
      score,
      syntaxOk,
      syntaxError,
      structureOk,
      devRatio: Math.round(devRatio * 100),
      passedTests,
      totalTests: testCases.length,
      testResults,
      feedback: notes.join(' ')
    };
  }

  return {
    parseProgram,
    run,
    detectConstructs,
    gradeExercise
  };
});
