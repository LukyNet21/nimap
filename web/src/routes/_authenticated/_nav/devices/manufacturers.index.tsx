import { useListManufacturers } from '#/api/manufacturers/manufacturers'
import type { ManufacturerResponse } from '#/api/model'
import { DataTable } from '#/components/data-table/data-table'
import { DataTableColumnHeader } from '#/components/data-table/data-table-column-header'
import type { DataTableFeatures } from '#/components/data-table/data-table-features'
import { MutedCell } from '#/components/data-table/muted-cell'
import { TableSkeleton } from '#/components/data-table/table-skeleton'
import { Panel } from '#/components/panel'
import { TagList } from '#/components/tag-badge'
import { TagFilter } from '#/components/tag-filter'
import { Button } from '#/components/ui/button'
import { useCan } from '#/lib/auth'
import { RelativeDate } from '#/components/formatted-date'
import { keepPreviousData } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { createColumnHelper } from '@tanstack/react-table'
import { Plus } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import * as zod from 'zod'

/** The tag filter lives in the URL, named like the API's query parameter. */
const searchSchema = zod.object({
  tagId: zod.array(zod.string()).min(1).optional().catch(undefined),
})

export const Route = createFileRoute(
  '/_authenticated/_nav/devices/manufacturers/',
)({
  validateSearch: searchSchema,
  component: RouteComponent,
})

const columnHelper = createColumnHelper<
  DataTableFeatures,
  ManufacturerResponse
>()

// Built in a hook so the headers follow the interface language.
function useColumns() {
  const { t } = useTranslation(['manufacturers', 'tags'])

  return useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor('name', {
          header: ({ column }) => (
            <DataTableColumnHeader column={column}>
              {t('fields.name')}
            </DataTableColumnHeader>
          ),
          sortFn: 'text',
          filterFn: (row, _columnId, filterValue) => {
            const needle = String(filterValue).toLowerCase()

            return [
              row.original.name,
              row.original.website,
              ...(row.original.tags ?? []).map((tag) => tag.name),
            ].some((text) => text?.toLowerCase().includes(needle))
          },
          cell: ({ row, getValue }) => (
            <Link
              to="/devices/manufacturers/$manufacturerId"
              params={{ manufacturerId: row.original.id }}
              className="block truncate font-medium hover:underline"
            >
              {getValue()}
            </Link>
          ),
        }),
        columnHelper.accessor('website', {
          header: ({ column }) => (
            <DataTableColumnHeader column={column}>
              {t('fields.website')}
            </DataTableColumnHeader>
          ),
          sortFn: 'text',
          cell: ({ getValue }) => {
            if (getValue()) {
              return (
                <a
                  className="block truncate text-muted-foreground hover:underline"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={getValue()}
                >
                  {getValue()}
                </a>
              )
            }

            return <MutedCell />
          },
        }),
        columnHelper.accessor(
          (manufacturer) =>
            (manufacturer.tags ?? []).map((tag) => tag.name).join(', '),
          {
            id: 'tags',
            header: ({ column }) => (
              <DataTableColumnHeader column={column}>
                {t('tags:label')}
              </DataTableColumnHeader>
            ),
            sortFn: 'text',
            cell: ({ row }) => <TagList tags={row.original.tags} />,
          },
        ),
        columnHelper.accessor('updatedAt', {
          header: ({ column }) => (
            <DataTableColumnHeader column={column}>
              {t('fields.updated')}
            </DataTableColumnHeader>
          ),
          sortFn: 'datetime',
          sortDescFirst: true,
          meta: { width: '9rem' },
          cell: ({ getValue }) => (
            <RelativeDate
              value={getValue()}
              className="text-muted-foreground"
            />
          ),
        }),
      ]),
    [t],
  )
}

function RouteComponent() {
  const { t } = useTranslation('manufacturers')
  const columns = useColumns()
  const canWrite = useCan('records:write')
  const { tagId } = Route.useSearch()
  const navigateSearch = Route.useNavigate()
  const { data: manufacturers, isPending } = useListManufacturers(
    { tagId },
    { query: { placeholderData: keepPreviousData } },
  )
  const navigate = useNavigate()

  if (isPending)
    return (
      <Panel title={t('list.title')}>
        <TableSkeleton />
      </Panel>
    )

  if (!manufacturers || manufacturers.status != 200)
    return <Panel title={t('list.title')}>{t('list.loadFailed')}</Panel>

  return (
    <Panel
      title={t('list.title')}
      action={
        canWrite && (
          <Button
            size="icon"
            aria-label={t('list.new')}
            render={<Link to="/devices/manufacturers/new" />}
            nativeButton={false}
          >
            <Plus />
          </Button>
        )
      }
    >
      <DataTable
        columns={columns}
        data={manufacturers.data}
        searchColumn="name"
        searchPlaceholder={t('list.search')}
        actions={
          <TagFilter
            kind="manufacturer"
            value={tagId}
            onChange={(value) =>
              navigateSearch({ search: { tagId: value }, replace: true })
            }
          />
        }
        onClearFilters={
          tagId
            ? () => navigateSearch({ search: {}, replace: true })
            : undefined
        }
        onRowClick={(manufacturer) =>
          navigate({
            to: '/devices/manufacturers/$manufacturerId',
            params: { manufacturerId: manufacturer.id },
          })
        }
      />
    </Panel>
  )
}
