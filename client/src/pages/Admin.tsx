import { FormEvent, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, money } from '../api';
import { Category, DiningTable, MenuItem } from '../types';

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

export default function Admin() {
  const [tab, setTab] = useState<'menu' | 'tables'>('menu');
  return (
    <div className="container wide">
      <div className="tabs no-print">
        <button className={tab === 'menu' ? 'on' : ''} onClick={() => setTab('menu')}>Menu</button>
        <button className={tab === 'tables' ? 'on' : ''} onClick={() => setTab('tables')}>Tables & QR codes</button>
      </div>
      {tab === 'menu' ? <MenuAdmin /> : <TablesAdmin />}
    </div>
  );
}
