import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, connectSocket, money } from '../api';
import { Category, MenuItem, Order, STATUSES } from '../types';

interface CartLine { item: MenuItem; qty: number; note: string }
interface MenuData { table: { id: number; number: number }; categories: Category[]; items: MenuItem[] }
const QUICK_NOTES = ['No onion', 'Extra spicy', 'Less spicy', 'No ice', 'Less sugar'];

function Tracker({ id }: { id: number }) {
  const [order, setOrder] = useState<Order | null>(null);
  useEffect(() => {
    api<Order>(`/track/${id}`).then(setOrder).catch(() => {});
    const socket = connectSocket();
    socket.on('connect', () => socket.emit('track', id));
    socket.on('order:update', (o: Order) => o.id === id && setOrder(o));
    return () => { socket.disconnect(); };
  }, [id]);
  if (!order) return null;
  const step = STATUSES.indexOf(order.status);
  return (
    <div className="panel">
      <div className="row"><strong>Order #{order.id}</strong><span>{money(order.total)}</span></div>
      <ol className="steps">
        {STATUSES.map((s, i) => (
          <li key={s} className={i < step ? 'done' : i === step ? 'current' : ''}>{s}</li>
        ))}
      </ol>
      <ul className="plain">
        {order.items.map((i) => (
          <li key={i.id}>{i.qty}× {i.name}{i.note && <span className="muted"> ({i.note})</span>}</li>
        ))}
      </ul>
    </div>
  );
}

export default function Customer() {
  const { token } = useParams();
  const storeKey = `orders:${token}`;
  const [data, setData] = useState<MenuData | null>(null);
  const [error, setError] = useState('');
  const [cat, setCat] = useState<number | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [picking, setPicking] = useState<MenuItem | null>(null);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [view, setView] = useState<'menu' | 'cart' | 'orders'>('menu');
  const [orderIds, setOrderIds] = useState<number[]>(() => JSON.parse(localStorage.getItem(storeKey) || '[]'));
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    api<MenuData>(`/menu/${token}`)
      .then((d) => { setData(d); setCat(d.categories[0]?.id ?? null); })
      .catch((e) => setError(e.message));
  }, [token]);

  const total = useMemo(() => cart.reduce((s, l) => s + l.item.price * l.qty, 0), [cart]);
  const count = cart.reduce((s, l) => s + l.qty, 0);

  const openPicker = (item: MenuItem) => { setPicking(item); setQty(1); setNote(''); };
  const addToCart = () => {
    if (!picking) return;
    setCart((c) => [...c, { item: picking, qty, note: note.trim() }]);
    setPicking(null);
  };
  const place = async () => {
    setPlacing(true);
    setError('');
    try {
      const o = await api<Order>('/orders', {
        method: 'POST',
        body: { token, items: cart.map((l) => ({ itemId: l.item.id, qty: l.qty, note: l.note })) },
      });
      const ids = [o.id, ...orderIds];
      setOrderIds(ids);
      localStorage.setItem(storeKey, JSON.stringify(ids));
      setCart([]);
      setView('orders');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPlacing(false);
    }
  };

  if (error && !data) return <div className="container"><p className="error">{error}</p></div>;
  if (!data) return <div className="container"><p className="muted">Loading menu…</p></div>;

  return (
    <div className="container customer">
      <header className="cust-head">
        <h1>Table {data.table.number}</h1>
        <div className="tabs">
          <button className={view !== 'orders' ? 'on' : ''} onClick={() => setView('menu')}>Menu</button>
          <button className={view === 'orders' ? 'on' : ''} onClick={() => setView('orders')}>
            My orders{orderIds.length ? ` (${orderIds.length})` : ''}
          </button>
        </div>
      </header>

      {view === 'menu' && (
        <>
          <div className="chips sticky">
            {data.categories.map((c) => (
              <button key={c.id} className={`chip ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>{c.name}</button>
            ))}
          </div>
          <div className="menu-list">
            {data.items.filter((i) => i.category_id === cat).map((i) => (
              <div key={i.id} className={`dish ${i.available ? '' : 'off'}`}>
                {i.image_url && <img src={i.image_url} alt={i.name} />}
                <div className="dish-body">
                  <strong>{i.name}</strong>
                  <p className="muted">{i.description}</p>
                  <div className="row">
                    <span>{money(i.price)}</span>
                    {i.available
                      ? <button className="btn small primary" onClick={() => openPicker(i)}>Add</button>
                      : <span className="muted">Sold out</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {count > 0 && (
            <button className="cartbar" onClick={() => setView('cart')}>
              <span>View cart ({count})</span><span>{money(total)}</span>
            </button>
          )}
        </>
      )}

      {view === 'cart' && (
        <div className="panel">
          <h2>Your cart</h2>
          {cart.map((l, idx) => (
            <div key={idx} className="row cart-line">
              <div>
                <b>{l.qty}×</b> {l.item.name}
                {l.note && <div className="note">Note: {l.note}</div>}
              </div>
              <div>
                {money(l.item.price * l.qty)}{' '}
                <button className="btn small" onClick={() => setCart((c) => c.filter((_, i) => i !== idx))}>Remove</button>
              </div>
            </div>
          ))}
          {!cart.length && <p className="muted">Your cart is empty.</p>}
          <div className="row total"><strong>Total</strong><strong>{money(total)}</strong></div>
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button className="btn" onClick={() => setView('menu')}>Add more</button>
            <button className="btn primary" disabled={!cart.length || placing} onClick={place}>
              {placing ? 'Placing…' : 'Place order'}
            </button>
          </div>
        </div>
      )}

      {view === 'orders' && (
        <div className="stack">
          {!orderIds.length && <p className="muted">You have not placed an order yet.</p>}
          {orderIds.map((id) => <Tracker key={id} id={id} />)}
        </div>
      )}

      {picking && (
        <div className="modal-bg" onClick={() => setPicking(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{picking.name}</h2>
            <p className="muted">{money(picking.price)} each</p>
            <div className="qty">
              <button className="btn" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
              <b>{qty}</b>
              <button className="btn" onClick={() => setQty((q) => Math.min(20, q + 1))}>+</button>
            </div>
            <label>Special requests
              <textarea rows={2} maxLength={200} value={note} placeholder="e.g. no onion, extra spicy"
                onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="chips">
              {QUICK_NOTES.map((q) => (
                <button key={q} className="chip" onClick={() => setNote((n) => (n ? `${n}, ${q}` : q))}>{q}</button>
              ))}
            </div>
            <div className="row">
              <button className="btn" onClick={() => setPicking(null)}>Cancel</button>
              <button className="btn primary" onClick={addToCart}>Add · {money(picking.price * qty)}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
