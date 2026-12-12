import { format } from 'date-fns'

export const today = () => format(new Date(), 'yyyy-MM-dd')
export const thisMonth = () => format(new Date(), 'yyyy-MM')
export const monthOf = (date: string) => date.slice(0, 7)

const MONTHS = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']

export function monthLabel(month: string) {
  const [y, m] = month.split('-')
  return `${MONTHS[Number(m) - 1]} ${y}`
}

export function dateLabel(date: string) {
  const [y, m, d] = date.split('-')
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`
}
