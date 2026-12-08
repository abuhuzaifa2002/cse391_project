import { useEffect, useState } from 'react';
import { api, connectSocket, getUser, money } from '../api';
import { NEXT, Order } from '../types';

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.connect(ctx.destination);
    osc.frequency.value = 880;
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  } catch { /* sound is optional */ }
}

export default function Kitchen() {
  const user = getUser()!;
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () => api<Order[]>('/orders').then(setOrders).catch((e) => setError(e.message));
    const socket = connectSocket();
    socket.on('connect', load); // also re-syncs after a dropped connection
    socket.on('order:new', (o: Order) => {
      setOrders((p) => (p.some((x) => x.id === o.id) ? p : [...p, o]));
      beep();
    });
    socket.on('order:update', (o: Order) =>
      setOrders((p) =>
        o.status === 'Served'
          ? p.filter((x) => x.id !== o.id)
          : p.some((x) => x.id === o.id) ? p.map((x) => (x.id === o.id ? o : x)) : [...p, o]
      )
    );
    return () => { socket.disconnect(); };
  }, []);

  const advance = async (o: Order) => {
    const next = NEXT[o.status];
    if (!next) return;
    try { await api(`/orders/${o.id}/status`, { method: 'PATCH', body: { status: next.to } }); }
    catch (e: any) { setError(e.message); }
  };

  const byTable = orders.reduce<Record<number, Order[]>>((acc, o) => {
    (acc[o.table_number] ||= []).push(o);
    return acc;
  }, {});
  const tables = Object.keys(byTable).map(Number).sort((a, b) => a - b);

  return (
    <div className="container wide">
      <h1>Live orders</h1>
      {error && <p className="error">{error}</p>}
      {!tables.length && <p className="muted">No open orders. New orders appear here the moment a customer places them.</p>}
      <div className="board">
        {tables.map((t) => (
          <section key={t} className="panel table-col">
            <h2>Table {t}</h2>
            {byTable[t].map((o) => {
              const next = NEXT[o.status];
              const canAct = next && next.roles.includes(user.role);
              return (
                <article key={o.id} className={`ticket s-${o.status}`}>
                  <div className="row">
                    <strong>Order #{o.id}</strong>
                    <span className={`badge s-${o.status}`}>{o.status}</span>
                  </div>
                  <ul>
                    {o.items.map((i) => (
                      <li key={i.id}>
                        <b>{i.qty}×</b> {i.name}
                        {i.note && <div className="note">Note: {i.note}</div>}
                      </li>
                    ))}
                  </ul>
                  <div className="row">
                    <span className="muted">{money(o.total)}</span>
                    {canAct && <button className="btn primary small" onClick={() => advance(o)}>{next!.label}</button>}
                    {!canAct && next && <span className="muted small-text">Waiting for {next.roles[0]}</span>}
                  </div>
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
