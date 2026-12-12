const express = require('express');
const Database = require('better-sqlite3');
const multer = require('multer');
const mammoth = require('mammoth');
const sanitizeHtml = require('sanitize-html');
const crypto = require('crypto');
const path = require('path');

const ALLOWED_EXT = ['.txt', '.md', '.docx'];
const CLEAN = {
  allowedTags: ['p','br','h1','h2','h3','strong','b','em','i','u','ul','ol','li','blockquote','a'],
  allowedAttributes: { a: ['href'] },
};
const clean = (html) => sanitizeHtml(html || '', CLEAN);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function createApp(dbPath = process.env.DB_PATH || path.join(__dirname, 'data.db')) {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT);
    CREATE TABLE IF NOT EXISTS docs (id INTEGER PRIMARY KEY, owner_id INTEGER, title TEXT, content TEXT DEFAULT '', updated_at TEXT);
    CREATE TABLE IF NOT EXISTS shares (doc_id INTEGER, user_id INTEGER, role TEXT CHECK(role IN ('view','edit')), PRIMARY KEY(doc_id, user_id));
  `);
  const seed = db.prepare('INSERT OR IGNORE INTO users (email, name) VALUES (?, ?)');
  [['alice@example.com', 'Alice'], ['bob@example.com', 'Bob'], ['carol@example.com', 'Carol']].forEach((u) => seed.run(...u));

  const sessions = new Map(); // token -> userId (in-memory; mocked auth by design)
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(express.static(path.join(__dirname, 'public')));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

  const auth = (req, res, next) => {
    const uid = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
    if (!uid) return res.status(401).json({ error: 'Not logged in' });
    req.user = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
    next();
  };

  // Returns doc + the caller's role ('owner' | 'edit' | 'view') or null if no access.
  function access(docId, userId) {
    const doc = db.prepare('SELECT * FROM docs WHERE id=?').get(docId);
    if (!doc) return { doc: null, role: null };
    if (doc.owner_id === userId) return { doc, role: 'owner' };
    const s = db.prepare('SELECT role FROM shares WHERE doc_id=? AND user_id=?').get(docId, userId);
    return { doc, role: s ? s.role : null };
  }
  const guard = (needed) => (req, res, next) => {
    const { doc, role } = access(Number(req.params.id), req.user.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const ok = needed === 'read' ? !!role : needed === 'write' ? ['owner', 'edit'].includes(role) : role === 'owner';
    if (!ok) return res.status(role ? 403 : 404).json({ error: role ? 'Not allowed' : 'Document not found' });
    req.doc = doc; req.role = role; next();
  };
  const now = () => new Date().toISOString();

  app.post('/api/login', (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(req.body.email || '').toLowerCase().trim());
    if (!u) return res.status(404).json({ error: 'Unknown user' });
    const token = crypto.randomBytes(16).toString('hex');
    sessions.set(token, u.id);
    res.json({ token, user: u });
  });

  app.get('/api/docs', auth, (req, res) => {
    const owned = db.prepare('SELECT id,title,updated_at FROM docs WHERE owner_id=? ORDER BY updated_at DESC').all(req.user.id);
    const shared = db.prepare(`SELECT d.id,d.title,d.updated_at,s.role,u.name AS owner_name FROM shares s
      JOIN docs d ON d.id=s.doc_id JOIN users u ON u.id=d.owner_id WHERE s.user_id=? ORDER BY d.updated_at DESC`).all(req.user.id);
    res.json({ owned, shared });
  });

  app.post('/api/docs', auth, (req, res) => {
    const title = String(req.body.title || 'Untitled document').trim().slice(0, 200) || 'Untitled document';
    const r = db.prepare('INSERT INTO docs (owner_id,title,content,updated_at) VALUES (?,?,?,?)').run(req.user.id, title, '', now());
    res.status(201).json({ id: r.lastInsertRowid, title });
  });

  app.get('/api/docs/:id', auth, guard('read'), (req, res) => {
    const shares = req.role === 'owner'
      ? db.prepare('SELECT u.email,u.name,s.role FROM shares s JOIN users u ON u.id=s.user_id WHERE s.doc_id=?').all(req.doc.id) : [];
    res.json({ ...req.doc, role: req.role, shares });
  });

  app.put('/api/docs/:id', auth, guard('write'), (req, res) => {
    const { title, content } = req.body;
    if (title !== undefined && !String(title).trim()) return res.status(400).json({ error: 'Title cannot be empty' });
    if (content !== undefined && typeof content !== 'string') return res.status(400).json({ error: 'Content must be a string' });
    db.prepare('UPDATE docs SET title=?, content=?, updated_at=? WHERE id=?').run(
      title !== undefined ? String(title).trim().slice(0, 200) : req.doc.title,
      content !== undefined ? clean(content) : req.doc.content, now(), req.doc.id);
    res.json({ ok: true, updated_at: now() });
  });

  app.delete('/api/docs/:id', auth, guard('owner'), (req, res) => {
    db.prepare('DELETE FROM shares WHERE doc_id=?').run(req.doc.id);
    db.prepare('DELETE FROM docs WHERE id=?').run(req.doc.id);
    res.json({ ok: true });
  });

  app.post('/api/docs/:id/share', auth, guard('owner'), (req, res) => {
    const role = req.body.role === 'view' ? 'view' : 'edit';
    const target = db.prepare('SELECT * FROM users WHERE email=?').get(String(req.body.email || '').toLowerCase().trim());
    if (!target) return res.status(404).json({ error: 'No user with that email' });
    if (target.id === req.user.id) return res.status(400).json({ error: 'You already own this document' });
    db.prepare('INSERT OR REPLACE INTO shares (doc_id,user_id,role) VALUES (?,?,?)').run(req.doc.id, target.id, role);
    res.json({ ok: true, email: target.email, role });
  });

  app.delete('/api/docs/:id/share/:email', auth, guard('owner'), (req, res) => {
    const t = db.prepare('SELECT id FROM users WHERE email=?').get(req.params.email);
    if (t) db.prepare('DELETE FROM shares WHERE doc_id=? AND user_id=?').run(req.doc.id, t.id);
    res.json({ ok: true });
  });

  // Import .txt / .md / .docx as a NEW editable document.
  app.post('/api/import', auth, upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) return res.status(400).json({ error: `Unsupported type. Allowed: ${ALLOWED_EXT.join(', ')}` });
    try {
      let html;
      if (ext === '.docx') html = (await mammoth.convertToHtml({ buffer: req.file.buffer })).value;
      else html = mdToHtml(req.file.buffer.toString('utf8'), ext === '.md');
      const title = path.basename(req.file.originalname, ext).slice(0, 200);
      const r = db.prepare('INSERT INTO docs (owner_id,title,content,updated_at) VALUES (?,?,?,?)').run(req.user.id, title, clean(html), now());
      res.status(201).json({ id: r.lastInsertRowid, title });
    } catch (e) {
      res.status(422).json({ error: 'Could not read that file. Is it corrupted?' });
    }
  });

  app.use((err, req, res, next) => res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 500).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File too large (5MB max)' : 'Server error' }));
  app.close = () => db.close();
  return app;
}

// Minimal markdown subset: headings, bullets, numbered lists, bold/italic, paragraphs.
function mdToHtml(text, md) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
  if (!md) return text.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of text.split('\n')) {
    let m;
    if ((m = line.match(/^(#{1,3})\s+(.*)/))) { close(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
    else if ((m = line.match(/^\s*[-*]\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = line.match(/^\s*\d+\.\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if (line.trim()) { close(); out.push(`<p>${inline(line)}</p>`); }
    else close();
  }
  close(); return out.join('');
}

module.exports = { createApp, mdToHtml };
