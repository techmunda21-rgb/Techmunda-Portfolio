const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const config = require("./config");

function ensureUploadDir() {
  fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });
}

function sanitizeFilename(original) {
  const base = path.basename(String(original || "cv"));
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 80);
  return cleaned || "cv";
}

function buildStoredName(original) {
  const ext = path.extname(original).toLowerCase();
  const safeExt = config.ALLOWED_CV_EXT.includes(ext) ? ext : ".bin";
  const id = crypto.randomUUID();
  return `${id}${safeExt}`;
}

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    try {
      ensureUploadDir();
      cb(null, config.UPLOAD_DIR);
    } catch (err) {
      cb(err);
    }
  },
  filename(_req, file, cb) {
    cb(null, buildStoredName(file.originalname));
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || "").toLowerCase();
  const mimeOk = config.ALLOWED_CV_MIME.includes(file.mimetype);
  const extOk = config.ALLOWED_CV_EXT.includes(ext);
  if (mimeOk || extOk) {
    cb(null, true);
  } else {
    cb(new Error("CV must be a PDF or DOCX file."));
  }
}

const uploadCv = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.MAX_CV_BYTES, files: 1 },
}).single("cv");

function absoluteCvPath(storedName) {
  const safe = path.basename(storedName);
  return path.join(config.UPLOAD_DIR, safe);
}

function deleteCvFile(storedName) {
  if (!storedName) return;
  const full = absoluteCvPath(storedName);
  if (fs.existsSync(full)) {
    fs.unlinkSync(full);
  }
}

module.exports = {
  ensureUploadDir,
  sanitizeFilename,
  uploadCv,
  absoluteCvPath,
  deleteCvFile,
};
