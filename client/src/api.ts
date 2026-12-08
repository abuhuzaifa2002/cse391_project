import { io } from 'socket.io-client';
import { User } from './types';

export function getUser(): User | null {
  try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; }
}
export const setUser = (u: User | null) =>
  u ? localStorage.setItem('user', JSON.stringify(u)) : localStorage.removeItem('user');

export async function api<T = any>(
  path: string,
  opts: { method?: string; body?: unknown; form?: FormData } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  const u = getUser();
  if (u) headers.Authorization = `Bearer ${u.token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch('/api' + path, { method: opts.method || 'GET', headers, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data as T;
}

// Staff sockets send the login token so the server puts them in the "staff" room.
export const connectSocket = () => io({ auth: { token: getUser()?.token } });

export const money = (n: number) => '৳' + n.toFixed(2).replace(/\.00$/, '');
export const fmtTime = (s: string) =>
  new Date(s.replace(' ', 'T') + 'Z').toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
