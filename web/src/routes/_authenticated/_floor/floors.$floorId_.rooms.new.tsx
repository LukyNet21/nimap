import { getGetFloorQueryKey } from '#/api/floors/floors'
import { getListRoomsQueryKey, useCreateRoom } from '#/api/rooms/rooms'
import { Panel } from '#/components/panel'
import {
  emptyRoomValues,
  RoomForm,
  roomFieldsToRequest,
} from '#/components/room-form'
import type { RoomFormValues } from '#/components/room-form'
import { toast } from '#/components/ui/toast'
import { can } from '#/lib/auth'
import { useWorldMap } from '#/lib/map'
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
  '/_authenticated/_floor/floors/$floorId_/rooms/new',
)({
  beforeLoad: ({ context }) => {
    if (!can(context.queryClient, 'records:write')) {
      throw redirect({ to: '/buildings' })
    }
  },
  component: NewRoom,
})

function NewRoom() {
  const { t } = useTranslation(['rooms', 'common'])
  const { floorId } = Route.useParams()
  const { cancelDrawing } = useWorldMap()
  const createRoom = useCreateRoom()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  useEffect(() => cancelDrawing, [cancelDrawing])

  async function handleSubmit(value: RoomFormValues) {
    try {
      const res = await createRoom.mutateAsync({
        data: {
          ...roomFieldsToRequest(value),
          floorId,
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

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListRoomsQueryKey() }),
        queryClient.invalidateQueries({
          queryKey: getGetFloorQueryKey(floorId),
        }),
      ])
      toast.add({
        type: 'success',
        description: t('new.created', { name: res.data.name }),
      })
      navigate({
        to: '/rooms/$roomId',
        params: { roomId: res.data.id },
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

  const backToFloor = <Link to="/floors/$floorId" params={{ floorId }} />

  return (
    <Panel
      title={t('new.title')}
      back={backToFloor}
      backLabel={t('detail.back')}
    >
      <RoomForm
        formId="new-room-form"
        defaultValues={emptyRoomValues}
        mode="create"
        autoFocus
        submit={t('new.submit')}
        submitting={t('new.submitting')}
        cancel={backToFloor}
        onSubmit={handleSubmit}
      />
    </Panel>
  )
}
