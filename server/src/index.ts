import express, { NextFunction, Request, Response } from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { Server } from 'socket.io';
import db, { newToken } from './db';

type Role = 'admin' | 'kitchen' | 'waiter';
type Status = 'Received' | 'Preparing' | 'Ready' | 'Served';
interface AuthedRequest extends Request { user?: { id: number; username: string; role: Role } }

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const VAT_RATE = 0.05;
const STATUSES: Status[] = ['Received', 'Preparing', 'Ready', 'Served'];
// Which roles may move an order INTO each status
const WHO_CAN_SET: Record<Status, Role[]> = {
  Received: [], Preparing: ['kitchen', 'admin'], Ready: ['kitchen', 'admin'], Served: ['waiter', 'admin'],
};

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.use(cors());
app.use(express.json());

const uploadDir = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
app.use('/uploads', express.static(uploadDir));
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, cb) => cb(null, Date.now() + path.extname(file.originalname)),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// ---------- helpers ----------
function auth(...roles: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'Please log in' });
    try {
      const u = jwt.verify(h.slice(7), JWT_SECRET) as AuthedRequest['user'];
      if (roles.length && !roles.includes(u!.role)) return res.status(403).json({ error: 'Not allowed for your role' });
      req.user = u;
      next();
    } catch {
      res.status(401).json({ error: 'Session expired, please log in again' });
    }
  };
}

function getOrder(id: number) {
  const o = db.prepare(
    'SELECT o.*, t.number AS table_number FROM orders o JOIN dining_tables t ON t.id=o.table_id WHERE o.id=?'
  ).get(id) as any;
  if (!o) return null;
  o.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(id);
  o.total = o.items.reduce((s: number, i: any) => s + i.price * i.qty, 0);
  return o;
}

function billFor(tableId: number) {
  const t = db.prepare('SELECT * FROM dining_tables WHERE id=?').get(tableId) as any;
  const ids = db.prepare('SELECT id FROM orders WHERE table_id=? AND paid=0 ORDER BY id').all(tableId) as { id: number }[];
  const orders = ids.map((r) => getOrder(r.id));
  const subtotal = orders.reduce((s, o) => s + o.total, 0);
  const vat = +(subtotal * VAT_RATE).toFixed(2);
  return { table_id: tableId, table_number: t.number, orders, subtotal, vat, total: subtotal + vat };
}

function broadcast(order: any, event: 'order:new' | 'order:update') {
  io.to('staff').emit(event, order);
  io.to(`order:${order.id}`).emit('order:update', order);
}

// ---------- realtime ----------
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (token) {
    try {
      jwt.verify(token, JWT_SECRET);
      socket.join('staff');
    } catch { /* treat as customer */ }
  }
  next();
});
io.on('connection', (socket) => {
  socket.on('track', (orderId: number) => socket.join(`order:${Number(orderId)}`));
});

// ---------- auth ----------
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(username) as any;
  if (!u || !bcrypt.compareSync(String(password || ''), u.password_hash))
    return res.status(401).json({ error: 'Wrong username or password' });
  const token = jwt.sign({ id: u.id, username: u.username, role: u.role }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, username: u.username, role: u.role });
});

// ---------- customer (no account) ----------
app.get('/api/menu/:token', (req, res) => {
  const table = db.prepare('SELECT id, number FROM dining_tables WHERE token=?').get(req.params.token);
  if (!table) return res.status(404).json({ error: 'This QR code is not valid' });
  res.json({
    table,
    categories: db.prepare('SELECT * FROM categories ORDER BY id').all(),
    items: db.prepare('SELECT * FROM menu_items ORDER BY id').all(),
  });
});

