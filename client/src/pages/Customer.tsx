import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, connectSocket, money } from '../api';
import { Category, MenuItem, Order, PAYMENT_METHODS, PAYMENT_METHOD_LABELS, PaymentMethod, STATUSES } from '../types';

interface CartLine { item: MenuItem; qty: number; note: string }
interface MenuData {
  table: { id: number; number: number };
  categories: Category[];
  items: MenuItem[];
  pay_first: boolean;
}
const QUICK_NOTES = ['No onion', 'Extra spicy', 'Less spicy', 'No ice', 'Less sugar'];

function Tracker({ id, token }: { id: number; token: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [rating, setRating] = useState(0);
  const [suggestion, setSuggestion] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  useEffect(() => {
    api<Order>(`/track/${id}`).then(setOrder).catch(() => {});
    const socket = connectSocket();
    socket.on('connect', () => socket.emit('track', id));
    socket.on('order:update', (o: Order) => o.id === id && setOrder(o));
    return () => { socket.disconnect(); };
  }, [id]);
  if (!order) return null;
  const step = STATUSES.indexOf(order.status);
  const submitFeedback = async () => {
    setSubmittingFeedback(true);
    setFeedbackError('');
    try {
      const feedback = await api<{ rating: number; suggestion: string }>(`/feedback/${id}`, {
        method: 'POST',
        body: { token, rating, suggestion },
      });
      setOrder({ ...order, feedback });
    } catch (e: any) {
      setFeedbackError(e.message);
    } finally {
      setSubmittingFeedback(false);
    }
  };
  return (
    <div className="panel tracker-card">
      <div className="row"><strong>Order #{order.id}</strong><span>{money(order.total)}</span></div>
      {order.payment_method && (
        <p className="muted small-text">
          Selected payment: {PAYMENT_METHOD_LABELS[order.payment_method]} · payment is not processed online
        </p>
      )}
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
      {order.status === 'Served' && (
        <section className="feedback-form">
          <h3>How was your meal?</h3>
          {order.feedback ? (
            <p className="muted">Thank you for your {order.feedback.rating}-star rating! Your feedback has been received.</p>
          ) : (
            <>
              <p className="muted small-text">We’d love your rating and suggestions.</p>
              <fieldset className="rating-picker">
                <legend>Your rating</legend>
                {[1, 2, 3, 4, 5].map((value) => (
                  <label key={value} className={`rating-option ${rating >= value ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name={`rating-${id}`}
                      value={value}
                      checked={rating === value}
                      onChange={() => setRating(value)}
                    />
                    <span aria-hidden="true">★</span>
                    <span className="sr-only">{value} {value === 1 ? 'star' : 'stars'}</span>
                  </label>
                ))}
              </fieldset>
              <label>Suggestion (optional)
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={suggestion}
                  placeholder="Tell us what you enjoyed or how we can improve."
                  onChange={(event) => setSuggestion(event.target.value)}
                />
              </label>
              {feedbackError && <p className="error">{feedbackError}</p>}
              <button className="btn primary" disabled={!rating || submittingFeedback} onClick={submitFeedback}>
                {submittingFeedback ? 'Sending…' : 'Send feedback'}
              </button>
            </>
          )}
        </section>
      )}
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
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [orderIds, setOrderIds] = useState<number[]>(() => JSON.parse(localStorage.getItem(storeKey) || '[]'));
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    api<MenuData>(`/menu/${token}`)
      .then((d) => { setData(d); setCat(d.categories[0]?.id ?? null); })
      .catch((e) => setError(e.message));
  }, [token]);

  const total = useMemo(() => cart.reduce((s, l) => s + l.item.price * l.qty, 0), [cart]);
  const count = cart.reduce((s, l) => s + l.qty, 0);
  const payFirst = data?.pay_first ?? false;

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
        body: {
          token,
          items: cart.map((l) => ({ itemId: l.item.id, qty: l.qty, note: l.note })),
          ...(payFirst ? { paymentMethod } : {}),
        },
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
          {payFirst && (
            <section className="payment-choice">
              <h3>Choose a payment method</h3>
              <p className="muted small-text">Payment is not processed online. Staff will collect and confirm it.</p>
              <div className="payment-methods">
                {PAYMENT_METHODS.map((method) => (
                  <label key={method.value} className={`payment-method ${paymentMethod === method.value ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="payment-method"
                      value={method.value}
                      checked={paymentMethod === method.value}
                      onChange={() => setPaymentMethod(method.value)}
                    />
                    {method.label}
                  </label>
                ))}
              </div>
            </section>
          )}
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button className="btn" onClick={() => setView('menu')}>Add more</button>
            <button className="btn primary" disabled={!cart.length || placing || (payFirst && !paymentMethod)} onClick={place}>
              {placing ? 'Placing…' : 'Place order'}
            </button>
          </div>
        </div>
      )}

      {view === 'orders' && (
        <div className="stack">
          {!orderIds.length && <p className="muted">You have not placed an order yet.</p>}
          {orderIds.map((id) => <Tracker key={id} id={id} token={token || ''} />)}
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
