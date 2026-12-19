import Dexie, { type EntityTable } from 'dexie'

/** Shared fields on every synced row. Amounts are integer dinars, quantities are cases. */
export interface Base {
  id: string
  created_at: string
  updated_at: string
  deleted: 0 | 1
}

export interface Settings extends Base {
  depot_name: string
  phone: string
  address: string
}

export interface Product extends Base {
  name: string
  flavor: string
  size: string
  units_per_case: number
  sale_price: number
  purchase_price: number
  min_stock: number
  /** 'yyyy-MM-dd', optional */
  expiry_date?: string | null
  /** small compressed photo as a data URL, optional */
  image?: string | null
}

export type WorkerKind = 'driver' | 'seller'
export const WORKER_KIND: Record<WorkerKind, string> = { seller: 'بائع', driver: 'سائق' }

export interface Worker extends Base {
  name: string
  phone: string
  start_date: string
  monthly_salary: number
  /** only sellers can get an app account; missing on old rows = seller */
  kind?: WorkerKind
}

export interface Customer extends Base {
  name: string
  phone: string
  address: string
  worker_id: string
}

export type StockType = 'purchase' | 'load' | 'return' | 'damaged' | 'adjust'
export interface StockMovement extends Base {
  product_id: string
  qty: number
  type: StockType
  trip_id?: string
  unit_cost: number
  date: string
  note: string
}

export interface Trip extends Base {
  worker_id: string
  date: string
  status: 'open' | 'settled'
  total_sales: number
  new_debts: number
  collected_debts: number
  expected_amount: number
  delivered_amount: number
  shortage: number
}

export interface TripItem extends Base {
  trip_id: string
  product_id: string
  qty_loaded: number
  qty_returned: number
  unit_price: number
  unit_cost: number
  price_overridden: 0 | 1
}

export interface DebtMovement extends Base {
  customer_id: string
  trip_id?: string
  amount: number
  date: string
  note: string
}

export type DeductionType = 'advance' | 'shortage' | 'absence' | 'other'
export interface WorkerDeduction extends Base {
  worker_id: string
  date: string
  type: DeductionType
  amount: number
  trip_id?: string
  note: string
}

export interface SalaryPayment extends Base {
  worker_id: string
  month: string
  base_salary: number
  total_deductions: number
  net_paid: number
  paid_at: string
}

export type CashCategory =
  | 'worker_delivery'
  | 'debt_payment'
  | 'expense'
  | 'supplier'
  | 'salary'
  | 'advance'
  | 'other_in'
export interface CashMovement extends Base {
  date: string
  type: 'in' | 'out'
  /** signed: positive = money in, negative = money out */
  amount: number
  category: CashCategory
  ref_id?: string
  note: string
}

export interface OutboxRow {
  seq?: number
  table_name: string
  row_id: string
  payload: unknown
  created_at: string
}

export interface SyncState {
  key: string
  last_pulled_at: string
}

export const db = new Dexie('depot') as Dexie & {
  settings: EntityTable<Settings, 'id'>
  products: EntityTable<Product, 'id'>
  workers: EntityTable<Worker, 'id'>
  customers: EntityTable<Customer, 'id'>
  stock_movements: EntityTable<StockMovement, 'id'>
  trips: EntityTable<Trip, 'id'>
  trip_items: EntityTable<TripItem, 'id'>
  debt_movements: EntityTable<DebtMovement, 'id'>
  worker_deductions: EntityTable<WorkerDeduction, 'id'>
  salary_payments: EntityTable<SalaryPayment, 'id'>
  cash_movements: EntityTable<CashMovement, 'id'>
  outbox: EntityTable<OutboxRow, 'seq'>
  sync_state: EntityTable<SyncState, 'key'>
}

db.version(1).stores({
  settings: 'id',
  products: 'id, name',
  workers: 'id, name',
  customers: 'id, worker_id, name',
  stock_movements: 'id, product_id, trip_id, date',
  trips: 'id, worker_id, date, status',
  trip_items: 'id, trip_id, product_id',
  debt_movements: 'id, customer_id, trip_id, date',
  worker_deductions: 'id, worker_id, date, trip_id',
  salary_payments: 'id, worker_id, month',
  cash_movements: 'id, date, category',
  outbox: '++seq, table_name',
  sync_state: 'key',
})

export const SYNCED_TABLES = [
  'settings',
  'products',
  'workers',
  'customers',
  'stock_movements',
  'trips',
  'trip_items',
  'debt_movements',
  'worker_deductions',
  'salary_payments',
  'cash_movements',
] as const

export type TableName = (typeof SYNCED_TABLES)[number]
