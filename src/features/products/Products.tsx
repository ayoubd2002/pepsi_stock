import { useState } from 'react'
import { Package, Pencil, Plus, Archive } from 'lucide-react'
import { archive, save, useRows } from '../../db/repo'
import type { Product } from '../../db/schema'
import { Button, Card, Empty, Field, Input, Modal, NumInput, PageHeader } from '../../components/ui'
import { toast } from '../../components/toast'
import { dzd, toInt } from '../../lib/money'

const blank = { name: '', flavor: '', size: '', units_per_case: '', sale_price: '', purchase_price: '', min_stock: '' }
type Form = typeof blank

export default function Products() {
  const products = useRows<Product>('products')
  const [edit, setEdit] = useState<{ id?: string; form: Form } | null>(null)
  const [confirm, setConfirm] = useState<Product | null>(null)

  const open = (p?: Product) =>
    setEdit({
      id: p?.id,
      form: p
        ? { name: p.name, flavor: p.flavor, size: p.size, units_per_case: String(p.units_per_case), sale_price: String(p.sale_price), purchase_price: String(p.purchase_price), min_stock: String(p.min_stock) }
        : blank,
    })

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setEdit((s) => (s ? { ...s, form: { ...s.form, [k]: e.target.value } } : s))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!edit) return
    const f = edit.form
    if (!f.name.trim()) return toast('اكتب اسم المنتج', true)
    if (toInt(f.sale_price) <= 0) return toast('سعر البيع مطلوب', true)
    await save<Product>('products', {
      ...(edit.id ? { id: edit.id } : {}),
      name: f.name.trim(),
      flavor: f.flavor.trim(),
      size: f.size.trim(),
      units_per_case: toInt(f.units_per_case),
      sale_price: toInt(f.sale_price),
      purchase_price: toInt(f.purchase_price),
      min_stock: toInt(f.min_stock),
    })
    toast(edit.id ? 'تم تعديل المنتج' : 'تمت إضافة المنتج')
    setEdit(null)
  }

  async function doArchive() {
    if (!confirm) return
    await archive('products', confirm.id)
    toast('تمت الأرشفة')
    setConfirm(null)
  }

  const sorted = [...products].sort((a, b) => a.name.localeCompare(b.name, 'ar'))

  return (
    <>
      <PageHeader
        title="المنتجات"
        subtitle={`${products.length} منتج`}
        action={<Button onClick={() => open()}><Plus size={18} />منتج جديد</Button>}
      />
      {sorted.length === 0 ? (
        <Empty icon={<Package size={40} />} text="لا توجد منتجات بعد. ابدأ بإضافة الأذواق والأحجام." action={<Button onClick={() => open()}><Plus size={18} />إضافة منتج</Button>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((p) => (
            <Card key={p.id} className="p-4 transition hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-bold text-slate-900">{p.name}</div>
                  <div className="text-sm text-slate-500">{[p.flavor, p.size, p.units_per_case ? `${p.units_per_case} وحدة/صندوق` : ''].filter(Boolean).join(' · ') || '—'}</div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="sm" onClick={() => open(p)} aria-label="تعديل"><Pencil size={16} /></Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirm(p)} aria-label="أرشفة"><Archive size={16} /></Button>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                <div><div className="text-slate-500">البيع</div><div className="font-bold text-slate-900">{dzd(p.sale_price)}</div></div>
                <div><div className="text-slate-500">الشراء</div><div className="font-bold text-slate-900">{dzd(p.purchase_price)}</div></div>
                <div><div className="text-slate-500">حد التنبيه</div><div className="font-bold text-slate-900">{p.min_stock}</div></div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? 'تعديل منتج' : 'منتج جديد'}
        footer={<><Button type="submit" form="product-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={() => setEdit(null)}>إلغاء</Button></>}
      >
        {edit && (
          <form id="product-form" onSubmit={submit} className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><Field label="الاسم">{(id) => <Input id={id} value={edit.form.name} onChange={set('name')} placeholder="مثال: بيبسي" />}</Field></div>
            <Field label="الذوق">{(id) => <Input id={id} value={edit.form.flavor} onChange={set('flavor')} placeholder="كولا" />}</Field>
            <Field label="الحجم">{(id) => <Input id={id} value={edit.form.size} onChange={set('size')} placeholder="1.5L" />}</Field>
            <Field label="وحدات في الصندوق">{(id) => <NumInput id={id} value={edit.form.units_per_case} onChange={set('units_per_case')} />}</Field>
            <Field label="حد التنبيه (صناديق)">{(id) => <NumInput id={id} value={edit.form.min_stock} onChange={set('min_stock')} />}</Field>
            <Field label="سعر البيع للصندوق (دج)">{(id) => <NumInput id={id} value={edit.form.sale_price} onChange={set('sale_price')} />}</Field>
            <Field label="سعر الشراء للصندوق (دج)">{(id) => <NumInput id={id} value={edit.form.purchase_price} onChange={set('purchase_price')} />}</Field>
          </form>
        )}
      </Modal>

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="أرشفة المنتج"
        footer={<>
          <Button variant="danger" className="flex-1" onClick={doArchive}>أرشفة</Button>
          <Button variant="secondary" onClick={() => setConfirm(null)}>إلغاء</Button>
        </>}
      >
        <p className="text-sm text-slate-600">سيختفي «{confirm?.name}» من القوائم، وتبقى حركاته القديمة محفوظة.</p>
      </Modal>
    </>
  )
}
