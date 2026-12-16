import { useMemo, useState } from 'react'
import { save } from '../../db/repo'
import type { Product, StockMovement } from '../../db/schema'
import { Badge, Button, Field, Input, Modal, Select } from '../../components/ui'
import { toast } from '../../components/toast'
import { buildPlan, type PlanItem } from '../../logic/excelImport'
import type { ImportSheet } from '../../lib/excel'
import { dateLabel, today } from '../../lib/dates'
import { num } from '../../lib/money'

const KIND: Record<PlanItem['kind'], { label: string; tone: 'green' | 'blue' | 'default' }> = {
  new: { label: 'جديد', tone: 'green' },
  update: { label: 'تحديث', tone: 'blue' },
  same: { label: 'بدون تغيير', tone: 'default' },
}

/** Preview what the file changes, then apply it: new products, stock counts (جرد) and expiry dates. */
export default function ExcelImport({ fileName, sheets, products, stock, onClose }: {
  fileName: string
  sheets: ImportSheet[]
  products: Product[]
  stock: Map<string, number>
  onClose: () => void
}) {
  const usable = sheets.filter((s) => s.parsed.rows.length > 0)
  const [sheetName, setSheetName] = useState(usable[0]?.name ?? sheets[0]?.name ?? '')
  const [date, setDate] = useState(today())
  const [showSame, setShowSame] = useState(false)
  const [busy, setBusy] = useState(false)
  const sheet = sheets.find((s) => s.name === sheetName)
  const plan = useMemo(() => (sheet ? buildPlan(sheet.parsed.rows, products, stock) : []), [sheet, products, stock])
  const count = (k: PlanItem['kind']) => plan.filter((p) => p.kind === k).length
  const changes = plan.filter((p) => p.kind !== 'same')
  const shown = showSame ? plan : changes

  async function apply() {
    if (changes.length === 0) return onClose()
    setBusy(true)
    try {
      const note = `استيراد Excel: ${fileName}${sheets.length > 1 ? ` (${sheetName})` : ''}`
      for (const it of changes) {
        let id = it.product?.id
        if (!id) {
          id = await save<Product>('products', {
            name: it.row.name, flavor: '', size: it.row.size, units_per_case: 0,
            sale_price: 0, purchase_price: 0, min_stock: 0, expiry_date: it.row.expiry, image: null,
          })
        } else if (it.expiryChanged) {
          await save<Product>('products', { id, expiry_date: it.row.expiry })
        }
        if (it.delta !== 0) {
          await save<StockMovement>('stock_movements', {
            product_id: id, qty: it.delta, type: 'adjust', unit_cost: it.product?.purchase_price ?? 0, date, note,
          })
        }
      }
      toast(`تم الاستيراد: ${count('new')} جديد، ${count('update')} تحديث`)
      onClose()
    } catch {
      toast('تعذّر حفظ بعض الأسطر، أعد المحاولة', true)
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="استيراد من Excel" wide autoFocus={false}
      footer={<>
        <Button className="flex-1" onClick={apply} disabled={busy || changes.length === 0}>
          {changes.length === 0 ? 'لا تغييرات' : `تأكيد الاستيراد (${num(changes.length)})`}
        </Button>
        <Button variant="secondary" onClick={onClose}>إلغاء</Button>
      </>}>
      <div className="space-y-4">
        <div className="text-sm text-slate-500">الملف: <span className="font-semibold text-slate-700" dir="ltr">{fileName}</span></div>

        <div className="grid grid-cols-2 gap-3">
          {sheets.length > 1 && (
            <Field label="الورقة (Sheet)">{(id) => (
              <Select id={id} value={sheetName} onChange={(e) => { setSheetName(e.target.value); setShowSame(false) }}>
                {sheets.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.parsed.rows.length} منتج)</option>)}
              </Select>
            )}</Field>
          )}
          <Field label="تاريخ الجرد">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value || today())} />}</Field>
        </div>

        {sheet?.parsed.error ? (
          <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{sheet.parsed.error}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge tone="green">{num(count('new'))} منتج جديد</Badge>
              <Badge tone="blue">{num(count('update'))} تحديث كمية أو تاريخ</Badge>
              <Badge>{num(count('same'))} بدون تغيير</Badge>
              {sheet && sheet.parsed.skipped > 0 && <Badge tone="amber">{num(sheet.parsed.skipped)} سطر متجاهل (تغليف أو غير مقروء)</Badge>}
            </div>
            <p className="text-xs text-slate-500">
              الكمية في الملف تصبح هي الكمية في التطبيق (تُسجّل كجرد). المنتجات غير الموجودة في الملف لا تتغير.
              المنتجات الجديدة تُضاف بسعر 0، أضف أسعارها بعد الاستيراد.
            </p>

            {shown.length > 0 && (
              <div className="max-h-[45vh] overflow-auto rounded-xl border border-slate-100">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
                    <tr>{['المنتج', 'الكمية الحالية', 'الكمية في الملف', 'الصلاحية', ''].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 text-right font-semibold">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shown.map((it) => (
                      <tr key={`${it.row.line}`}>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800" dir="ltr" style={{ textAlign: 'right' }}>{it.row.name}</div>
                          <div className="text-xs text-slate-500" dir="ltr" style={{ textAlign: 'right' }}>{it.row.size}</div>
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-500">{it.kind === 'new' ? '—' : num(it.current)}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                          <span className="font-semibold">{num(it.row.qty)}</span>
                          {it.kind !== 'new' && it.delta !== 0 && (
                            <span className={it.delta > 0 ? 'mr-1 text-xs text-emerald-600' : 'mr-1 text-xs text-rose-600'} dir="ltr">({it.delta > 0 ? '+' : ''}{num(it.delta)})</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          {it.row.expiry ? <span className={it.expiryChanged ? 'font-semibold text-brand-700' : 'text-slate-600'}>{dateLabel(it.row.expiry)}</span> : <span className="text-slate-400">—</span>}
                        </td>
                        <td className="px-3 py-2"><Badge tone={KIND[it.kind].tone}>{KIND[it.kind].label}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {count('same') > 0 && (
              <button type="button" className="text-sm font-semibold text-brand-600 hover:underline" onClick={() => setShowSame(!showSame)}>
                {showSame ? 'إخفاء المنتجات بدون تغيير' : `عرض المنتجات بدون تغيير (${num(count('same'))})`}
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
