export type Status = 'Received' | 'Preparing' | 'Ready' | 'Served';
export type Role = 'admin' | 'kitchen' | 'waiter';
export const STATUSES: Status[] = ['Received', 'Preparing', 'Ready', 'Served'];

export interface Category { id: number; name: string }
export interface MenuItem {
  id: number; category_id: number; name: string; description: string;
  price: number; image_url: string | null; available: number;
}
export interface OrderItem { id: number; item_id: number; name: string; price: number; qty: number; note: string }
export interface Order {
  id: number; table_id: number; table_number: number; status: Status;
  paid: number; created_at: string; items: OrderItem[]; total: number;
}
export interface DiningTable { id: number; number: number; token: string }
export interface User { token: string; username: string; role: Role }
export interface Bill {
  table_id: number; table_number: number; orders: Order[]; subtotal: number; vat: number; total: number;
}

// Next step in the order lifecycle and which roles may perform it
// (the server enforces the same rule)
export const NEXT: Record<Status, { to: Status; roles: Role[]; label: string } | null> = {
  Received: { to: 'Preparing', roles: ['kitchen', 'admin'], label: 'Start preparing' },
  Preparing: { to: 'Ready', roles: ['kitchen', 'admin'], label: 'Mark ready' },
  Ready: { to: 'Served', roles: ['waiter', 'admin'], label: 'Mark served' },
  Served: null,
};
