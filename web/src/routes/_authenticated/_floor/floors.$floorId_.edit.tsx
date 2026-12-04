import {
  getGetFloorQueryKey,
  getListFloorsQueryKey,
  useGetFloor,
  useUpdateFloor,
} from '#/api/floors/floors'
import type { FloorResponse } from '#/api/model'
import {
  FloorForm,
  floorToValues,
  parseElevation,
} from '#/components/floor-form'
import type { FloorFormValues } from '#/components/floor-form'
import { Panel, PanelNotFound, PanelPending } from '#/components/panel'
import { toast } from '#/components/ui/toast'
import { can } from '#/lib/auth'
import { useQueryClient } from '@tanstack/react-query'
import {
  createFileRoute,
  Link,
  redirect,
  useNavigate,
} from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

export const Route = createFileRoute(
  '/_authenticated/_floor/floors/$floorId_/edit',
)({
  beforeLoad: ({ context, params }) => {
    if (!can(context.queryClient, 'records:write')) {
      throw redirect({
        to: '/floors/$floorId',
        params: { floorId: params.floorId },
      })
    }
  },
  component: EditFloor,
})

function EditFloor() {
  const { t } = useTranslation('floors')
  const { floorId } = Route.useParams()
  const { data, isPending } = useGetFloor(floorId)
  const floor = data?.status === 200 ? data.data : undefined

  if (isPending) {
    return (
      <PanelPending
        back={<Link to="/buildings" />}
        backLabel={t('detail.back')}
      />
    )
  }

  if (!floor) {
    return (
      <PanelNotFound
        description={t('detail.notFound')}
        back={<Link to="/buildings" />}
        backLabel={t('detail.back')}
      />
    )
  }

  return <EditFloorForm floor={floor} />
}

function EditFloorForm({ floor }: { floor: FloorResponse }) {
  const { t } = useTranslation(['floors', 'common'])
  const updateFloor = useUpdateFloor()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  async function handleSubmit(value: FloorFormValues) {
    if (value.number === undefined) return

    try {
      const res = await updateFloor.mutateAsync({
        id: floor.id,
        data: {
          name: value.name.trim(),
          number: value.number,
          elevation: parseElevation(value.elevation),
        },
      })

      if (res.status !== 200) {
        toast.add({
          type: 'error',
          title: t('common:errors.couldNotSave'),
          description: res.data.detail ?? t('edit.notUpdated'),
        })
        return
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListFloorsQueryKey() }),
        queryClient.invalidateQueries({
          queryKey: getGetFloorQueryKey(floor.id),
        }),
      ])
      toast.add({ type: 'success', description: t('edit.updated') })
      navigate({
        to: '/floors/$floorId',
        params: { floorId: floor.id },
        replace: true,
      })
    } catch {
      toast.add({
        type: 'error',
        title: t('common:errors.couldNotSave'),
        description: t('common:errors.requestFailed'),
      })
    }
  }

  const backToDetail = (
    <Link to="/floors/$floorId" params={{ floorId: floor.id }} />
  )

  return (
    <Panel
      title={t('edit.title', { name: floor.name })}
      back={backToDetail}
      backLabel={t('detail.backToFloor')}
    >
      <FloorForm
        formId="edit-floor-form"
        defaultValues={floorToValues(floor)}
        mode="edit"
        submit={t('common:actions.saveChanges')}
        submitting={t('common:actions.saving')}
        cancel={backToDetail}
        onSubmit={handleSubmit}
      />
    </Panel>
  )
}
