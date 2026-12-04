import { useGetBuilding } from '#/api/buildings/buildings'
import { getListFloorsQueryKey, useCreateFloor } from '#/api/floors/floors'
import {
  emptyFloorValues,
  FloorForm,
  parseElevation,
} from '#/components/floor-form'
import type { FloorFormValues } from '#/components/floor-form'
import { Panel } from '#/components/panel'
import { toast } from '#/components/ui/toast'
import { can } from '#/lib/auth'
import { multiPolygonBounds, useWorldMap } from '#/lib/map'
import { useQueryClient } from '@tanstack/react-query'
import {
  createFileRoute,
  Link,
  redirect,
  useNavigate,
} from '@tanstack/react-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

export const Route = createFileRoute(
  '/_authenticated/_map/buildings/$buildingId_/floors/new',
)({
  beforeLoad: ({ context }) => {
    if (!can(context.queryClient, 'records:write')) {
      throw redirect({ to: '/buildings' })
    }
  },
  component: NewFloor,
})

function NewFloor() {
  const { t } = useTranslation(['floors', 'common'])
  const { buildingId } = Route.useParams()
  const { data } = useGetBuilding(buildingId)
  const building = data?.status === 200 ? data.data : undefined
  const { fitBounds } = useWorldMap()
  const createFloor = useCreateFloor()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  useEffect(() => {
    if (building) fitBounds(multiPolygonBounds(building.footprint), 19)
  }, [building, fitBounds])

  async function handleSubmit(value: FloorFormValues) {
    if (value.number === undefined) return

    try {
      const res = await createFloor.mutateAsync({
        data: {
          buildingId,
          name: value.name.trim(),
          number: value.number,
          elevation: parseElevation(value.elevation),
          status: value.status,
        },
      })

      if (res.status !== 201) {
        toast.add({
          type: 'error',
          title: t('new.couldNotCreate'),
          description: res.data.detail ?? t('new.notCreated'),
        })
        return
      }

      await queryClient.invalidateQueries({
        queryKey: getListFloorsQueryKey(),
      })
      toast.add({
        type: 'success',
        description: t('new.created', { name: res.data.name }),
      })
      navigate({
        to: '/floors/$floorId',
        params: { floorId: res.data.id },
        replace: true,
      })
    } catch {
      toast.add({
        type: 'error',
        title: t('new.couldNotCreate'),
        description: t('common:errors.requestFailed'),
      })
    }
  }

  const backToBuilding = (
    <Link
      to="/buildings/$buildingId"
      params={{ buildingId }}
      search={{ tab: 'floors' }}
    />
  )

  return (
    <Panel
      title={t('new.title')}
      back={backToBuilding}
      backLabel={t('detail.back')}
    >
      <FloorForm
        formId="new-floor-form"
        defaultValues={emptyFloorValues}
        mode="create"
        autoFocus
        submit={t('new.submit')}
        submitting={t('new.submitting')}
        cancel={backToBuilding}
        onSubmit={handleSubmit}
      />
    </Panel>
  )
}
