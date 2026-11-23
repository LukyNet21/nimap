import { useGetBuilding } from '#/api/buildings/buildings'
import type { RoomResponse } from '#/api/model'
import {
  getGetRoomQueryKey,
  getListRoomsQueryKey,
  useGetRoom,
  useUpdateRoom,
} from '#/api/rooms/rooms'
import { Panel, PanelNotFound, PanelPending } from '#/components/panel'
import {
  RoomForm,
  roomFieldsToRequest,
  roomToValues,
} from '#/components/room-form'
import type { RoomFormValues } from '#/components/room-form'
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
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

export const Route = createFileRoute(
  '/_authenticated/_map/rooms/$roomId_/edit',
)({
  beforeLoad: ({ context, params }) => {
    if (!can(context.queryClient, 'records:write')) {
      throw redirect({
        to: '/rooms/$roomId',
        params: { roomId: params.roomId },
      })
    }
  },
  component: EditRoom,
})

function EditRoom() {
  const { t } = useTranslation('rooms')
  const { roomId } = Route.useParams()
  const { data, isPending } = useGetRoom(roomId)
  const room = data?.status === 200 ? data.data : undefined

  if (isPending) {
    return (
      <PanelPending
        back={<Link to="/buildings" />}
        backLabel={t('detail.back')}
      />
    )
  }

  if (!room) {
    return (
      <PanelNotFound
        description={t('detail.notFound')}
        back={<Link to="/buildings" />}
        backLabel={t('detail.back')}
      />
    )
  }

  return <EditRoomForm room={room} />
}

function EditRoomForm({ room }: { room: RoomResponse }) {
  const { t } = useTranslation(['rooms', 'common'])
  const { fitBounds, drawPolygon, cancelDrawing } = useWorldMap()
  const updateRoom = useUpdateRoom()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const { data: buildingData } = useGetBuilding(room.building.id)
  const footprint =
    buildingData?.status === 200 ? buildingData.data.footprint : undefined

  const initialOutline = useRef(room.outline)
  useEffect(() => {
    if (initialOutline.current) drawPolygon(initialOutline.current)
    return () => cancelDrawing()
  }, [drawPolygon, cancelDrawing])

  useEffect(() => {
    const shape = initialOutline.current ?? footprint
    if (shape) fitBounds(multiPolygonBounds(shape), 21)
  }, [footprint, fitBounds])

  async function handleSubmit(value: RoomFormValues) {
    try {
      const res = await updateRoom.mutateAsync({
        id: room.id,
        data: roomFieldsToRequest(value),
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
        queryClient.invalidateQueries({ queryKey: getListRoomsQueryKey() }),
        queryClient.invalidateQueries({
          queryKey: getGetRoomQueryKey(room.id),
        }),
      ])
      toast.add({ type: 'success', description: t('edit.updated') })
      navigate({
        to: '/rooms/$roomId',
        params: { roomId: room.id },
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

  const backToDetail = <Link to="/rooms/$roomId" params={{ roomId: room.id }} />

  return (
    <Panel
      title={t('edit.title', { name: room.name })}
      back={backToDetail}
      backLabel={t('detail.backToRoom')}
    >
      <RoomForm
        formId="edit-room-form"
        defaultValues={roomToValues(room)}
        mode="edit"
        submit={t('common:actions.saveChanges')}
        submitting={t('common:actions.saving')}
        cancel={backToDetail}
        onSubmit={handleSubmit}
      />
    </Panel>
  )
}
