import type { TagRef } from '#/api/model'
import { tagColorStyles } from '#/lib/tags'
import type { TagColor } from '#/lib/tags'
import { cn } from '#/lib/utils'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

export type TagKind = 'device' | 'device_model' | 'manufacturer'

export function TagDot({
  color,
  className,
}: {
  color: TagColor
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'size-2 shrink-0 rounded-full',
        tagColorStyles[color].dot,
        className,
      )}
    />
  )
}

export function TagBadge({
  tag,
  className,
}: {
  tag: Pick<TagRef, 'name' | 'color'>
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium',
        tagColorStyles[tag.color].badge,
        className,
      )}
    >
      <TagDot color={tag.color} className="size-1.5" />
      <span className="truncate">{tag.name}</span>
    </span>
  )
}

/** A tag that opens the list of its kind narrowed to records carrying it. */
function TagLink({ tag, kind }: { tag: TagRef; kind: TagKind }) {
  const badge = <TagBadge tag={tag} className="hover:underline" />
  const search = { tagId: [tag.id] }

  switch (kind) {
    case 'device':
      return (
        <Link to="/devices" search={search} className="max-w-full min-w-0">
          {badge}
        </Link>
      )
    case 'device_model':
      return (
        <Link
          to="/devices/models"
          search={search}
          className="max-w-full min-w-0"
        >
          {badge}
        </Link>
      )
    case 'manufacturer':
      return (
        <Link
          to="/devices/manufacturers"
          search={search}
          className="max-w-full min-w-0"
        >
          {badge}
        </Link>
      )
  }
}

/**
 * A record's tags in a row that wraps. With `kind` each one links to the list
 * of that kind filtered to it; without, they are plain badges, as a table
 * row whose own click opens the record needs them. Nothing when there are
 * none.
 */
export function TagList({
  tags,
  kind,
  className,
}: {
  tags: TagRef[] | undefined
  kind?: TagKind
  className?: string
}): ReactNode {
  if (!tags || tags.length === 0) return null

  return (
    <span className={cn('flex max-w-full min-w-0 flex-wrap gap-1', className)}>
      {tags.map((tag) =>
        kind ? (
          <TagLink key={tag.id} tag={tag} kind={kind} />
        ) : (
          <TagBadge key={tag.id} tag={tag} />
        ),
      )}
    </span>
  )
}
