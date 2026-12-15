import { useRef, useState } from 'react'
import { Camera, Trash2 } from 'lucide-react'
import { save } from '../../db/repo'
import type { Product, StockMovement } from '../../db/schema'
import { Button, Field, Input, Modal, NumInput } from '../../components/ui'
import { Thumb } from '../../components/table'
import { toast } from '../../components/toast'
import { compressImage } from '../../lib/image'
import { toInt } from '../../lib/money'
import { today } from '../../lib/dates'

type Form = {
  name: string; flavor: string; size: string; units_per_case: string
  sale_price: string; purchase_price: string; min_stock: string
  expiry_date: string; image: string | null; qty: string
}

function toForm(p?: Product | null): Form {
  return {
    name: p?.name ?? '', flavor: p?.flavor ?? '', size: p?.size ?? '',
    units_per_case: p ? String(p.units_per_case) : '', sale_price: p ? String(p.sale_price) : '',
    purchase_price: p ? String(p.purchase_price) : '', min_stock: p ? String(p.min_stock) : '',
    expiry_date: p?.expiry_date ?? '', image: p?.image ?? null, qty: '',
  }
}

/** Add / edit product. Mounted with a key so it starts fresh for each product. */
export default function ProductForm({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const [f, setF] = useState<Form>(() => toForm(product))
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  async function pickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    if (!picked.type.startsWith('image/')) return toast('اختر صورة', true)
    try {
      const image = await compressImage(picked)
      setF((s) => ({ ...s, image }))
    } catch {
      toast('تعذّر قراءة الصورة', true)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!f.name.trim()) return toast('اكتب اسم المنتج', true)
    if (toInt(f.sale_price) <= 0) return toast('سعر البيع مطلوب', true)
    setBusy(true)
    const qty = toInt(f.qty)
    if (qty < 0) { setBusy(false); return toast('الكمية لا يمكن أن تكون سالبة', true) }
    const id = await save<Product>('products', {
      ...(product ? { id: product.id } : {}),
      name: f.name.trim(), flavor: f.flavor.trim(), size: f.size.trim(),
      units_per_case: toInt(f.units_per_case), sale_price: toInt(f.sale_price),
      purchase_price: toInt(f.purchase_price), min_stock: toInt(f.min_stock),
      expiry_date: f.expiry_date || null, image: f.image,
    })
    // Opening stock: recorded as a count (جرد), not a purchase, so it doesn't inflate purchase stats.
    if (!product && qty > 0) {
      await save<StockMovement>('stock_movements', {
        product_id: id, qty, type: 'adjust', unit_cost: toInt(f.purchase_price), date: today(), note: 'مخزون أولي',
      })
    }
    toast(product ? 'تم تعديل المنتج' : 'تمت إضافة المنتج')
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={product ? 'تعديل منتج' : 'منتج جديد'} wide
      footer={<><Button type="submit" form="product-form" className="flex-1" disabled={busy}>حفظ</Button><Button variant="secondary" onClick={onClose}>إلغاء</Button></>}>
      <form id="product-form" onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-4 rounded-2xl bg-slate-50 p-3">
          <Thumb src={f.image} alt={f.name || 'صورة المنتج'} size="lg" />
          <div className="space-y-2">
            <div className="text-sm font-semibold text-slate-700">صورة المنتج</div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => file.current?.click()}><Camera size={15} />{f.image ? 'تغيير' : 'إضافة صورة'}</Button>
              {f.image && <Button size="sm" variant="ghost" onClick={() => setF({ ...f, image: null })}><Trash2 size={15} />إزالة</Button>}
            </div>
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={pickImage} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Field label="الاسم">{(id) => <Input id={id} value={f.name} onChange={set('name')} placeholder="مثال: بيبسي" />}</Field></div>
          <Field label="الذوق">{(id) => <Input id={id} value={f.flavor} onChange={set('flavor')} placeholder="كولا" />}</Field>
          <Field label="الحجم">{(id) => <Input id={id} value={f.size} onChange={set('size')} placeholder="1.5L" />}</Field>
          <Field label="سعر البيع للصندوق (دج)">{(id) => <NumInput id={id} value={f.sale_price} onChange={set('sale_price')} />}</Field>
          <Field label="سعر الشراء للصندوق (دج)">{(id) => <NumInput id={id} value={f.purchase_price} onChange={set('purchase_price')} />}</Field>
          <Field label="وحدات في الصندوق">{(id) => <NumInput id={id} value={f.units_per_case} onChange={set('units_per_case')} />}</Field>
          <Field label="حد التنبيه (صناديق)">{(id) => <NumInput id={id} value={f.min_stock} onChange={set('min_stock')} />}</Field>
          {!product && <div className="col-span-2"><Field label="الكمية الموجودة في المخزون (صناديق)" hint="اختياري — عدد الصناديق التي عندك الآن">{(id) => <NumInput id={id} value={f.qty} onChange={set('qty')} placeholder="0" />}</Field></div>}
          <div className="col-span-2"><Field label="تاريخ انتهاء الصلاحية" hint="اختياري — يظهر تنبيه قبل 30 يومًا من الانتهاء">{(id) => <Input id={id} type="date" value={f.expiry_date} onChange={set('expiry_date')} />}</Field></div>
        </div>
      </form>
    </Modal>
  )
}
