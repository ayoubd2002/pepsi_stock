import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, Plus, Truck } from 'lucide-react'
import { useAllRows, useRows } from '../../db/repo'
import type { Trip, TripItem, Worker } from '../../db/schema'
import { Badge, Button, Card, Empty, Input, PageHeader, Segmented } from '../../components/ui'
import { dzd, num } from '../../lib/money'
import { dateLabel, today } from '../../lib/dates'

export default function Trips() {
  const trips = useRows<Trip>('trips')
  const items = useRows<TripItem>('trip_items')
  const [filter, setFilter] = useState<'open' | 'all'>('open')
  const [date, setDate] = useState('')
  const allWorkers = useAllRows<Worker>('workers') // archived too, for names on old records
  const wmap = useMemo(() => new Map(allWorkers.map((w) => [w.id, w.name])), [allWorkers])
  const loaded = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of items) m.set(i.trip_id, (m.get(i.trip_id) ?? 0) + i.qty_loaded)
    return m
  }, [items])

  const list = trips
    .filter((t) => (filter === 'all' || t.status === 'open') && (!date || t.date === date))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
  const openCount = trips.filter((t) => t.status === 'open').length

  return (
    <>
      <PageHeader
        title="الخرجات"
        subtitle={openCount ? `${openCount} خرجة لم تُحاسَب بعد` : 'كل الخرجات محاسَبة'}
        action={<Link to="/trips/new"><Button><Plus size={18} />خرجة جديدة</Button></Link>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={filter} onChange={setFilter} options={[{ value: 'open', label: 'مفتوحة' }, { value: 'all', label: 'الكل' }]} />
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
        {date && <Button variant="ghost" size="sm" onClick={() => setDate('')}>مسح التاريخ</Button>}
        {!date && <Button variant="ghost" size="sm" onClick={() => setDate(today())}>اليوم</Button>}
      </div>

      {list.length === 0 ? (
        <Empty icon={<Truck size={40} />} text={filter === 'open' ? 'لا توجد خرجات مفتوحة.' : 'لا توجد خرجات.'} action={<Link to="/trips/new"><Button variant="secondary"><Plus size={18} />تحميل خرجة</Button></Link>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((t) => (
            <Link key={t.id} to={`/trips/${t.id}`} className="group">
              <Card className="p-4 transition group-hover:shadow-md group-hover:border-brand-200">
                <div className="flex items-center justify-between">
                  <div className="font-bold">{wmap.get(t.worker_id) ?? '—'}</div>
                  {t.status === 'open' ? <Badge tone="amber">مفتوحة</Badge> : <Badge tone="green">محاسَبة</Badge>}
                </div>
                <div className="mt-1 text-sm text-slate-500">{dateLabel(t.date)} · {num(loaded.get(t.id) ?? 0)} صندوق محمّل</div>
                <div className="mt-3 flex items-center justify-between text-sm">
                  {t.status === 'settled' ? (
                    <span>المبيعات <b>{dzd(t.total_sales)}</b>{t.shortage > 0 && <span className="text-rose-600"> · نقص {dzd(t.shortage)}</span>}</span>
                  ) : (
                    <span className="font-semibold text-brand-600">محاسبة الخرجة</span>
                  )}
                  <ChevronLeft size={18} className="text-slate-300 transition group-hover:-translate-x-0.5 group-hover:text-brand-500" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
