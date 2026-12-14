export type Status = 'Received' | 'Preparing' | 'Ready' | 'Served';
export type Role = 'admin' | 'kitchen' | 'waiter';
export type PaymentMethod = 'cash' | 'mobile_banking' | 'card';
export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'mobile_banking', label: 'Mobile banking' },
  { value: 'card', label: 'Card' },
];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  mobile_banking: 'Mobile banking',
  card: 'Card',
};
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
  feedback?: { rating: number; suggestion: string } | null;
  payment_method?: PaymentMethod | null;
}
export interface CustomerFeedback {
  id: number; order_id: number; table_number: number; rating: number;
  suggestion: string; created_at: string;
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
