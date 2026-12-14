import { useEffect, useState } from 'react';
import { api, connectSocket, fmtTime, money } from '../api';
import { Bill, Order, PAYMENT_METHOD_LABELS } from '../types';

function BillCard({ bill, onPaid }: { bill: Bill; onPaid: () => void }) {
  const [cls, setCls] = useState('');
  const print = () => {
    setCls('print-this');
    setTimeout(() => { window.print(); setCls(''); }, 50);
  };
  const pay = async () => {
    if (!confirm(`Mark Table ${bill.table_number} as paid and close the bill?`)) return;
    await api(`/bills/${bill.table_id}/pay`, { method: 'POST' });
    onPaid();
  };
  const lines = bill.orders.flatMap((o) => o.items);
  return (
    <div className={`panel bill ${cls}`}>
      <h3>Receipt · Table {bill.table_number}</h3>
      {bill.orders.map((order) => order.payment_method ? (
        <p key={order.id} className="muted small-text bill-payment">
          Order #{order.id} selected {PAYMENT_METHOD_LABELS[order.payment_method]} · not processed
        </p>
      ) : null)}
      <table>
        <tbody>
          {lines.map((i) => (
            <tr key={i.id}><td>{i.qty}× {i.name}</td><td className="num">{money(i.price * i.qty)}</td></tr>
          ))}
          <tr><td>Subtotal</td><td className="num">{money(bill.subtotal)}</td></tr>
          <tr><td>VAT (5%)</td><td className="num">{money(bill.vat)}</td></tr>
          <tr className="total"><td><b>Total</b></td><td className="num"><b>{money(bill.total)}</b></td></tr>
        </tbody>
      </table>
      <p className="muted small-text">{new Date().toLocaleString()}</p>
      <div className="row no-print">
        <button className="btn" onClick={print}>Print receipt</button>
        <button className="btn primary" onClick={pay}>Mark paid</button>
      </div>
    </div>
  );
}

export default function Orders() {
  const [tab, setTab] = useState<'bills' | 'history'>('bills');
  const [bills, setBills] = useState<Bill[]>([]);
  const [history, setHistory] = useState<Order[]>([]);

  const load = () => {
    api<Bill[]>('/bills').then(setBills);
    api<Order[]>('/orders?scope=all').then(setHistory);
  };
  useEffect(() => {
    load();
    const s = connectSocket();
    s.on('order:new', load);
    s.on('order:update', load);
    return () => { s.disconnect(); };
  }, []);

  return (
    <div className="container wide">
      <div className="tabs no-print">
        <button className={tab === 'bills' ? 'on' : ''} onClick={() => setTab('bills')}>Open bills</button>
        <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>Order history</button>
      </div>
      {tab === 'bills' ? (
        <div className="qr-grid">
          {!bills.length && <p className="muted">No unpaid tables.</p>}
          {bills.map((b) => <BillCard key={b.table_id} bill={b} onPaid={load} />)}
        </div>
      ) : (
        <div className="panel scroll">
          <table>
            <thead><tr><th>#</th><th>Time</th><th>Table</th><th>Items</th><th>Total</th><th>Payment method</th><th>Status</th><th>Paid</th></tr></thead>
            <tbody>
              {history.map((o) => (
                <tr key={o.id}>
                  <td>{o.id}</td><td>{fmtTime(o.created_at)}</td><td>{o.table_number}</td>
                  <td>{o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</td>
                  <td>{money(o.total)}</td>
                  <td>{o.payment_method ? `${PAYMENT_METHOD_LABELS[o.payment_method]} (not processed)` : '—'}</td>
                  <td><span className={`badge s-${o.status}`}>{o.status}</span></td>
                  <td>{o.paid ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
