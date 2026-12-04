import { clsx } from 'clsx'
import type { ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Turns an untouched optional input into a missing field. The API stores text
 * exactly as typed, spaces included, and refuses an optional field that is
 * present but blank, so "" is left out of the request rather than sent.
 */
export function optional<T extends string>(value: T | ''): T | undefined {
  return value === '' ? undefined : value
}

/**
 * A cmdk filter that keeps the items whose keywords contain the search as
 * typed, every word of it, rather than cmdk's loose letter-by-letter match,
 * which lets a code like AP-00 match half the list.
 */
export function containsFilter(
  _value: string,
  search: string,
  keywords?: string[],
) {
  const keywordText = (keywords ?? []).join(' ').toLowerCase()
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => keywordText.includes(word))
    ? 1
    : 0
}