app.post('/api/orders', (req, res) => {
  const { token, items } = req.body || {};
  const table = db.prepare('SELECT * FROM dining_tables WHERE token=?').get(token) as any;
  if (!table) return res.status(404).json({ error: 'Invalid table' });
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Your cart is empty' });

  const create = db.transaction(() => {
    const oid = Number(db.prepare('INSERT INTO orders(table_id) VALUES(?)').run(table.id).lastInsertRowid);
    for (const it of items) {
      const m = db.prepare('SELECT * FROM menu_items WHERE id=?').get(it.itemId) as any;
      if (!m || !m.available) throw new Error(`${m?.name ?? 'An item'} is not available right now`);
      const qty = Math.min(20, Math.max(1, Number(it.qty) || 1));
      db.prepare('INSERT INTO order_items(order_id,item_id,name,price,qty,note) VALUES(?,?,?,?,?,?)')
        .run(oid, m.id, m.name, m.price, qty, String(it.note || '').slice(0, 200));
    }
    return oid;
  });
  try {
    const order = getOrder(create());
    broadcast(order, 'order:new');
    res.status(201).json(order);
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/track/:id', (req, res) => {
  const o = getOrder(Number(req.params.id));
  o ? res.json(o) : res.status(404).json({ error: 'Order not found' });
});

// ---------- staff: orders ----------
app.get('/api/orders', auth('admin', 'kitchen', 'waiter'), (req, res) => {
  const where = req.query.scope === 'all' ? '' : "WHERE status != 'Served'";
  const ids = db.prepare(`SELECT id FROM orders ${where} ORDER BY id ${where ? 'ASC' : 'DESC'}`).all() as { id: number }[];
  res.json(ids.map((r) => getOrder(r.id)));
});

app.patch('/api/orders/:id/status', auth('admin', 'kitchen', 'waiter'), (req: AuthedRequest, res) => {
  const status = req.body?.status as Status;
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown status' });
  if (!WHO_CAN_SET[status].includes(req.user!.role)) return res.status(403).json({ error: `Your role cannot set "${status}"` });
  const id = Number(req.params.id);
  if (!getOrder(id)) return res.status(404).json({ error: 'Order not found' });
  db.prepare('UPDATE orders SET status=? WHERE id=?').run(status, id);
  const order = getOrder(id);
  broadcast(order, 'order:update');
  res.json(order);
});

// ---------- staff: bills ----------
app.get('/api/bills', auth('admin', 'waiter'), (_req, res) => {
  const rows = db.prepare('SELECT DISTINCT table_id FROM orders WHERE paid=0').all() as { table_id: number }[];
  res.json(rows.map((r) => billFor(r.table_id)));
});
app.post('/api/bills/:tableId/pay', auth('admin', 'waiter'), (req, res) => {
  db.prepare('UPDATE orders SET paid=1 WHERE table_id=? AND paid=0').run(Number(req.params.tableId));
  res.json({ ok: true });
});

// ---------- admin: menu ----------
const adminOnly = auth('admin');
app.get('/api/admin/menu', adminOnly, (_req, res) => {
  res.json({
    categories: db.prepare('SELECT * FROM categories ORDER BY id').all(),
    items: db.prepare('SELECT * FROM menu_items ORDER BY id').all(),
  });
});
app.post('/api/admin/categories', adminOnly, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Category name is required' });
  res.status(201).json({ id: Number(db.prepare('INSERT INTO categories(name) VALUES(?)').run(name).lastInsertRowid) });
});
app.put('/api/admin/categories/:id', adminOnly, (req, res) => {
  db.prepare('UPDATE categories SET name=? WHERE id=?').run(String(req.body?.name || '').trim(), req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/categories/:id', adminOnly, (req, res) => {
  db.prepare('DELETE FROM categories WHERE id=?').run(req.params.id); // its items are removed too
  res.json({ ok: true });
});

function itemFields(req: Request, existing?: any) {
  const b = req.body;
  const file = (req as any).file as Express.Multer.File | undefined;
  return {
    category_id: Number(b.category_id),
    name: String(b.name || '').trim(),
    description: String(b.description || ''),
    price: Number(b.price),
    available: b.available === 'false' || b.available === '0' ? 0 : 1,
    image_url: file ? `/uploads/${file.filename}` : (b.image_url ?? existing?.image_url ?? null) || null,
  };
}
function validItem(f: ReturnType<typeof itemFields>) {
  return f.name && f.category_id && Number.isFinite(f.price) && f.price >= 0;
}
app.post('/api/admin/items', adminOnly, upload.single('image'), (req, res) => {
  const f = itemFields(req);
  if (!validItem(f)) return res.status(400).json({ error: 'Name, category and a valid price are required' });
  const r = db.prepare('INSERT INTO menu_items(category_id,name,description,price,image_url,available) VALUES(?,?,?,?,?,?)')
    .run(f.category_id, f.name, f.description, f.price, f.image_url, f.available);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/admin/items/:id', adminOnly, upload.single('image'), (req, res) => {
  const existing = db.prepare('SELECT * FROM menu_items WHERE id=?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Item not found' });
  const f = itemFields(req, existing);
  if (!validItem(f)) return res.status(400).json({ error: 'Name, category and a valid price are required' });
  db.prepare('UPDATE menu_items SET category_id=?,name=?,description=?,price=?,image_url=?,available=? WHERE id=?')
    .run(f.category_id, f.name, f.description, f.price, f.image_url, f.available, req.params.id);
  res.json({ ok: true });
});
app.patch('/api/admin/items/:id/availability', adminOnly, (req, res) => {
  db.prepare('UPDATE menu_items SET available=? WHERE id=?').run(req.body?.available ? 1 : 0, req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/items/:id', adminOnly, (req, res) => {
  db.prepare('DELETE FROM menu_items WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- admin: tables ----------
app.get('/api/admin/tables', adminOnly, (_req, res) => {
  res.json(db.prepare('SELECT * FROM dining_tables ORDER BY number').all());
});
app.post('/api/admin/tables', adminOnly, (req, res) => {
  const number = Number(req.body?.number);
  if (!Number.isInteger(number) || number < 1) return res.status(400).json({ error: 'Enter a table number' });
  try {
    db.prepare('INSERT INTO dining_tables(number,token) VALUES(?,?)').run(number, newToken());
    res.status(201).json({ ok: true });
  } catch {
    res.status(400).json({ error: `Table ${number} already exists` });
  }
});
app.delete('/api/admin/tables/:id', adminOnly, (req, res) => {
  try {
    db.prepare('DELETE FROM dining_tables WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'This table has order history and cannot be deleted' });
  }
});

const PORT = Number(process.env.PORT) || 4000;
server.listen(PORT, () => console.log(`API + sockets on http://localhost:${PORT}`));
