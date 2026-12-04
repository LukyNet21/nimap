import { useListTags } from '#/api/tags/tags'
import { TagDot } from '#/components/tag-badge'
import type { TagKind } from '#/components/tag-badge'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Tag } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/**
 * Which tags a list narrows to: records with at least one of them. Nothing
 * picked means no narrowing, and reports undefined, which is what the list
 * hooks take for "don't filter on this".
 */
export function TagFilter({
  kind,
  value,
  onChange,
}: {
  kind: TagKind
  value: string[] | undefined
  onChange: (tagIds: string[] | undefined) => void
}) {
  const { t } = useTranslation('tags')
  const { data } = useListTags({ kind })
  const tags = data?.status === 200 ? data.data : []
  // A tag deleted since the URL was made has no row to untick, so it is left
  // out here and dropped by the next change.
  const picked =
    data?.status === 200
      ? (value ?? []).filter((id) => tags.some((tag) => tag.id === id))
      : (value ?? [])

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('filter.label')}
        render={<Button variant="outline" />}
      >
        <Tag />
        {t('label')}
        {picked.length > 0 && (
          <span className="text-muted-foreground tabular-nums">
            {picked.length}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-auto min-w-48">
        {tags.length === 0 && (
          <div className="px-2 py-1.5 text-sm text-muted-foreground">
            {t('filter.empty')}
          </div>
        )}
        {tags.map((tag) => (
          <DropdownMenuCheckboxItem
            key={tag.id}
            checked={picked.includes(tag.id)}
            onCheckedChange={(checked) => {
              const next = checked
                ? [...picked, tag.id]
                : picked.filter((id) => id !== tag.id)
              onChange(next.length > 0 ? next : undefined)
            }}
          >
            <TagDot color={tag.color} />
            {tag.name}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
