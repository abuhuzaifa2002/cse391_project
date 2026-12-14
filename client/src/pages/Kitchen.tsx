import { useEffect, useRef, useState } from 'react';
import { api, connectSocket, getUser, money } from '../api';
import { NEXT, Order, PAYMENT_METHOD_LABELS } from '../types';

interface OrderAlert { id: number; order: Order; kind: 'new' | 'ready' }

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
  const [alerts, setAlerts] = useState<OrderAlert[]>([]);
  const [error, setError] = useState('');
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(
    () => typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );
  const seenOrderIds = useRef(new Set<number>());
  const seenReadyOrderIds = useRef(new Set<number>());

  useEffect(() => {
    const load = () => api<Order[]>('/orders').then(setOrders).catch((e) => setError(e.message));
    const socket = connectSocket();
    socket.on('connect', load); // also re-syncs after a dropped connection
    socket.on('order:new', (o: Order) => {
      if (seenOrderIds.current.has(o.id)) return;
      seenOrderIds.current.add(o.id);
      setOrders((p) => (p.some((x) => x.id === o.id) ? p : [...p, o]));
      setAlerts((current) => [{ id: o.id, order: o, kind: 'new' as const }, ...current].slice(0, 5));
      beep();
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const notification = new Notification(`New order · Table ${o.table_number}`, {
          body: `Order #${o.id}: ${o.items.map((item) => `${item.qty}× ${item.name}`).join(', ')}`,
          tag: `order-${o.id}`,
        });
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      }
    });
    socket.on('order:update', (o: Order) => {
      if (user.role === 'waiter' && o.status === 'Ready' && !seenReadyOrderIds.current.has(o.id)) {
        seenReadyOrderIds.current.add(o.id);
        setAlerts((current) => [{ id: o.id, order: o, kind: 'ready' as const }, ...current].slice(0, 5));
        beep();
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const notification = new Notification(`Order ready · Table ${o.table_number}`, {
            body: `Order #${o.id} is ready to serve.`,
            tag: `order-ready-${o.id}`,
          });
          notification.onclick = () => {
            window.focus();
            notification.close();
          };
        }
      }
      setOrders((p) =>
        o.status === 'Served'
          ? p.filter((x) => x.id !== o.id)
          : p.some((x) => x.id === o.id) ? p.map((x) => (x.id === o.id ? o : x)) : [...p, o]
      );
    });
    return () => { socket.disconnect(); };
  }, []);

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
  };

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
      <div className="row kitchen-heading">
        <h1>Live orders</h1>
        {notificationPermission === 'default' && (
          <button className="btn small" onClick={enableNotifications}>Enable desktop alerts</button>
        )}
        {notificationPermission === 'granted' && <span className="muted small-text">Desktop alerts on</span>}
        {notificationPermission === 'denied' && <span className="muted small-text">Desktop alerts blocked by browser</span>}
        {notificationPermission === 'unsupported' && <span className="muted small-text">In-page alerts on</span>}
      </div>
      {error && <p className="error">{error}</p>}
      <section className="kitchen-alerts" aria-live="polite" aria-label="Order notifications">
        {alerts.map(({ id, order, kind }) => (
          <article className={`kitchen-alert ${kind === 'ready' ? 'ready-alert' : ''}`} key={`${kind}-${id}`}>
            <div>
              <strong>{kind === 'ready' ? 'Ready to serve' : 'New order'} · Table {order.table_number}</strong>
              <p>{kind === 'ready' ? `Order #${order.id} is ready to serve.` : `Order #${order.id}: ${order.items.map((item) => `${item.qty}× ${item.name}`).join(', ')}`}</p>
            </div>
            <button
              className="link"
              aria-label={`Dismiss ${kind === 'ready' ? 'ready order' : 'new order'} notification for order ${order.id}`}
              onClick={() => setAlerts((current) => current.filter((alert) => alert.id !== id || alert.kind !== kind))}
            >Dismiss</button>
          </article>
        ))}
      </section>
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
                  {o.payment_method && (
                    <p className="muted small-text">
                      Selected payment: {PAYMENT_METHOD_LABELS[o.payment_method]} · not processed
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
