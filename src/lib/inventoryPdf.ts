import { daysToExpiry, expiryState, stockState } from '../logic/inventory'
import type { Product } from '../db/schema'
import { dateLabel, today } from './dates'
import { num } from './money'

export interface InventoryRow { p: Product; qty: number }
export interface InventoryReport {
  depotName: string
  depotPhone?: string
  depotAddress?: string
  rows: InventoryRow[]
}

// A4 at 96 dpi
const PAGE_W = 794
const PAGE_H = 1123
/** content must end above the footer line */
const CONTENT_LIMIT = PAGE_H - 72

const C = {
  brand: '#1d4ed8', brandDark: '#1e3a8a', ink: '#0f172a', muted: '#64748b', line: '#e2e8f0',
  zebra: '#f8fafc', green: '#047857', greenBg: '#ecfdf5', amber: '#b45309', amberBg: '#fffbeb', red: '#be123c', redBg: '#fff1f2',
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const pill = (text: string, fg: string, bg: string) =>
  `<span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:700;color:${fg};background:${bg};white-space:nowrap">${esc(text)}</span>`

function statusPill(qty: number, min: number) {
  const st = stockState(qty, min)
  if (st === 'out') return pill('نفد', C.red, C.redBg)
  if (st === 'low') return pill('منخفض', C.amber, C.amberBg)
  return pill('متوفر', C.green, C.greenBg)
}

function expiryCell(date?: string | null) {
  if (!date) return `<span style="color:${C.muted}">—</span>`
  const st = expiryState(date)
  const d = daysToExpiry(date)!
  const tag = st === 'expired' ? pill('منتهي', C.red, C.redBg) : st === 'soon' ? pill(d === 0 ? 'اليوم' : `بعد ${d} يوم`, C.amber, C.amberBg) : ''
  return `<span style="white-space:nowrap">${esc(dateLabel(date))}</span>${tag ? ` <span style="margin-right:4px">${tag}</span>` : ''}`
}

function header(r: InventoryReport, page: number, pages: number) {
  const contact = [r.depotPhone, r.depotAddress].filter(Boolean).map((s) => esc(s!)).join(' · ')
  return `
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid ${C.brand};padding-bottom:14px">
    <div style="display:flex;gap:12px;align-items:center">
      <div style="width:46px;height:46px;border-radius:12px;background:${C.brand};color:#fff;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800">${esc(r.depotName.trim().charAt(0) || 'د')}</div>
      <div>
        <div style="font-size:20px;font-weight:800;color:${C.ink}">${esc(r.depotName)}</div>
        <div style="font-size:12px;color:${C.muted}">${contact || 'إدارة الديبو'}</div>
      </div>
    </div>
    <div style="text-align:left">
      <div style="font-size:18px;font-weight:800;color:${C.brandDark}">تقرير جرد المنتجات</div>
      <div style="font-size:12px;color:${C.muted}">بتاريخ ${esc(dateLabel(today()))}</div>
      <div style="font-size:11px;color:${C.muted}">صفحة ${page} من ${pages}</div>
    </div>
  </div>`
}

function summary(r: InventoryReport) {
  const cases = r.rows.reduce((s, x) => s + Math.max(0, x.qty), 0)
  const value = r.rows.reduce((s, x) => s + Math.max(0, x.qty) * x.p.purchase_price, 0)
  const low = r.rows.filter((x) => stockState(x.qty, x.p.min_stock) === 'low').length
  const out = r.rows.filter((x) => stockState(x.qty, x.p.min_stock) === 'out').length
  const exp = r.rows.filter((x) => { const e = expiryState(x.p.expiry_date); return e === 'soon' || e === 'expired' }).length
  const box = (label: string, value: string, color = C.ink) => `
    <div style="flex:1;border:1px solid ${C.line};border-radius:12px;padding:10px 12px;background:#fff">
      <div style="font-size:11px;color:${C.muted};font-weight:600">${label}</div>
      <div style="font-size:19px;font-weight:800;color:${color};margin-top:2px">${value}</div>
    </div>`
  return `<div style="display:flex;gap:10px;margin-top:16px">
    ${box('عدد المنتجات', num(r.rows.length))}
    ${box('مجموع الصناديق', num(cases))}
    ${box('قيمة المخزون', `${num(value)} <span style="font-size:12px">دج</span>`, C.brandDark)}
    ${box('منخفض / نفد', `${num(low)} / ${num(out)}`, low + out ? C.amber : C.ink)}
    ${box('قريب الانتهاء', num(exp), exp ? C.red : C.ink)}
  </div>`
}

function table(rows: InventoryRow[], startIndex: number, totals: string | null) {
  const th = (t: string, align = 'right', w = '') => `<th style="padding:9px 8px;text-align:${align};font-size:11.5px;font-weight:700;color:#fff;${w ? `width:${w};` : ''}white-space:nowrap">${t}</th>`
  const td = (html: string, align = 'right', extra = '') => `<td style="padding:7px 8px;text-align:${align};vertical-align:middle;${extra}">${html}</td>`
  const body = rows.map(({ p, qty }, i) => {
    const img = p.image
      ? `<img src="${p.image}" style="width:30px;height:30px;border-radius:7px;object-fit:cover;border:1px solid ${C.line}" />`
      : `<div style="width:30px;height:30px;border-radius:7px;background:${C.zebra};border:1px dashed ${C.line}"></div>`
    const qtyColor = stockState(qty, p.min_stock) === 'out' ? C.red : stockState(qty, p.min_stock) === 'low' ? C.amber : C.ink
    return `<tr style="background:${i % 2 ? C.zebra : '#fff'};border-bottom:1px solid ${C.line}">
      ${td(String(startIndex + i + 1), 'center', `color:${C.muted};font-size:11px`)}
      ${td(`<div style="display:flex;align-items:center;gap:8px">${img}<div><div style="font-weight:700;color:${C.ink}">${esc(p.name)}</div><div style="font-size:11px;color:${C.muted}">${esc([p.flavor, p.size].filter(Boolean).join(' · ') || '—')}</div></div></div>`)}
      ${td(`<span style="font-size:15px;font-weight:800;color:${qtyColor}">${num(qty)}</span>`, 'center')}
      ${td(num(p.purchase_price), 'center')}
      ${td(`<b>${num(Math.max(0, qty) * p.purchase_price)}</b>`, 'center')}
      ${td(expiryCell(p.expiry_date))}
      ${td(statusPill(qty, p.min_stock), 'center')}
    </tr>`
  }).join('')
  return `<table style="width:100%;border-collapse:collapse;margin-top:16px;font-size:12.5px;color:${C.ink};border:1px solid ${C.line}">
    <thead><tr style="background:${C.brandDark}">
      ${th('#', 'center', '28px')}${th('المنتج')}${th('الكمية (صندوق)', 'center')}${th('سعر الشراء', 'center')}${th('القيمة (دج)', 'center')}${th('تاريخ الانتهاء')}${th('الحالة', 'center')}
    </tr></thead>
    <tbody>${body}${totals ?? ''}</tbody>
  </table>`
}

function totalsRow(r: InventoryReport) {
  const cases = r.rows.reduce((s, x) => s + Math.max(0, x.qty), 0)
  const value = r.rows.reduce((s, x) => s + Math.max(0, x.qty) * x.p.purchase_price, 0)
  return `<tr style="background:#eff6ff;font-weight:800;border-top:2px solid ${C.brand}">
    <td colspan="2" style="padding:10px 8px;text-align:right;color:${C.brandDark}">المجموع</td>
    <td style="padding:10px 8px;text-align:center;font-size:15px">${num(cases)}</td>
    <td></td>
    <td style="padding:10px 8px;text-align:center;color:${C.brandDark}">${num(value)}</td>
    <td colspan="2"></td>
  </tr>`
}

function signatures() {
  const line = (label: string) => `<div style="flex:1;text-align:center"><div style="height:44px;border-bottom:1px solid ${C.muted};margin:0 16px"></div><div style="font-size:12px;color:${C.muted};margin-top:6px">${label}</div></div>`
  return `<div style="display:flex;gap:16px;margin-top:36px">${line('توقيع المسؤول')}${line('توقيع أمين المخزن')}${line('التاريخ')}</div>`
}

function footer() {
  return `<div style="position:absolute;bottom:24px;left:40px;right:40px;display:flex;justify-content:space-between;font-size:10px;color:${C.muted};border-top:1px solid ${C.line};padding-top:8px">
    <span>الكميات بالصناديق · القيمة بسعر الشراء</span><span>أُنشئ في ${esc(new Date().toLocaleString('ar-DZ', { dateStyle: 'medium', timeStyle: 'short', numberingSystem: 'latn' }))}</span>
  </div>`
}

type PagePlan = { rows: InventoryRow[]; first: boolean; last: boolean; start: number }

function pageHtml(r: InventoryReport, plan: PagePlan, page: number, pages: number) {
  return (
    header(r, page, pages) +
    (plan.first ? summary(r) : '') +
    (plan.rows.length || plan.last ? table(plan.rows, plan.start, plan.last ? totalsRow(r) : null) : '') +
    (plan.last ? signatures() : '') +
    '<div data-end></div>' +
    footer()
  )
}

function newPage(host: HTMLElement) {
  const page = document.createElement('div')
  page.dir = 'rtl'
  page.style.cssText = `width:${PAGE_W}px;height:${PAGE_H}px;padding:36px 40px;box-sizing:border-box;background:#fff;position:relative;font-family:'Cairo Variable',Cairo,system-ui,sans-serif;color:${C.ink};letter-spacing:0`
  host.appendChild(page)
  return page
}

/** Lay pages out for real and fill each one until the table would reach the footer. */
function planPages(r: InventoryReport, host: HTMLElement): PagePlan[] {
  const probe = newPage(host)
  const fits = (plan: PagePlan) => {
    probe.innerHTML = pageHtml(r, plan, 1, 1)
    return (probe.querySelector<HTMLElement>('[data-end]')!.offsetTop) <= CONTENT_LIMIT
  }
  const plans: PagePlan[] = []
  let i = 0
  for (;;) {
    const first = plans.length === 0
    const rest = r.rows.slice(i)
    if (fits({ rows: rest, first, last: true, start: i })) {
      plans.push({ rows: rest, first, last: true, start: i })
      break
    }
    let n = Math.min(rest.length, 40)
    while (n > 1 && !fits({ rows: rest.slice(0, n), first, last: false, start: i })) n--
    plans.push({ rows: rest.slice(0, n), first, last: false, start: i })
    i += n
  }
  probe.remove()
  return plans
}

/**
 * Builds the report as real A4 HTML pages and turns them into a PDF.
 * The browser lays out the Arabic text (correct letter joining), then each page is captured at 2×.
 */
export async function buildInventoryPdf(report: InventoryReport): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')])
  await document.fonts?.ready

  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-20000px;top:0;z-index:-1'
  document.body.appendChild(host)

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  pdf.setProperties({ title: `تقرير جرد المنتجات — ${report.depotName} — ${today()}`, subject: 'جرد المنتجات', creator: 'إدارة الديبو' })
  try {
    const plans = planPages(report, host)
    for (let i = 0; i < plans.length; i++) {
      const page = newPage(host)
      page.innerHTML = pageHtml(report, plans[i], i + 1, plans.length)
      await Promise.all([...page.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r }))))
      const canvas = await html2canvas(page, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false })
      if (i > 0) pdf.addPage()
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297)
      page.remove()
    }
  } finally {
    host.remove()
  }
  return pdf.output('blob')
}

/**
 * Opens the PDF in a new tab (falls back to downloading it).
 * Call synchronously from a click so the browser allows the new tab.
 */
export function openPdf(build: () => Promise<Blob>, filename: string): Promise<'opened' | 'downloaded'> {
  const win = window.open('', '_blank')
  if (win) {
    win.document.write(`<!doctype html><html dir="rtl"><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;color:#475569">جاري إنشاء ملف PDF…</body></html>`)
  }
  return build().then(
    (blob) => {
      const url = URL.createObjectURL(new File([blob], filename, { type: 'application/pdf' }))
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000)
      if (win && !win.closed) {
        win.location.href = url
        return 'opened' as const
      }
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      return 'downloaded' as const
    },
    (e) => {
      win?.close()
      throw e
    },
  )
}
