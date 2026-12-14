"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const multer_1 = __importDefault(require("multer"));
const socket_io_1 = require("socket.io");
const db_1 = __importStar(require("./db"));
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const VAT_RATE = 0.05;
const STATUSES = ['Received', 'Preparing', 'Ready', 'Served'];
// Which roles may move an order INTO each status
const WHO_CAN_SET = {
    Received: [], Preparing: ['kitchen', 'admin'], Ready: ['kitchen', 'admin'], Served: ['waiter', 'admin'],
};
const app = (0, express_1.default)();
const server = http_1.default.createServer(app);
const io = new socket_io_1.Server(server, { cors: { origin: '*' } });
app.use((0, cors_1.default)());
app.use(express_1.default.json());
const uploadDir = path_1.default.join(__dirname, '..', 'uploads');
fs_1.default.mkdirSync(uploadDir, { recursive: true });
app.use('/uploads', express_1.default.static(uploadDir));
const upload = (0, multer_1.default)({
    storage: multer_1.default.diskStorage({
        destination: uploadDir,
        filename: (_req, file, cb) => cb(null, Date.now() + path_1.default.extname(file.originalname)),
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
});
// ---------- helpers ----------
function auth(...roles) {
    return (req, res, next) => {
        const h = req.headers.authorization;
        if (!h?.startsWith('Bearer '))
            return res.status(401).json({ error: 'Please log in' });
        try {
            const u = jsonwebtoken_1.default.verify(h.slice(7), JWT_SECRET);
            if (roles.length && !roles.includes(u.role))
                return res.status(403).json({ error: 'Not allowed for your role' });
            req.user = u;
            next();
        }
        catch {
            res.status(401).json({ error: 'Session expired, please log in again' });
        }
    };
}
function getOrder(id) {
    const o = db_1.default.prepare('SELECT o.*, t.number AS table_number FROM orders o JOIN dining_tables t ON t.id=o.table_id WHERE o.id=?').get(id);
    if (!o)
        return null;
    o.items = db_1.default.prepare('SELECT * FROM order_items WHERE order_id=?').all(id);
    o.payment_method = db_1.default.prepare('SELECT method FROM order_payment_preferences WHERE order_id=?').get(id)?.method || null;
    o.total = o.items.reduce((s, i) => s + i.price * i.qty, 0);
    return o;
}
function billFor(tableId) {
    const t = db_1.default.prepare('SELECT * FROM dining_tables WHERE id=?').get(tableId);
    const ids = db_1.default.prepare('SELECT id FROM orders WHERE table_id=? AND paid=0 ORDER BY id').all(tableId);
    const orders = ids.map((r) => getOrder(r.id));
    const subtotal = orders.reduce((s, o) => s + o.total, 0);
    const vat = +(subtotal * VAT_RATE).toFixed(2);
    return { table_id: tableId, table_number: t.number, orders, subtotal, vat, total: subtotal + vat };
}
function broadcast(order, event) {
    io.to('staff').emit(event, order);
    io.to(`order:${order.id}`).emit('order:update', order);
}
// ---------- realtime ----------
io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (token) {
        try {
            jsonwebtoken_1.default.verify(token, JWT_SECRET);
            socket.join('staff');
        }
        catch { /* treat as customer */ }
    }
    next();
});
io.on('connection', (socket) => {
    socket.on('track', (orderId) => socket.join(`order:${Number(orderId)}`));
});
// ---------- auth ----------
app.post('/api/login', (req, res) => {
    const { username, password } = req.body || {};
    const u = db_1.default.prepare('SELECT * FROM users WHERE username=?').get(username);
    if (!u || !bcryptjs_1.default.compareSync(String(password || ''), u.password_hash))
        return res.status(401).json({ error: 'Wrong username or password' });
    const token = jsonwebtoken_1.default.sign({ id: u.id, username: u.username, role: u.role }, JWT_SECRET, { expiresIn: '12h' });
    res.json({ token, username: u.username, role: u.role });
});
// ---------- customer (no account) ----------
app.get('/api/menu/:token', (req, res) => {
    const table = db_1.default.prepare('SELECT id, number FROM dining_tables WHERE token=?').get(req.params.token);
    if (!table)
        return res.status(404).json({ error: 'This QR code is not valid' });
    res.json({
        table,
        categories: db_1.default.prepare('SELECT * FROM categories ORDER BY id').all(),
        items: db_1.default.prepare('SELECT * FROM menu_items ORDER BY id').all(),
        pay_first: db_1.default.prepare('SELECT value FROM app_settings WHERE key=?').get('pay_first').value === '1',
    });
});
app.post('/api/orders', (req, res) => {
    const { token, items } = req.body || {};
    const table = db_1.default.prepare('SELECT * FROM dining_tables WHERE token=?').get(token);
    if (!table)
        return res.status(404).json({ error: 'Invalid table' });
    if (!Array.isArray(items) || !items.length)
        return res.status(400).json({ error: 'Your cart is empty' });
    const payFirst = db_1.default.prepare('SELECT value FROM app_settings WHERE key=?').get('pay_first').value === '1';
    const method = req.body?.paymentMethod;
    const paymentMethods = ['cash', 'mobile_banking', 'card'];
    if (payFirst && !paymentMethods.includes(method))
        return res.status(400).json({ error: 'Choose a payment method before placing your order' });
    const create = db_1.default.transaction(() => {
        const oid = Number(db_1.default.prepare('INSERT INTO orders(table_id) VALUES(?)').run(table.id).lastInsertRowid);
        for (const it of items) {
            const m = db_1.default.prepare('SELECT * FROM menu_items WHERE id=?').get(it.itemId);
            if (!m || !m.available)
                throw new Error(`${m?.name ?? 'An item'} is not available right now`);
            const qty = Math.min(20, Math.max(1, Number(it.qty) || 1));
            db_1.default.prepare('INSERT INTO order_items(order_id,item_id,name,price,qty,note) VALUES(?,?,?,?,?,?)')
                .run(oid, m.id, m.name, m.price, qty, String(it.note || '').slice(0, 200));
        }
        if (payFirst) {
            db_1.default.prepare('INSERT INTO order_payment_preferences(order_id,method) VALUES(?,?)').run(oid, method);
        }
        return oid;
    });
    try {
        const order = getOrder(create());
        broadcast(order, 'order:new');
        res.status(201).json(order);
    }
    catch (e) {
        res.status(400).json({ error: e.message });
    }
});
app.get('/api/track/:id', (req, res) => {
    const o = getOrder(Number(req.params.id));
    if (!o)
        return res.status(404).json({ error: 'Order not found' });
    const feedback = db_1.default.prepare('SELECT rating, suggestion FROM order_feedback WHERE order_id=?').get(o.id);
    res.json({ ...o, feedback: feedback || null });
});
app.post('/api/feedback/:id', (req, res) => {
    const orderId = Number(req.params.id);
    const rating = Number(req.body?.rating);
    const suggestion = typeof req.body?.suggestion === 'string' ? req.body.suggestion.trim() : '';
    const token = String(req.body?.token || '');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5)
        return res.status(400).json({ error: 'Rating must be between 1 and 5' });
    if (suggestion.length > 1000)
        return res.status(400).json({ error: 'Suggestion must be 1000 characters or fewer' });
    const order = db_1.default.prepare(`SELECT o.id, o.status FROM orders o
     JOIN dining_tables t ON t.id=o.table_id
     WHERE o.id=? AND t.token=?`).get(orderId, token);
    if (!order)
        return res.status(404).json({ error: 'Order not found for this table' });
    if (order.status !== 'Served')
        return res.status(409).json({ error: 'Feedback is available after your order is served' });
    if (db_1.default.prepare('SELECT 1 FROM order_feedback WHERE order_id=?').get(orderId))
        return res.status(409).json({ error: 'Feedback has already been submitted for this order' });
    const result = db_1.default.prepare('INSERT INTO order_feedback(order_id,rating,suggestion) VALUES(?,?,?) ON CONFLICT(order_id) DO NOTHING').run(orderId, rating, suggestion);
    if (!result.changes)
        return res.status(409).json({ error: 'Feedback has already been submitted for this order' });
    res.status(201).json({ rating, suggestion });
});
// ---------- staff: orders ----------
app.get('/api/orders', auth('admin', 'kitchen', 'waiter'), (req, res) => {
    const where = req.query.scope === 'all' ? '' : "WHERE status != 'Served'";
    const ids = db_1.default.prepare(`SELECT id FROM orders ${where} ORDER BY id ${where ? 'ASC' : 'DESC'}`).all();
    res.json(ids.map((r) => getOrder(r.id)));
});
app.patch('/api/orders/:id/status', auth('admin', 'kitchen', 'waiter'), (req, res) => {
    const status = req.body?.status;
    if (!STATUSES.includes(status))
        return res.status(400).json({ error: 'Unknown status' });
    if (!WHO_CAN_SET[status].includes(req.user.role))
        return res.status(403).json({ error: `Your role cannot set "${status}"` });
    const id = Number(req.params.id);
    if (!getOrder(id))
        return res.status(404).json({ error: 'Order not found' });
    db_1.default.prepare('UPDATE orders SET status=? WHERE id=?').run(status, id);
    const order = getOrder(id);
    broadcast(order, 'order:update');
    res.json(order);
});
// ---------- staff: bills ----------
app.get('/api/bills', auth('admin', 'waiter'), (_req, res) => {
    const rows = db_1.default.prepare('SELECT DISTINCT table_id FROM orders WHERE paid=0').all();
    res.json(rows.map((r) => billFor(r.table_id)));
});
app.post('/api/bills/:tableId/pay', auth('admin', 'waiter'), (req, res) => {
    db_1.default.prepare('UPDATE orders SET paid=1 WHERE table_id=? AND paid=0').run(Number(req.params.tableId));
    res.json({ ok: true });
});
// ---------- admin: menu ----------
const adminOnly = auth('admin');
app.get('/api/admin/settings/payment', adminOnly, (_req, res) => {
    const setting = db_1.default.prepare('SELECT value FROM app_settings WHERE key=?').get('pay_first');
    res.json({ pay_first: setting.value === '1' });
});
app.put('/api/admin/settings/payment', adminOnly, (req, res) => {
    if (typeof req.body?.pay_first !== 'boolean')
        return res.status(400).json({ error: 'pay_first must be a boolean' });
    db_1.default.prepare('UPDATE app_settings SET value=? WHERE key=?').run(req.body.pay_first ? '1' : '0', 'pay_first');
    res.json({ pay_first: req.body.pay_first });
});
app.get('/api/admin/feedback', adminOnly, (_req, res) => {
    const feedback = db_1.default.prepare(`SELECT f.id, f.order_id, f.rating, f.suggestion, f.created_at, t.number AS table_number
     FROM order_feedback f
     JOIN orders o ON o.id=f.order_id
     JOIN dining_tables t ON t.id=o.table_id
     ORDER BY f.created_at DESC, f.id DESC`).all();
    res.json(feedback);
});
app.get('/api/admin/menu', adminOnly, (_req, res) => {
    res.json({
        categories: db_1.default.prepare('SELECT * FROM categories ORDER BY id').all(),
        items: db_1.default.prepare('SELECT * FROM menu_items ORDER BY id').all(),
    });
});
app.post('/api/admin/categories', adminOnly, (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name)
        return res.status(400).json({ error: 'Category name is required' });
    res.status(201).json({ id: Number(db_1.default.prepare('INSERT INTO categories(name) VALUES(?)').run(name).lastInsertRowid) });
});
app.put('/api/admin/categories/:id', adminOnly, (req, res) => {
    db_1.default.prepare('UPDATE categories SET name=? WHERE id=?').run(String(req.body?.name || '').trim(), req.params.id);
    res.json({ ok: true });
});
app.delete('/api/admin/categories/:id', adminOnly, (req, res) => {
    db_1.default.prepare('DELETE FROM categories WHERE id=?').run(req.params.id); // its items are removed too
    res.json({ ok: true });
});
function itemFields(req, existing) {
    const b = req.body;
    const file = req.file;
    return {
        category_id: Number(b.category_id),
        name: String(b.name || '').trim(),
        description: String(b.description || ''),
        price: Number(b.price),
        available: b.available === 'false' || b.available === '0' ? 0 : 1,
        image_url: file ? `/uploads/${file.filename}` : (b.image_url ?? existing?.image_url ?? null) || null,
    };
}
function validItem(f) {
    return f.name && f.category_id && Number.isFinite(f.price) && f.price >= 0;
}
app.post('/api/admin/items', adminOnly, upload.single('image'), (req, res) => {
    const f = itemFields(req);
    if (!validItem(f))
        return res.status(400).json({ error: 'Name, category and a valid price are required' });
    const r = db_1.default.prepare('INSERT INTO menu_items(category_id,name,description,price,image_url,available) VALUES(?,?,?,?,?,?)')
        .run(f.category_id, f.name, f.description, f.price, f.image_url, f.available);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/admin/items/:id', adminOnly, upload.single('image'), (req, res) => {
    const existing = db_1.default.prepare('SELECT * FROM menu_items WHERE id=?').get(req.params.id);
    if (!existing)
        return res.status(404).json({ error: 'Item not found' });
    const f = itemFields(req, existing);
    if (!validItem(f))
        return res.status(400).json({ error: 'Name, category and a valid price are required' });
    db_1.default.prepare('UPDATE menu_items SET category_id=?,name=?,description=?,price=?,image_url=?,available=? WHERE id=?')
        .run(f.category_id, f.name, f.description, f.price, f.image_url, f.available, req.params.id);
    res.json({ ok: true });
});
app.patch('/api/admin/items/:id/availability', adminOnly, (req, res) => {
    db_1.default.prepare('UPDATE menu_items SET available=? WHERE id=?').run(req.body?.available ? 1 : 0, req.params.id);
    res.json({ ok: true });
});
app.delete('/api/admin/items/:id', adminOnly, (req, res) => {
    db_1.default.prepare('DELETE FROM menu_items WHERE id=?').run(req.params.id);
    res.json({ ok: true });
});
// ---------- admin: tables ----------
app.get('/api/admin/tables', adminOnly, (_req, res) => {
    res.json(db_1.default.prepare('SELECT * FROM dining_tables ORDER BY number').all());
});
app.post('/api/admin/tables', adminOnly, (req, res) => {
    const number = Number(req.body?.number);
    if (!Number.isInteger(number) || number < 1)
        return res.status(400).json({ error: 'Enter a table number' });
    try {
        db_1.default.prepare('INSERT INTO dining_tables(number,token) VALUES(?,?)').run(number, (0, db_1.newToken)());
        res.status(201).json({ ok: true });
    }
    catch {
        res.status(400).json({ error: `Table ${number} already exists` });
    }
});
app.delete('/api/admin/tables/:id', adminOnly, (req, res) => {
    try {
        db_1.default.prepare('DELETE FROM dining_tables WHERE id=?').run(req.params.id);
        res.json({ ok: true });
    }
    catch {
        res.status(400).json({ error: 'This table has order history and cannot be deleted' });
    }
});
const PORT = Number(process.env.PORT) || 4000;
server.listen(PORT, () => console.log(`API + sockets on http://localhost:${PORT}`));
