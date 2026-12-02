import type { TagRefColor } from '#/api/model'

export type TagColor = TagRefColor

/**
 * Each tag colour's tint, as whole class names so Tailwind finds them. Gray
 * is zinc, the app's own neutral; the rest are Tailwind's colours by name.
 */
export const tagColorStyles: Record<TagColor, { badge: string; dot: string }> =
  {
    gray: {
      badge:
        'bg-zinc-500/10 text-zinc-700 dark:bg-zinc-400/10 dark:text-zinc-300',
      dot: 'bg-zinc-500 dark:bg-zinc-400',
    },
    red: {
      badge: 'bg-red-500/10 text-red-700 dark:bg-red-400/10 dark:text-red-300',
      dot: 'bg-red-500 dark:bg-red-400',
    },
    orange: {
      badge:
        'bg-orange-500/10 text-orange-700 dark:bg-orange-400/10 dark:text-orange-300',
      dot: 'bg-orange-500 dark:bg-orange-400',
    },
    amber: {
      badge:
        'bg-amber-500/10 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300',
      dot: 'bg-amber-500 dark:bg-amber-400',
    },
    yellow: {
      badge:
        'bg-yellow-500/10 text-yellow-700 dark:bg-yellow-400/10 dark:text-yellow-300',
      dot: 'bg-yellow-500 dark:bg-yellow-400',
    },
    lime: {
      badge:
        'bg-lime-500/10 text-lime-700 dark:bg-lime-400/10 dark:text-lime-300',
      dot: 'bg-lime-500 dark:bg-lime-400',
    },
    green: {
      badge:
        'bg-green-500/10 text-green-700 dark:bg-green-400/10 dark:text-green-300',
      dot: 'bg-green-500 dark:bg-green-400',
    },
    emerald: {
      badge:
        'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300',
      dot: 'bg-emerald-500 dark:bg-emerald-400',
    },
    teal: {
      badge:
        'bg-teal-500/10 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300',
      dot: 'bg-teal-500 dark:bg-teal-400',
    },
    cyan: {
      badge:
        'bg-cyan-500/10 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300',
      dot: 'bg-cyan-500 dark:bg-cyan-400',
    },
    sky: {
      badge: 'bg-sky-500/10 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300',
      dot: 'bg-sky-500 dark:bg-sky-400',
    },
    blue: {
      badge:
        'bg-blue-500/10 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300',
      dot: 'bg-blue-500 dark:bg-blue-400',
    },
    indigo: {
      badge:
        'bg-indigo-500/10 text-indigo-700 dark:bg-indigo-400/10 dark:text-indigo-300',
      dot: 'bg-indigo-500 dark:bg-indigo-400',
    },
    violet: {
      badge:
        'bg-violet-500/10 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300',
      dot: 'bg-violet-500 dark:bg-violet-400',
    },
    purple: {
      badge:
        'bg-purple-500/10 text-purple-700 dark:bg-purple-400/10 dark:text-purple-300',
      dot: 'bg-purple-500 dark:bg-purple-400',
    },
    fuchsia: {
      badge:
        'bg-fuchsia-500/10 text-fuchsia-700 dark:bg-fuchsia-400/10 dark:text-fuchsia-300',
      dot: 'bg-fuchsia-500 dark:bg-fuchsia-400',
    },
    pink: {
      badge:
        'bg-pink-500/10 text-pink-700 dark:bg-pink-400/10 dark:text-pink-300',
      dot: 'bg-pink-500 dark:bg-pink-400',
    },
  }

/** The palette in colour-wheel order, the order a new tag takes its colour in. */
export const TAG_COLORS = Object.keys(tagColorStyles) as TagColor[]
