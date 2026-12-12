import { twMerge } from 'tailwind-merge'

/** Join classes; later Tailwind classes override earlier conflicting ones (e.g. w-24 beats w-full). */
export const cx = (...c: (string | false | null | undefined)[]) => twMerge(c.filter(Boolean).join(' '))
