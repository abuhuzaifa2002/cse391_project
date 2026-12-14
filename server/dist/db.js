"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.newToken = void 0;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const crypto_1 = __importDefault(require("crypto"));
const path_1 = __importDefault(require("path"));
const db = new better_sqlite3_1.default(path_1.default.join(__dirname, '..', 'restaurant.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','kitchen','waiter')));
CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS menu_items(
  id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL, description TEXT DEFAULT '', price REAL NOT NULL, image_url TEXT,
  available INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS dining_tables(id INTEGER PRIMARY KEY, number INTEGER UNIQUE NOT NULL, token TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY, table_id INTEGER NOT NULL REFERENCES dining_tables(id),
  status TEXT NOT NULL DEFAULT 'Received', paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS order_items(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id INTEGER, name TEXT NOT NULL, price REAL NOT NULL, qty INTEGER NOT NULL, note TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS order_feedback(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), suggestion TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS app_settings(
  key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS order_payment_preferences(
  order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK(method IN ('cash','mobile_banking','card')));
`);
db.prepare('INSERT OR IGNORE INTO app_settings(key,value) VALUES(?,?)').run('pay_first', '0');
const newToken = () => crypto_1.default.randomBytes(6).toString('hex');
exports.newToken = newToken;
// ---- Seed data (runs only on first start) ----
if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
    const u = db.prepare('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)');
    u.run('admin', bcryptjs_1.default.hashSync('admin123', 10), 'admin');
    u.run('kitchen', bcryptjs_1.default.hashSync('kitchen123', 10), 'kitchen');
    u.run('waiter', bcryptjs_1.default.hashSync('waiter123', 10), 'waiter');
    const cat = db.prepare('INSERT INTO categories(name) VALUES(?)');
    const starters = Number(cat.run('Starters').lastInsertRowid);
    const mains = Number(cat.run('Main Course').lastInsertRowid);
    const drinks = Number(cat.run('Drinks').lastInsertRowid);
    const item = db.prepare('INSERT INTO menu_items(category_id,name,description,price) VALUES(?,?,?,?)');
    item.run(starters, 'Chicken Soup', 'Clear broth with shredded chicken and herbs', 180);
    item.run(starters, 'Spring Rolls', 'Crispy vegetable rolls with sweet chili dip', 220);
    item.run(mains, 'Chicken Biryani', 'Fragrant basmati rice with spiced chicken', 350);
    item.run(mains, 'Beef Tehari', 'Mustard-oil rice with tender beef', 380);
    item.run(mains, 'Grilled Fish', 'Seasonal fish with lemon butter', 420);
    item.run(drinks, 'Mango Lassi', 'Chilled yogurt and mango blend', 120);
    item.run(drinks, 'Lemon Mint Cooler', 'Fresh lime, mint and soda', 90);
    const t = db.prepare('INSERT INTO dining_tables(number,token) VALUES(?,?)');
    for (let n = 1; n <= 5; n++)
        t.run(n, (0, exports.newToken)());
}
exports.default = db;
