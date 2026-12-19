import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, Archive, ClipboardCheck, Coins, Download, Package, PackageMinus, PackagePlus, PackageX, Pencil, Plus, Search, CalendarClock, FileUp, Loader2, FileText } from 'lucide-react'
import { archive, useRows } from '../../db/repo'
import type { Product, StockMovement } from '../../db/schema'
import { Badge, Button, Card, Empty, Input, Modal, PageHeader } from '../../components/ui'
import { KpiCard, ProgressBar, RowMenu, TabBar, Thumb } from '../../components/table'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/schema'
import { groupBySize, sizeInfo } from '../../logic/sizes'
import { buildInventoryPdf, openPdf } from '../../lib/inventoryPdf'
import { cx } from '../../lib/cx'
import { toast } from '../../components/toast'
import { stockByProduct } from '../../logic/stock'
import { daysToExpiry, expiryState, fillRatio, stockState, stockValue, type ExpiryState, type StockState } from '../../logic/inventory'
import { dzd, num } from '../../lib/money'
import { dateLabel, today } from '../../lib/dates'
import { downloadCsv } from '../../lib/csv'
import ProductForm from './ProductForm'
import ExcelImport from './ExcelImport'
import { useRole } from '../../lib/auth'
import { readWorkbook, type ImportSheet } from '../../lib/excel'
import StockAction, { type StockActionKind } from '../stock/StockAction'

type Tab = 'all' | 'ok' | 'low' | 'out' | 'expiry'

const STOCK_BADGE: Record<StockState, { tone: 'green' | 'amber' | 'red'; label: string }> = {
  ok: { tone: 'green', label: 'متوفر' },
  low: { tone: 'amber', label: 'منخفض' },
  out: { tone: 'red', label: 'نفد' },
}

function ExpiryCell({ date }: { date?: string | null }) {
  const st: ExpiryState = expiryState(date)
  if (st === 'none') return <span className="text-slate-400">—</span>
  const d = daysToExpiry(date)!
  return (
    <div className="space-y-0.5">
      <div className="whitespace-nowrap text-slate-700">{dateLabel(date!)}</div>
      {st === 'expired' && <Badge tone="red">منتهي الصلاحية</Badge>}
      {st === 'soon' && <Badge tone="amber">{d === 0 ? 'ينتهي اليوم' : `بعد ${d} يوم`}</Badge>}
    </div>
  )
}

async function loadDepot() {
  return (await db.settings.toCollection().first()) ?? null
}

