import {
  useCreateTag,
  useDeleteTag,
  useListTags,
  useUpdateTag,
} from '#/api/tags/tags'
import type { TagResponse } from '#/api/model'
import { DataTable } from '#/components/data-table/data-table'
import { DataTableColumnHeader } from '#/components/data-table/data-table-column-header'
import type { DataTableFeatures } from '#/components/data-table/data-table-features'
import { MutedCell } from '#/components/data-table/muted-cell'
import { TableSkeleton } from '#/components/data-table/table-skeleton'
import { Panel } from '#/components/panel'
import { RecordTab, RecordTabs, RecordTabsList } from '#/components/record-tabs'
import { TagBadge, TagDot } from '#/components/tag-badge'
import type { TagKind } from '#/components/tag-badge'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { toast } from '#/components/ui/toast'
import { useCan } from '#/lib/auth'
import { ALL_LIFECYCLE_STATUSES } from '#/lib/lifecycle'
import { TAG_COLORS } from '#/lib/tags'
import type { TagColor } from '#/lib/tags'
import { cn } from '#/lib/utils'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { createColumnHelper } from '@tanstack/react-table'
import { Check, Pencil, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as zod from 'zod'

const KINDS = ['device', 'device_model', 'manufacturer'] as const

export const Route = createFileRoute('/_authenticated/_nav/devices/tags/')({
  validateSearch: zod.object({
    kind: zod.enum(KINDS).optional().catch(undefined),
  }),
  component: AllTags,
})

const columnHelper = createColumnHelper<DataTableFeatures, TagResponse>()

/** How many records carry the tag, linking to the list narrowed to them. */
function UsageLink({ tag, kind }: { tag: TagResponse; kind: TagKind }) {
  const { t } = useTranslation('tags')
  if (tag.usageCount === 0) return <MutedCell>0</MutedCell>

  const label = t(`list.usageCount.${kind}`, { count: tag.usageCount })
  // The count takes in every status, so the list has to show them all too.
  const search = { tagId: [tag.id], status: ALL_LIFECYCLE_STATUSES }
  const className = 'hover:underline'

  switch (kind) {
    case 'device':
      return (
        <Link to="/devices" search={search} className={className}>
          {label}
        </Link>
      )
    case 'device_model':
      return (
        <Link to="/devices/models" search={search} className={className}>
          {label}
        </Link>
      )
    case 'manufacturer':
      return (
        <Link
          to="/devices/manufacturers"
          search={{ tagId: search.tagId }}
          className={className}
        >
          {label}
        </Link>
      )
  }
}

function useColumns(
  kind: TagKind,
  onEdit: ((tag: TagResponse) => void) | undefined,
) {
  const { t } = useTranslation('tags')

  return useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor('name', {
          header: ({ column }) => (
            <DataTableColumnHeader column={column}>
              {t('list.name')}
            </DataTableColumnHeader>
          ),
          sortFn: 'text',
          cell: ({ row }) => <TagBadge tag={row.original} />,
        }),
        columnHelper.accessor('color', {
          header: ({ column }) => (
            <DataTableColumnHeader column={column}>
              {t('list.color')}
            </DataTableColumnHeader>
          ),
          meta: { width: '10rem' },
          cell: ({ getValue }) => (
            <span className="flex items-center gap-2 text-muted-foreground">
              <TagDot color={getValue()} />
              {t(`colors.${getValue()}`)}
            </span>
          ),
        }),
        columnHelper.accessor('usageCount', {
          header: ({ column }) => (
            <DataTableColumnHeader column={column}>
              {t('list.usage')}
            </DataTableColumnHeader>
          ),
          sortFn: 'alphanumeric',
          sortDescFirst: true,
          meta: { width: '10rem' },
          cell: ({ row }) => <UsageLink tag={row.original} kind={kind} />,
        }),
        ...(onEdit
          ? [
              columnHelper.display({
                id: 'edit',
                meta: { width: '3rem' },
                cell: ({ row }) => (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('form.editTitle')}
                    title={t('form.editTitle')}
                    onClick={(event) => {
                      event.stopPropagation()
                      onEdit(row.original)
                    }}
                  >
                    <Pencil />
                  </Button>
                ),
              }),
            ]
          : []),
      ]),
    [t, kind, onEdit],
  )
}

