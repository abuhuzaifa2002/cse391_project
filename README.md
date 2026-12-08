# QR Table-Ordering System (React + TypeScript)

**Stack:** React 18 + TypeScript + Vite (client) · Node.js + Express + TypeScript (server) ·
SQLite (better-sqlite3) · Socket.IO (real-time) · JWT auth (roles) · qrcode.react

## Run it
Requires Node.js 18+.

    npm run install:all     # installs root, server and client packages
    npm run dev             # server on :4000, client on :5173

Open the admin page using your PC's Wi-Fi address (e.g. http://192.168.1.20:5173/login), NOT localhost,
so the generated QR codes work when scanned by a phone on the same network.

## Demo accounts (created on first start)
| Role    | Username | Password   | Can do |
|---------|----------|------------|--------|
| admin   | admin    | admin123   | everything: menu, tables/QR, bills, history, all status changes |
| kitchen | kitchen  | kitchen123 | live orders → Preparing / Ready |
| waiter  | waiter   | waiter123  | live orders → Served, bills, history |

Customers need no account: scan a table QR (or open `/t/<token>` from Admin → Tables).

## Feature map
| Feature | Where |
|---|---|
| Browse menu by category, notes/customizations, place order (no login) | `client/src/pages/Customer.tsx` |
| Live order status (Received → Preparing → Ready → Served) | `Customer.tsx` (Tracker) + Socket.IO room `order:<id>` |
| Real-time kitchen display grouped by table | `pages/Kitchen.tsx` + socket event `order:new` |
| Menu CRUD, image upload, availability toggle, categories | `pages/Admin.tsx` → `/api/admin/*` |
| Table management + QR generation | `pages/Admin.tsx` (Tables & QR codes) |
| Staff login with roles | `pages/Login.tsx`, `server/src/index.ts` (`auth()` middleware) |
| Order history, per-table bill/receipt (5% VAT), mark paid, print | `pages/Orders.tsx` |

## Database (SQLite, auto-created: `server/restaurant.db`)
users · categories · menu_items · dining_tables(token = QR secret) · orders · order_items
(order_items copies name and price at order time, so old receipts stay correct if the menu changes).

## Notes
- Change `JWT_SECRET` (env var) before any real deployment.
- Customers track orders via ids stored in their browser's localStorage per table.
- To reset all data, stop the server and delete `server/restaurant.db`.