export default function Products() {
  const products = useRows<Product>('products')
  const movements = useRows<StockMovement>('stock_movements')
  const stock = useMemo(() => stockByProduct(movements), [movements])
  const depot = useLiveQuery(loadDepot, [])
  const canEdit = useRole() === 'admin' // sellers only look at products and stock
  const [tab, setTab] = useState<Tab>('all')
  const [size, setSize] = useState('') // size key, '' = all sizes
  const [pdfBusy, setPdfBusy] = useState(false)
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<{ product: Product | null } | null>(null)
  const [action, setAction] = useState<{ kind: StockActionKind; productId?: string } | null>(null)
  const [confirm, setConfirm] = useState<Product | null>(null)
  const [imported, setImported] = useState<{ fileName: string; sheets: ImportSheet[] } | null>(null)
  const [reading, setReading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const rows = useMemo(() => products
    .map((p) => {
      const qty = stock.get(p.id) ?? 0
      return { p, qty, st: stockState(qty, p.min_stock), ex: expiryState(p.expiry_date) }
    })
    .sort((a, b) => a.p.name.localeCompare(b.p.name, 'ar')), [products, stock])

  const counts = {
    all: rows.length,
    ok: rows.filter((r) => r.st === 'ok').length,
    low: rows.filter((r) => r.st === 'low').length,
    out: rows.filter((r) => r.st === 'out').length,
    expiry: rows.filter((r) => r.ex === 'soon' || r.ex === 'expired').length,
  }

  const sizes = useMemo(() => groupBySize(rows, (r) => r.p.size).map((g) => ({ ...g.size, count: g.items.length })), [rows])
  const activeSize = sizes.some((x) => x.key === size) ? size : ''
  const needle = q.trim().toLowerCase()
  const filtered = rows.filter((r) =>
    (tab === 'all' || (tab === 'expiry' ? r.ex === 'soon' || r.ex === 'expired' : r.st === tab)) &&
    (!activeSize || sizeInfo(r.p.size).key === activeSize) &&
    (!needle || [r.p.name, r.p.flavor, r.p.size].some((s) => s.toLowerCase().includes(needle))))
  const groups = groupBySize(filtered, (r) => r.p.size)

  const openEdit = (product: Product | null) => setEdit({ product })
  const openAction = (kind: StockActionKind, productId?: string) => setAction({ kind, productId })

  function exportExcel() {
    downloadCsv(`products-${today()}.csv`,
      ['المنتج', 'الذوق', 'الحجم', 'الكمية (صندوق)', 'سعر البيع', 'سعر الشراء', 'قيمة المخزون', 'حد التنبيه', 'تاريخ الصلاحية', 'الحالة'],
      filtered.map(({ p, qty, st }) => [p.name, p.flavor, p.size, qty, p.sale_price, p.purchase_price, Math.max(0, qty) * p.purchase_price, p.min_stock, p.expiry_date ?? '', STOCK_BADGE[st].label]))
    toast('تم تصدير الملف')
  }

  async function pickExcel(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/\.xlsx$/i.test(file.name)) return toast('اختر ملف Excel بصيغة ‎.xlsx‎ (من Excel: حفظ باسم ← Excel Workbook)', true)
    setReading(true)
    try {
      const sheets = await readWorkbook(file)
      if (sheets.length === 0) toast('الملف فارغ', true)
      else setImported({ fileName: file.name, sheets })
    } catch {
      toast('تعذّر قراءة الملف. تأكد أنه ملف Excel ‎.xlsx‎ صالح', true)
    } finally {
      setReading(false)
    }
  }

  function stockPdf() {
    if (pdfBusy) return
    setPdfBusy(true)
    const label = sizes.find((x) => x.key === activeSize)?.label
    openPdf(
      () => buildInventoryPdf({
        depotName: depot?.depot_name || 'ديبو المشروبات', depotPhone: depot?.phone, depotAddress: depot?.address,
        rows: filtered.map(({ p, qty }) => ({ p, qty })),
        scope: [label && `الحجم: ${label}`, tab !== 'all' && `الحالة: ${({ ok: 'متوفر', low: 'منخفض', out: 'نفد', expiry: 'الصلاحية' } as const)[tab]}`, needle && `بحث: ${q.trim()}`].filter(Boolean).join(' · '),
      }),
      `المخزون-${label ? label.replace(/\s/g, '') + '-' : ''}${today()}.pdf`,
    ).then(
      (how) => toast(how === 'opened' ? 'تم فتح ملف PDF' : 'تم تحميل ملف PDF'),
      () => toast('تعذّر إنشاء ملف PDF', true),
    ).finally(() => setPdfBusy(false))
  }

  async function doArchive() {
    if (!confirm) return
    await archive('products', confirm.id)
    toast('تمت الأرشفة')
    setConfirm(null)
  }

  const menu = (p: Product) => [
    { label: 'دخول سلعة', icon: <PackagePlus size={16} />, onClick: () => openAction('purchase', p.id) },
    { label: 'تسجيل تالف', icon: <PackageMinus size={16} />, onClick: () => openAction('damaged', p.id) },
    { label: 'جرد', icon: <ClipboardCheck size={16} />, onClick: () => openAction('adjust', p.id) },
    { label: 'أرشفة', icon: <Archive size={16} />, onClick: () => setConfirm(p), danger: true },
  ]

  return (
    <>
      <PageHeader title="المنتجات والمخزون" subtitle="الكميات بالصناديق، والقيمة بسعر الشراء" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="إجمالي المنتجات" value={num(counts.all)} icon={<Package size={17} />} hint={`${num(rows.reduce((s, r) => s + Math.max(0, r.qty), 0))} صندوق في المخزن`} />
        <KpiCard label="منخفضة المخزون" value={num(counts.low)} unit="منتج" tone="amber" icon={<AlertTriangle size={17} />} hint="تحتاج إعادة طلب" />
        <KpiCard label="نفدت من المخزون" value={num(counts.out)} unit="منتج" tone="red" icon={<PackageX size={17} />} hint={counts.expiry ? `${counts.expiry} قريبة من انتهاء الصلاحية` : 'لا منتجات قريبة من الانتهاء'} />
        <KpiCard label="قيمة المخزون" value={num(stockValue(products, stock))} unit="دج" tone="green" icon={<Coins size={17} />} hint="بسعر الشراء" />
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <TabBar value={tab} onChange={setTab} tabs={[
            { value: 'all', label: 'الكل', count: counts.all },
            { value: 'ok', label: 'متوفر', count: counts.ok },
            { value: 'low', label: 'منخفض', count: counts.low },
            { value: 'out', label: 'نفد', count: counts.out },
            { value: 'expiry', label: 'الصلاحية', count: counts.expiry },
          ]} />
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن منتج" className="w-48 pr-9" />
            </div>
            <Button onClick={stockPdf} disabled={pdfBusy || filtered.length === 0}>{pdfBusy ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}عرض المخزون PDF</Button>
            {canEdit && <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={reading}>{reading ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />}استيراد Excel</Button>}
            {canEdit && <input ref={fileInput} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={pickExcel} />}
            <Button variant="secondary" onClick={exportExcel} disabled={filtered.length === 0}><Download size={16} />تصدير Excel</Button>
            {canEdit && <Button variant="secondary" onClick={() => openAction('purchase')} disabled={products.length === 0}><PackagePlus size={16} />دخول سلعة</Button>}
            {canEdit && <Button variant="secondary" onClick={() => openEdit(null)}><Plus size={16} />منتج جديد</Button>}
          </div>
        </div>

        {sizes.length > 1 && (
          <div className="flex gap-2 overflow-x-auto border-b border-slate-100 px-4 py-3" role="group" aria-label="فلترة حسب الحجم">
            {[{ key: '', label: 'كل الأحجام', count: rows.length }, ...sizes].map((x) => (
              <button key={x.key || 'all'} type="button" onClick={() => setSize(x.key)} aria-pressed={activeSize === x.key}
                className={cx('shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold transition',
                  activeSize === x.key ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>
                <span dir="ltr">{x.label}</span>
                <span className={cx('mr-1.5 text-xs', activeSize === x.key ? 'text-white/80' : 'text-slate-400')}>{x.count}</span>
              </button>
            ))}
          </div>
        )}

        {products.length === 0 ? (
          <div className="p-6"><Empty icon={<Package size={40} />} text="لا توجد منتجات بعد. ابدأ بإضافة الأذواق والأحجام." action={canEdit ? <Button onClick={() => openEdit(null)}><Plus size={18} />إضافة منتج</Button> : undefined} /></div>
        ) : filtered.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">لا منتجات في هذا التصنيف.</p>
        ) : (
          <>
            {/* desktop table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500">
                    {['المنتج', 'الكمية المتوفرة', 'السعر', 'الصلاحية', 'الحالة', ''].map((h, i) => (
                      <th key={i} className="whitespace-nowrap px-3 py-3 text-right font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                {groups.map((g) => (
                <tbody key={g.size.key || 'none'} className="divide-y divide-slate-100">
                  <tr className="bg-slate-100/80">
                    <td colSpan={6} className="px-3 py-2">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-extrabold text-slate-800" dir="ltr">{g.size.label}</span>
                        <span className="text-xs font-semibold text-slate-500">{num(g.items.length)} منتج · {num(g.items.reduce((t, r) => t + Math.max(0, r.qty), 0))} صندوق</span>
                      </div>
                    </td>
                  </tr>
                  {g.items.map(({ p, qty, st }) => (
                    <tr key={p.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          <Thumb src={p.image} alt={p.name} />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900">{p.name}</div>
                            <div className="whitespace-nowrap text-xs text-slate-500">{[p.flavor, p.size].filter(Boolean).join(' · ') || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="mb-1 whitespace-nowrap font-bold tabular-nums text-slate-900">{num(qty)} <span className="text-xs font-medium text-slate-500">صندوق</span></div>
                        <ProgressBar ratio={fillRatio(qty, p.min_stock)} tone={st === 'ok' ? 'green' : st === 'low' ? 'amber' : 'red'} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                        <div className="font-semibold text-slate-900">{dzd(p.sale_price)}</div>
                        <div className="text-xs text-slate-500">شراء {dzd(p.purchase_price)}</div>
                      </td>
                      <td className="px-3 py-3"><ExpiryCell date={p.expiry_date} /></td>
                      <td className="px-3 py-3">
                        <span title={st === 'low' ? `حد التنبيه ${p.min_stock} صندوق` : undefined}><Badge tone={STOCK_BADGE[st].tone}>{STOCK_BADGE[st].label}</Badge></span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-0.5">
                          {canEdit && <button type="button" onClick={() => openEdit(p)} aria-label={`تعديل ${p.name}`} className="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"><Pencil size={16} /></button>}
                          {canEdit && <RowMenu items={menu(p)} />}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                ))}
              </table>
            </div>

            {/* phone cards */}
            <div className="lg:hidden">
              {groups.map((g) => (
              <div key={g.size.key || 'none'}>
              <div className="sticky top-0 z-10 flex items-center justify-between bg-slate-100 px-4 py-2">
                <span className="font-extrabold text-slate-800" dir="ltr">{g.size.label}</span>
                <span className="text-xs font-semibold text-slate-500">{num(g.items.length)} منتج · {num(g.items.reduce((t, r) => t + Math.max(0, r.qty), 0))} صندوق</span>
              </div>
              <div className="divide-y divide-slate-100">
              {g.items.map(({ p, qty, st }) => (
                <div key={p.id} className="flex gap-3 p-4">
                  <Thumb src={p.image} alt={p.name} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-bold">{p.name}</div>
                        <div className="text-xs text-slate-500">{[p.flavor, p.size].filter(Boolean).join(' · ') || '—'} · {dzd(p.sale_price)}</div>
                      </div>
                      <div className="flex shrink-0 items-center">
                        {canEdit && <button type="button" onClick={() => openEdit(p)} aria-label={`تعديل ${p.name}`} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><Pencil size={16} /></button>}
                        {canEdit && <RowMenu items={menu(p)} />}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold tabular-nums">{num(qty)}</span>
                      <ProgressBar ratio={fillRatio(qty, p.min_stock)} tone={st === 'ok' ? 'green' : st === 'low' ? 'amber' : 'red'} />
                      <Badge tone={STOCK_BADGE[st].tone}>{STOCK_BADGE[st].label}</Badge>
                    </div>
                    {p.expiry_date && <div className="flex items-center gap-1.5 text-xs text-slate-500"><CalendarClock size={13} /><ExpiryCell date={p.expiry_date} /></div>}
                  </div>
                </div>
              ))}
              </div>
              </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {edit && <ProductForm product={edit.product} onClose={() => setEdit(null)} />}
      {action && <StockAction kind={action.kind} productId={action.productId} products={products} stock={stock} onClose={() => setAction(null)} />}
      {imported && <ExcelImport fileName={imported.fileName} sheets={imported.sheets} products={products} stock={stock} onClose={() => setImported(null)} />}

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="أرشفة المنتج"
        footer={<><Button variant="danger" className="flex-1" onClick={doArchive}>أرشفة</Button><Button variant="secondary" onClick={() => setConfirm(null)}>إلغاء</Button></>}>
        <p className="text-sm text-slate-600">سيختفي «{confirm?.name}» من القوائم، وتبقى حركاته القديمة محفوظة.</p>
      </Modal>
    </>
  )
}
