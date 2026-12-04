import { clsx } from 'clsx'
import type { ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import * as zod from 'zod'
import i18n from '#/lib/i18n'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Trims an optional input and turns a blank one into a missing field, so a
 * field holding only spaces is left out of the request rather than sent.
 */
export function optional<T extends string>(value: T | ''): T | undefined {
  const trimmed = value.trim()
  return trimmed === '' ? undefined : (trimmed as T)
}

/**
 * Checks a text field against `schema` as it will be saved, without the spaces
 * around it, so a name of only spaces counts as empty rather than filled in.
 */
export function trimmedText<T extends zod.ZodType<unknown, string>>(schema: T) {
  return zod.string().trim().pipe(schema)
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
  const keywordText = normalizeForSearch((keywords ?? []).join(' '))
  return normalizeForSearch(search)
    .split(/\s+/)
    .every((word) => keywordText.includes(word))
    ? 1
    : 0
}

/**
 * Text as a search compares it: without diacritics, case or the spaces around
 * it, so "zlutoucky" finds "Žluťoučký".
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

/**
 * Orders two texts the way the interface language sorts them, so Č comes
 * after C in Czech and "10" after "9".
 */
export function compareText(a: string, b: string): number {
  return a.localeCompare(b, i18n.resolvedLanguage, {
    numeric: true,
    sensitivity: 'base',
  })
}
