import { getListTagsQueryKey, useCreateTag, useListTags } from '#/api/tags/tags'
import type { TagRef } from '#/api/model'
import { TagDot } from '#/components/tag-badge'
import type { TagKind } from '#/components/tag-badge'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import { Field, FieldLabel } from '#/components/ui/field'
import { toast } from '#/components/ui/toast'
import { tagColorStyles } from '#/lib/tags'
import { cn } from '#/lib/utils'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

type TagsFieldApi = {
  name: string
  state: { value: string[] }
  handleBlur: () => void
  handleChange: (value: string[]) => void
}

/** A tag in the list, or the row that creates one from what was typed. */
type TagItem = TagRef & { create?: string }

/**
 * The tags of one kind of record, picked as chips. Typing a name no tag has
 * offers to create it on the spot; the new tag takes the next colour of the
 * palette, which the tags page can change later.
 */
export function TagsField({
  field,
  kind,
  hideLabel = false,
}: {
  field: TagsFieldApi
  kind: TagKind
  /** For a field alone in a section that already says what it is. */
  hideLabel?: boolean
}) {
  const { t } = useTranslation('tags')
  const queryClient = useQueryClient()
  const anchor = useComboboxAnchor()
  const [query, setQuery] = useState('')
  const createTag = useCreateTag()

  const { data } = useListTags({ kind })
  const tags: TagItem[] = data?.status === 200 ? data.data : []
  // Until the list has loaded the chips can't show the record's tags, so a
  // pick keeps them rather than dropping what it can't see.
  const unseen = data?.status === 200 ? [] : field.state.value
  const selected = field.state.value
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag) => tag !== undefined)

  const typed = query.trim()
  const exists = tags.some(
    (tag) => tag.name.toLocaleLowerCase() === typed.toLocaleLowerCase(),
  )
  const items: TagItem[] =
    typed && !exists
      ? [
          ...tags,
          {
            id: `create:${typed}`,
            name: typed,
            color: 'gray',
            create: typed,
          },
        ]
      : tags

  async function create(name: string) {
    try {
      const res = await createTag.mutateAsync({ data: { kind, name } })
      await queryClient.invalidateQueries({
        queryKey: getListTagsQueryKey({ kind }),
      })

      if (res.status === 201) return res.data.id

      const existing = res.status === 409 ? res.data.errors?.[0]?.value : null
      if (typeof existing === 'string') return existing

      toast.add({
        type: 'error',
        title: t('field.couldNotCreate'),
        description: res.data.detail,
      })
    } catch {
      toast.add({ type: 'error', title: t('field.couldNotCreate') })
    }

    return null
  }

  return (
    <Field className="relative">
      <FieldLabel htmlFor={field.name} className={cn(hideLabel && 'sr-only')}>
        {t('label')}
      </FieldLabel>
      <Combobox<TagItem, true>
        multiple
        autoHighlight
        items={items}
        value={selected}
        inputValue={query}
        onInputValueChange={setQuery}
        itemToStringLabel={(tag) => tag.name}
        isItemEqualToValue={(a, b) => a.id === b.id}
        onOpenChange={(open) => {
          if (!open) field.handleBlur()
        }}
        onValueChange={async (next) => {
          const pending = next.find((tag) => tag.create)
          const ids = [
            ...unseen,
            ...next.filter((tag) => !tag.create).map((tag) => tag.id),
          ]
          setQuery('')

          if (pending?.create) {
            const id = await create(pending.create)
            if (id && !ids.includes(id)) ids.push(id)
          }

          field.handleChange(ids)
        }}
      >
        <ComboboxChips ref={anchor} className="w-full">
          <ComboboxValue>
            {(value: TagItem[]) => (
              <>
                {value.map((tag) => (
                  <ComboboxChip
                    key={tag.id}
                    aria-label={tag.name}
                    className={cn(
                      'max-w-full',
                      tagColorStyles[tag.color].badge,
                    )}
                  >
                    <TagDot color={tag.color} className="size-1.5" />
                    <span className="truncate">{tag.name}</span>
                  </ComboboxChip>
                ))}
                <ComboboxChipsInput
                  id={field.name}
                  placeholder={value.length > 0 ? '' : t('field.placeholder')}
                  disabled={createTag.isPending}
                  // Enter picks the highlighted tag; it must not also submit
                  // the form the field sits in.
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.preventDefault()
                  }}
                />
              </>
            )}
          </ComboboxValue>
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>{t('field.empty')}</ComboboxEmpty>
          <ComboboxList>
            {(tag: TagItem) =>
              tag.create ? (
                <ComboboxItem key={tag.id} value={tag}>
                  <Plus className="text-muted-foreground" />
                  {t('field.create', { name: tag.create })}
                </ComboboxItem>
              ) : (
                <ComboboxItem key={tag.id} value={tag}>
                  <TagDot color={tag.color} />
                  {tag.name}
                </ComboboxItem>
              )
            }
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  )
}
