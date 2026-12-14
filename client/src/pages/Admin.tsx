import { FormEvent, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, money } from '../api';
import { Category, CustomerFeedback, DiningTable, MenuItem, Order } from '../types';

const blank = { name: '', description: '', price: '', category_id: '', available: true, image_url: '' };

function MenuAdmin() {
  const [cats, setCats] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [form, setForm] = useState(blank);
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [newCat, setNewCat] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const d = await api<{ categories: Category[]; items: MenuItem[] }>('/admin/menu');
    setCats(d.categories);
    setItems(d.items);
  };
  useEffect(() => { load(); }, []);

  const run = async (fn: () => Promise<unknown>) => {
    try { setMsg(''); await fn(); await load(); } catch (e: any) { setMsg(e.message); }
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const f = new FormData();
      Object.entries(form).forEach(([k, v]) => f.append(k, String(v)));
      if (file) f.append('image', file);
      await api(editing ? `/admin/items/${editing}` : '/admin/items', { method: editing ? 'PUT' : 'POST', form: f });
      setForm(blank); setFile(null); setEditing(null);
    });
  };
  const edit = (i: MenuItem) => {
    setEditing(i.id);
    setFile(null);
    setForm({
      name: i.name, description: i.description, price: String(i.price),
      category_id: String(i.category_id), available: !!i.available, image_url: i.image_url || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="stack">
      {msg && <p className="error">{msg}</p>}

      <section className="panel">
        <h2>Categories</h2>
        <div className="chips">
          {cats.map((c) => (
            <span key={c.id} className="chip static">
              {c.name}{' '}
              <button className="link" onClick={() => {
                const name = prompt('Rename category', c.name);
                if (name) run(() => api(`/admin/categories/${c.id}`, { method: 'PUT', body: { name } }));
              }}>Rename</button>
              <button className="link danger" onClick={() => {
                if (confirm(`Delete "${c.name}" and all its items?`)) run(() => api(`/admin/categories/${c.id}`, { method: 'DELETE' }));
              }}>Delete</button>
            </span>
          ))}
        </div>
        <div className="row inline">
          <input placeholder="New category name" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <button className="btn primary" onClick={() => newCat.trim() && run(async () => {
            await api('/admin/categories', { method: 'POST', body: { name: newCat } });
            setNewCat('');
          })}>Add category</button>
        </div>
      </section>

      <form className="panel form-grid" onSubmit={save}>
        <h2>{editing ? 'Edit item' : 'New item'}</h2>
        <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>Price (৳)<input required type="number" min="0" step="0.01" value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
        <label>Category
          <select required value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
            <option value="">Choose…</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Image<input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
        <label className="span2">Description
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={form.available}
          onChange={(e) => setForm({ ...form, available: e.target.checked })} /> Available to order</label>
        <div className="row inline">
          <button className="btn primary" type="submit">{editing ? 'Save changes' : 'Add item'}</button>
          {editing && <button type="button" className="btn" onClick={() => { setEditing(null); setForm(blank); }}>Cancel</button>}
        </div>
      </form>

      <section className="panel">
        <h2>Menu items</h2>
        <div className="scroll">
          <table>
            <thead><tr><th></th><th>Item</th><th>Category</th><th>Price</th><th>Available</th><th></th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td>{i.image_url && <img className="thumb" src={i.image_url} alt="" />}</td>
                  <td>{i.name}</td>
                  <td>{cats.find((c) => c.id === i.category_id)?.name}</td>
                  <td>{money(i.price)}</td>
                  <td>
                    <input type="checkbox" checked={!!i.available} aria-label={`${i.name} available`}
                      onChange={(e) => run(() => api(`/admin/items/${i.id}/availability`, { method: 'PATCH', body: { available: e.target.checked } }))} />
                  </td>
                  <td>
                    <button className="btn small" onClick={() => edit(i)}>Edit</button>{' '}
                    <button className="btn small danger" onClick={() => confirm(`Delete ${i.name}?`) && run(() => api(`/admin/items/${i.id}`, { method: 'DELETE' }))}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function TablesAdmin() {
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [number, setNumber] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => api<DiningTable[]>('/admin/tables').then(setTables);
  useEffect(() => { load(); }, []);

  const add = async () => {
    try { setMsg(''); await api('/admin/tables', { method: 'POST', body: { number } }); setNumber(''); load(); }
    catch (e: any) { setMsg(e.message); }
  };
  const remove = async (t: DiningTable) => {
    if (!confirm(`Delete table ${t.number}?`)) return;
    try { setMsg(''); await api(`/admin/tables/${t.id}`, { method: 'DELETE' }); load(); }
    catch (e: any) { setMsg(e.message); }
  };

  return (
    <div className="stack">
      <section className="panel no-print">
        <h2>Tables</h2>
        <p className="muted">QR codes point to {location.origin}. Open this admin page using your PC's network address
          (not localhost) so phones can scan them.</p>
        <div className="row inline">
          <input type="number" min="1" placeholder="Table number" value={number} onChange={(e) => setNumber(e.target.value)} />
          <button className="btn primary" onClick={add}>Add table</button>
          <button className="btn" onClick={() => window.print()}>Print all QR codes</button>
        </div>
        {msg && <p className="error">{msg}</p>}
      </section>
      <div className="qr-grid">
        {tables.map((t) => (
          <div key={t.id} className="panel qr-card">
            <h3>Table {t.number}</h3>
            <QRCodeSVG value={`${location.origin}/t/${t.token}`} size={160} />
            <a href={`/t/${t.token}`} target="_blank" rel="noreferrer">Open customer page</a>
            <p className="muted small-text">Scan to order</p>
            <button className="btn small danger no-print" onClick={() => remove(t)}>Delete</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function PaymentSettings() {
  const [payFirst, setPayFirst] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api<{ pay_first: boolean }>('/admin/settings/payment')
      .then((settings) => { if (active) setPayFirst(settings.pay_first); })
      .catch((e: Error) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const settings = await api<{ pay_first: boolean }>('/admin/settings/payment', {
        method: 'PUT',
        body: { pay_first: payFirst },
      });
      setPayFirst(settings.pay_first);
      setMessage('Payment setting saved.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel payment-settings">
      <h2>Customer payment option</h2>
      <p className="muted">When enabled, customers must choose a payment method before placing an order.</p>
      {loading ? <p className="muted">Loading setting…</p> : (
        <>
          <label className="check">
            <input type="checkbox" checked={payFirst} onChange={(event) => setPayFirst(event.target.checked)} />
            Require payment method before order
          </label>
          {payFirst && <p className="muted small-text">Customers can select cash, mobile banking, or card. Payments are not processed online; staff must collect and confirm payment.</p>}
          {error && <p className="error">{error}</p>}
          {message && <p className="success">{message}</p>}
          <button className="btn primary" disabled={saving} onClick={save}>
            {saving ? 'Saving…' : 'Save setting'}
          </button>
        </>
      )}
    </section>
  );
}

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function orderLocalDate(createdAt: string) {
  const date = new Date(`${createdAt.replace(' ', 'T')}Z`);
  return dateInputValue(date);
}

function Dashboard() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [feedback, setFeedback] = useState<CustomerFeedback[]>([]);
  const [error, setError] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [loading, setLoading] = useState(true);
  const [dateFilter, setDateFilter] = useState(() => dateInputValue(new Date()));

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const history = await api<Order[]>('/orders?scope=all');
        if (active) {
          setOrders(history);
          setError('');
        }
      } catch (e: any) {
        if (active) setError(e.message);
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    const interval = window.setInterval(load, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadFeedback = async () => {
      try {
        const entries = await api<CustomerFeedback[]>('/admin/feedback');
        if (active) {
          setFeedback(entries);
          setFeedbackError('');
        }
      } catch (e: any) {
        if (active) setFeedbackError(e.message);
      }
    };
    void loadFeedback();
    const interval = window.setInterval(loadFeedback, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const filteredOrders = dateFilter
    ? orders.filter((order) => orderLocalDate(order.created_at) === dateFilter)
    : orders;
  const paidOrders = filteredOrders.filter((order) => !!order.paid);
  const unpaidOrders = filteredOrders.filter((order) => !order.paid);
  const ordersByTable = filteredOrders.reduce<Record<number, number>>((totals, order) => {
    totals[order.table_number] = (totals[order.table_number] || 0) + 1;
    return totals;
  }, {});
  const topTable = Object.entries(ordersByTable)
    .map(([tableNumber, count]) => ({ tableNumber: Number(tableNumber), count }))
    .sort((a, b) => b.count - a.count || a.tableNumber - b.tableNumber)[0];
  const paidRevenue = paidOrders.reduce((sum, order) => sum + order.total, 0);
  const pendingSubtotal = unpaidOrders.reduce((sum, order) => sum + order.total, 0);
  const soldItems = paidOrders.reduce((sum, order) =>
    sum + order.items.reduce((orderSum, item) => orderSum + item.qty, 0), 0);
  const popularItems = paidOrders.flatMap((order) => order.items).reduce<
    Record<number, { name: string; quantity: number; revenue: number }>
  >((totals, item) => {
    const current = totals[item.item_id] || { name: item.name, quantity: 0, revenue: 0 };
    current.quantity += item.qty;
    current.revenue += item.price * item.qty;
    totals[item.item_id] = current;
    return totals;
  }, {});
  const ranking = Object.values(popularItems).sort((a, b) => b.quantity - a.quantity);
  const topItem = ranking[0];
  const maxQuantity = topItem?.quantity || 1;
  const averageRating = feedback.length
    ? feedback.reduce((sum, entry) => sum + entry.rating, 0) / feedback.length
    : 0;

  return (
    <div className="container wide dashboard">
      <div className="row dashboard-heading">
        <div>
          <h1>Sales overview</h1>
          <p className="muted">A snapshot of paid sales and popular menu items.</p>
        </div>
        <span className="muted small-text">Updates automatically every 30 seconds</span>
      </div>
      {error && <p className="error">{error}</p>}

      <section className="panel sales-filter">
        <label htmlFor="sales-date">Filter sales by date</label>
        <input
          id="sales-date"
          type="date"
          value={dateFilter}
          onChange={(event) => setDateFilter(event.target.value)}
        />
        {dateFilter && (
          <button className="btn" type="button" onClick={() => setDateFilter('')}>Show all dates</button>
        )}
      </section>

      <section className="stats-grid" aria-label="Sales statistics">
        <article className="panel stat-card">
          <span className="muted">{dateFilter ? 'Sales for this day' : 'Paid sales · all time'}</span>
          <strong>{money(paidRevenue)}</strong>
          <span className="small-text muted">Paid orders · before VAT</span>
        </article>
        <article className="panel stat-card">
          <span className="muted">{dateFilter ? 'Orders this day' : 'Orders · all time'}</span>
          <strong>{filteredOrders.length}</strong>
          <span className="small-text muted">{paidOrders.length} paid · {unpaidOrders.length} unpaid</span>
        </article>
        <article className="panel stat-card">
          <span className="muted">{dateFilter ? 'Items sold this day' : 'Items sold · all time'}</span>
          <strong>{soldItems}</strong>
          <span className="small-text muted">From paid orders</span>
        </article>
        <article className="panel stat-card">
          <span className="muted">{dateFilter ? 'Unpaid this day' : 'Awaiting payment'}</span>
          <strong>{money(pendingSubtotal)}</strong>
          <span className="small-text muted">{unpaidOrders.length} unpaid orders · before VAT</span>
        </article>
        <article className="panel stat-card top-seller-card">
          <span className="muted">Top seller</span>
          <strong>{topItem?.name || '—'}</strong>
          <span className="small-text muted">{topItem ? `${topItem.quantity} sold` : 'No paid sales yet'}</span>
        </article>
        <article className="panel stat-card top-seller-card">
          <span className="muted">Most orders from</span>
          <strong>{topTable ? `Table ${topTable.tableNumber}` : '—'}</strong>
          <span className="small-text muted">
            {topTable ? `${topTable.count} ${topTable.count === 1 ? 'order' : 'orders'}${dateFilter ? ' this day' : ''}` : 'No orders yet'}
          </span>
        </article>
      </section>

      <section className="panel best-sellers">
        <div className="row">
          <div>
            <h2>Best-selling items</h2>
            <p className="muted small-text">
              {dateFilter ? 'Ranked by quantity sold on this day.' : 'Ranked by quantity in paid orders.'}
            </p>
          </div>
          {loading && <span className="muted small-text">Loading sales…</span>}
        </div>
        {ranking.length ? (
          <ol className="seller-list">
            {ranking.slice(0, 5).map((item, index) => (
              <li key={item.name + index}>
                <span className="seller-rank">{index + 1}</span>
                <div className="seller-info">
                  <div className="row">
                    <strong>{item.name}</strong>
                    <span className="muted small-text">{item.quantity} sold · {money(item.revenue)}</span>
                  </div>
                  <div className="seller-bar"><span style={{ width: `${(item.quantity / maxQuantity) * 100}%` }} /></div>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">
            {loading ? 'Loading sales data…' : dateFilter
              ? 'No paid sales for this date.'
              : 'Paid orders will appear here once a bill is closed.'}
          </p>
        )}
      </section>

      <section className="panel customer-feedback">
        <div className="row">
          <div>
            <h2>Customer feedback</h2>
            <p className="muted small-text">
              {feedback.length
                ? `${averageRating.toFixed(1)} out of 5 · ${feedback.length} ${feedback.length === 1 ? 'rating' : 'ratings'}`
                : 'Ratings and suggestions from served orders.'}
            </p>
          </div>
          {feedbackError && <span className="error small-text">{feedbackError}</span>}
        </div>
        {feedback.length ? (
          <ul className="feedback-list">
            {feedback.slice(0, 10).map((entry) => (
              <li key={entry.id}>
                <div className="row">
                  <strong>Order #{entry.order_id} · Table {entry.table_number}</strong>
                  <span className="feedback-stars" aria-label={`${entry.rating} out of 5 stars`}>
                    {'★'.repeat(entry.rating)}{'☆'.repeat(5 - entry.rating)}
                  </span>
                </div>
                {entry.suggestion
                  ? <p>{entry.suggestion}</p>
                  : <p className="muted small-text">No written suggestion.</p>}
              </li>
            ))}
          </ul>
        ) : !feedbackError ? (
          <p className="muted">{loading ? 'Loading customer feedback…' : 'No customer feedback received yet.'}</p>
        ) : null}
      </section>
    </div>
  );
}

export default function Admin() {
  const [tab, setTab] = useState<'Home' | 'menu' | 'tables' | 'payment'>('Home');
  return (
    <main className="admin-page">
      <div className="tabs no-print">
        <button className={tab === 'Home' ? 'on' : ''} onClick={() => setTab('Home')}>Home</button>
        <button className={tab === 'menu' ? 'on' : ''} onClick={() => setTab('menu')}>Menu</button>
        <button className={tab === 'tables' ? 'on' : ''} onClick={() => setTab('tables')}>Tables & QR codes</button>
        <button className={tab === 'payment' ? 'on' : ''} onClick={() => setTab('payment')}>Payment</button>
      </div>
      {tab === 'Home' ? <Dashboard /> : (
        <div className="container wide">
          {tab === 'menu' ? <MenuAdmin /> : tab === 'tables' ? <TablesAdmin /> : <PaymentSettings />}
        </div>
      )}
    </main>
  );
}
