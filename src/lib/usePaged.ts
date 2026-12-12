import { useState } from 'react'

/** Client-side paging that stays valid when the list shrinks. */
export function usePaged<T>(rows: T[], perPage = 10) {
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  const current = Math.min(page, pages)
  const start = (current - 1) * perPage
  return {
    page: current,
    pages,
    setPage,
    slice: rows.slice(start, start + perPage),
    from: rows.length ? start + 1 : 0,
    to: Math.min(start + perPage, rows.length),
    total: rows.length,
  }
}
