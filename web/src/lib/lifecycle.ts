import type { HTTPStatusCodes } from '#/api/buildings/buildings'
import { BuildingResponseStatus } from '#/api/model'
import type { ErrorModel } from '#/api/model'
import { toast } from '#/components/ui/toast'
import { useQueryClient } from '@tanstack/react-query'
import type { QueryKey } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

/**
 * Orval mints a separate enum type per schema, one for buildings, one for
 * locations, one per query parameter, but they are all the same union of the
 * same four strings. This is the name to use when the code means "a lifecycle
 * status" rather than "the status field of that particular response".
 */
export type LifecycleStatus = BuildingResponseStatus

/** What the lists show until someone asks for more, per spec 32.2. */
export const DEFAULT_LIFECYCLE_STATUSES: LifecycleStatus[] = [
  BuildingResponseStatus.planned,
  BuildingResponseStatus.active,
]

/**
 * Everything, for the screens that filter on the client: they need the rows
 * they are not showing too, because a decommissioned location still has to
 * hold the place of the live ones nested inside it.
 */
export const ALL_LIFECYCLE_STATUSES: LifecycleStatus[] = [
  BuildingResponseStatus.planned,
  BuildingResponseStatus.active,
  BuildingResponseStatus.decommissioned,
  BuildingResponseStatus.archived,
]

/**
 * Whether a status filter is the default one, in any order. A list keeping its
 * filter in the URL uses it to leave the default out, so the plain list keeps
 * a plain address.
 */
export function isDefaultLifecycleStatuses(statuses: LifecycleStatus[]) {
  return (
    statuses.length === DEFAULT_LIFECYCLE_STATUSES.length &&
    DEFAULT_LIFECYCLE_STATUSES.every((status) => statuses.includes(status))
  )
}

/**
 * Each status's name in the interface language. Orval mints a separate enum
 * per schema, but every one of them carries the same lifecycle values, so a
 * single table of labels covers all of them.
 */
export function useLifecycleStatusLabels(): Record<LifecycleStatus, string> {
  const { t } = useTranslation()

  return {
    planned: t('lifecycle.planned'),
    active: t('lifecycle.active'),
    decommissioned: t('lifecycle.decommissioned'),
    archived: t('lifecycle.archived'),
  }
}

/**
 * The statuses with their labels, listed in lifecycle order rather than the
 * order the generated enum happens to sit in, so the options read planned →
 * active → out of service.
 */
export function useLifecycleStatusOptions() {
  const labels = useLifecycleStatusLabels()

  return ALL_LIFECYCLE_STATUSES.map(
    (status) => [status, labels[status]] as [LifecycleStatus, string],
  )
}

/**
 * Changing a record's status from its detail page: the request, the toasts,
 * and refreshing the queries that show the status. Reversible, so it applies
 * straight away rather than behind a confirmation. Each namespace holds its
 * own `detail.stayed` and `detail.statusChanged`.
 */
export function useLifecycleStatusChange({
  namespace,
  mutation,
  id,
  queryKeys,
}: {
  namespace:
    'buildings' | 'locations' | 'floors' | 'rooms' | 'devices' | 'deviceModels'
  mutation: {
    mutateAsync: (variables: {
      id: string
      data: { status: LifecycleStatus }
    }) => Promise<
      | { status: 200 }
      | { status: Exclude<HTTPStatusCodes, 200>; data: ErrorModel }
    >
  }
  id: string
  queryKeys: QueryKey[]
}) {
  const { t } = useTranslation([namespace, 'common'])
  const lifecycleStatusLabels = useLifecycleStatusLabels()
  const queryClient = useQueryClient()

  return async function changeStatus(status: LifecycleStatus, name: string) {
    try {
      const res = await mutation.mutateAsync({ id, data: { status } })

      if (res.status !== 200) {
        toast.add({
          type: 'error',
          title: t('common:errors.couldNotChangeStatus'),
          description: res.data.detail ?? t('detail.stayed', { name }),
        })
        return
      }
    } catch {
      toast.add({
        type: 'error',
        title: t('common:errors.couldNotChangeStatus'),
        description: t('common:errors.requestFailed'),
      })
      return
    }

    await Promise.all(
      queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    )
    toast.add({
      type: 'success',
      description: t('detail.statusChanged', {
        name,
        status: lifecycleStatusLabels[status].toLowerCase(),
      }),
    })
  }
}
