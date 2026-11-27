import { useListFloorPlanVersions } from '#/api/floor-plans/floor-plans'
import type { FloorPlanVersionResponseStatus } from '#/api/model'
import { RelativeDate } from '#/components/formatted-date'
import { RelatedLink, RelatedList } from '#/components/related-list'
import { Button } from '#/components/ui/button'
import { useCan } from '#/lib/auth'
import { cn } from '#/lib/utils'
import { Link } from '@tanstack/react-router'
import { FileImage, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const statusStyles: Record<FloorPlanVersionResponseStatus, string> = {
  draft: 'bg-sky-500/10 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300',
  active:
    'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300',
  archived: 'bg-muted text-muted-foreground',
}

export function FloorPlanStatusBadge({
  status,
}: {
  status: FloorPlanVersionResponseStatus
}) {
  const { t } = useTranslation('floorPlans')

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium',
        statusStyles[status],
      )}
    >
      <span
        aria-hidden
        className="size-1.5 rounded-full bg-current opacity-70"
      />
      {t(`status.${status}`)}
    </span>
  )
}

/** A floor's plan versions, newest first, each opening where it is placed. */
export function FloorPlanVersions({ floorId }: { floorId: string }) {
  const { t } = useTranslation('floorPlans')
  const canWrite = useCan('records:write')
  const { data } = useListFloorPlanVersions(floorId)
  const versions = data?.status === 200 ? data.data : undefined

  return (
    <RelatedList
      title={t('versions')}
      count={versions?.length}
      empty={t('noPlan')}
      action={
        canWrite && (
          <Button
            variant="ghost"
            size="sm"
            render={
              <Link to="/floors/$floorId/plans/new" params={{ floorId }} />
            }
            nativeButton={false}
          >
            <Upload />
            {t('upload')}
          </Button>
        )
      }
    >
      {versions?.map((version) => (
        <li key={version.id}>
          <RelatedLink
            to="/floors/$floorId/plans/$versionId"
            params={{ floorId, versionId: version.id }}
            icon={<FileImage className="size-4 text-muted-foreground" />}
            meta={<FloorPlanStatusBadge status={version.status} />}
          >
            {version.description ?? version.source.filename}
            <span className="text-muted-foreground">
              {version.source.page !== undefined &&
                ` · ${t('page', { page: version.source.page })}`}
              {' · '}
              <RelativeDate value={version.createdAt} />
            </span>
          </RelatedLink>
        </li>
      ))}
    </RelatedList>
  )
}
