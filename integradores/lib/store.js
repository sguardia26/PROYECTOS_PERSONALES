const fs = require('fs');
const path = require('path');
const os = require('os');

const SEED_DIR = path.join(__dirname, '..', 'data');
const IS_VERCEL = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const RUNTIME_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), 'cen406-integradores-data')
  : SEED_DIR;

const ALLOWED_FILES = new Set(['config.json', 'subjects.json', 'questions.json', 'submissions.json']);

function ensureRuntimeDir() {
  if (!fs.existsSync(RUNTIME_DIR)) {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  }
}

function getFilePath(filename) {
  if (!ALLOWED_FILES.has(filename)) {
    throw new Error(`Archivo de base de datos no permitido: ${filename}`);
  }
  if (IS_VERCEL) {
    ensureRuntimeDir();
    const target = path.join(RUNTIME_DIR, filename);
    if (!fs.existsSync(target)) {
      const seedPath = path.join(SEED_DIR, filename);
      const raw = fs.existsSync(seedPath) ? fs.readFileSync(seedPath, 'utf8') : '[]';
      fs.writeFileSync(target, raw, 'utf8');
    }
    return target;
  }
  return path.join(SEED_DIR, filename);
}

function readJson(filename) {
  const filePath = getFilePath(filename);
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function writeJson(filename, data) {
  const filePath = getFilePath(filename);
  const serialized = JSON.stringify(data, null, 2);
  const tempPath = `${filePath}.tmp`;
  try {
    fs.writeFileSync(tempPath, serialized, 'utf8');
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    fs.writeFileSync(filePath, serialized, 'utf8');
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch (_) {}
  }
  return data;
}

function getPersistenceMode() {
  return IS_VERCEL ? 'vercel-serverless-json' : 'local-filesystem-json';
}

module.exports = {
  readJson,
  writeJson,
  getPersistenceMode,
  IS_VERCEL,
  RUNTIME_DIR,
  SEED_DIR
};