function AllTags() {
  const { t } = useTranslation('tags')
  const { kind = 'device' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const canWrite = useCan('records:write')
  const [editing, setEditing] = useState<TagResponse | 'new' | null>(null)
  const columns = useColumns(kind, canWrite ? setEditing : undefined)

  const { data, isPending } = useListTags({ kind })
  const tags = data?.status === 200 ? data.data : undefined

  return (
    <RecordTabs
      value={kind}
      onValueChange={(value) =>
        navigate({
          search: { kind: value === 'device' ? undefined : (value as TagKind) },
          replace: true,
        })
      }
    >
      <Panel
        title={t('list.title')}
        action={
          canWrite && (
            <Button
              size="icon"
              aria-label={t('list.new')}
              onClick={() => setEditing('new')}
            >
              <Plus />
            </Button>
          )
        }
        tabs={
          <RecordTabsList>
            {KINDS.map((value) => (
              <RecordTab key={value} value={value}>
                {t(`kinds.${value}`)}
              </RecordTab>
            ))}
          </RecordTabsList>
        }
      >
        {isPending ? (
          <TableSkeleton />
        ) : !tags ? (
          t('list.loadFailed')
        ) : (
          <DataTable
            columns={columns}
            data={tags}
            searchColumn="name"
            searchPlaceholder={t('list.search')}
            onRowClick={canWrite ? (tag) => setEditing(tag) : undefined}
          />
        )}
      </Panel>

      {editing && (
        <TagDialog
          kind={kind}
          tag={editing === 'new' ? undefined : editing}
          nextColor={TAG_COLORS[1 + ((tags?.length ?? 0) % 16)]}
          onClose={() => setEditing(null)}
        />
      )}
    </RecordTabs>
  )
}

/**
 * Creates a tag of the current kind, or renames and recolours one, with the
 * way to delete it. Saving refreshes the lists, since every record carrying
 * the tag shows its name and colour.
 */
function TagDialog({
  kind,
  tag,
  nextColor,
  onClose,
}: {
  kind: TagKind
  tag: TagResponse | undefined
  /** The colour the server gives a new tag when none is picked. */
  nextColor: TagColor
  onClose: () => void
}) {
  const { t } = useTranslation(['tags', 'common'])
  const queryClient = useQueryClient()
  const createTag = useCreateTag()
  const updateTag = useUpdateTag()
  const deleteTag = useDeleteTag()
  const [name, setName] = useState(tag?.name ?? '')
  const [color, setColor] = useState<TagColor>(tag?.color ?? nextColor)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const pending = createTag.isPending || updateTag.isPending

  // A tag shows on every record that carries it, in every list and detail,
  // so everything is read again rather than chasing each place it appears.
  async function refresh() {
    await queryClient.invalidateQueries()
  }

  async function save() {
    const trimmed = name.trim()
    if (!trimmed) return

    try {
      const res = tag
        ? await updateTag.mutateAsync({
            id: tag.id,
            data: { name: trimmed, color },
          })
        : await createTag.mutateAsync({ data: { kind, name: trimmed, color } })

      if (res.status !== 200 && res.status !== 201) {
        toast.add({
          type: 'error',
          title: t('form.couldNotSave'),
          description: res.data.detail,
        })
        return
      }
    } catch {
      toast.add({
        type: 'error',
        title: t('form.couldNotSave'),
        description: t('common:errors.requestFailed'),
      })
      return
    }

    await refresh()
    toast.add({
      type: 'success',
      description: t(tag ? 'form.saved' : 'form.created', { name: trimmed }),
    })
    onClose()
  }

  async function remove() {
    if (!tag) return

    try {
      const res = await deleteTag.mutateAsync({ id: tag.id })
      if (res.status !== 204) {
        toast.add({
          type: 'error',
          title: t('delete.couldNotDelete'),
          description: res.data.detail,
        })
        return
      }
    } catch {
      toast.add({
        type: 'error',
        title: t('delete.couldNotDelete'),
        description: t('common:errors.requestFailed'),
      })
      return
    }

    await refresh()
    toast.add({
      type: 'success',
      description: t('delete.deleted', { name: tag.name }),
    })
    onClose()
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {tag ? t('form.editTitle') : t('form.newTitle')}
            </DialogTitle>
          </DialogHeader>

          <form
            id="tag-form"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="tag-name">{t('form.name')}</Label>
              <Input
                id="tag-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="off"
                autoFocus
              />
            </div>

            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">
                {t('form.color')}
              </legend>
              <div className="grid grid-cols-9 gap-1.5">
                {TAG_COLORS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={t(`colors.${value}`)}
                    aria-pressed={color === value}
                    title={t(`colors.${value}`)}
                    onClick={() => setColor(value)}
                    className={cn(
                      'relative flex aspect-square items-center justify-center rounded-md ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      color === value && 'ring-2 ring-foreground ring-offset-2',
                    )}
                  >
                    <TagDot color={value} className="size-full rounded-md" />
                    {color === value && (
                      <Check className="absolute size-3.5 text-white" />
                    )}
                  </button>
                ))}
              </div>
            </fieldset>

            {name.trim() && (
              <TagBadge
                tag={{ name: name.trim(), color }}
                className="justify-self-start"
              />
            )}
          </form>

          <DialogFooter className="sm:justify-between">
            {tag ? (
              <Button
                variant="ghost"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setConfirmingDelete(true)}
              >
                {t('delete.label')}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose}>
                {t('common:actions.cancel')}
              </Button>
              <Button
                type="submit"
                form="tag-form"
                disabled={pending || !name.trim()}
              >
                {tag ? t('form.save') : t('form.create')}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {tag && (
        <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('delete.title', { name: tag.name })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {tag.usageCount === 0
                  ? t('delete.unused')
                  : `${t(`delete.used_${kind}`, { count: tag.usageCount })} ${t('delete.keep')}`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                variant="outline"
                disabled={deleteTag.isPending}
              >
                {t('common:actions.cancel')}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={deleteTag.isPending}
                onClick={remove}
              >
                {t('delete.label')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  )
}
