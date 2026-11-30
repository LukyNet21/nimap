import { useListAssets } from '#/api/assets/assets'
import { getGetFloorQueryKey } from '#/api/floors/floors'
import {
  getGetRoomQueryKey,
  getListRoomsQueryKey,
  useDeleteRoom,
  useGetRoom,
  useUpdateRoomStatus,
} from '#/api/rooms/rooms'
import { AssetList } from '#/components/asset-list'
import {
  Detail,
  DetailEmpty,
  DetailGrid,
  DetailList,
  DetailMeta,
  DetailNote,
} from '#/components/detail-list'
import { LifecycleStatusSelect } from '#/components/lifecycle-status-select'
import { Panel, PanelNotFound, PanelPending } from '#/components/panel'
import { RecordTab, RecordTabs, RecordTabsList } from '#/components/record-tabs'
import { RoomTypeIcon, useRoomTypeLabel } from '#/components/room-type-icon'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import { TabsContent } from '#/components/ui/tabs'
import { useListDevices } from '#/api/devices/devices'
import { RoomDeviceList } from '#/components/floor/device-lists'
import { toast } from '#/components/ui/toast'
import { useCan } from '#/lib/auth'
import { useLifecycleStatusLabels } from '#/lib/lifecycle'
import type { LifecycleStatus } from '#/lib/lifecycle'
import { multiPolygonBounds, useWorldMap } from '#/lib/map'
import { useFloorView } from '#/components/floor/floor-view'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Crosshair, Pencil, Trash2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as zod from 'zod'

const TABS = ['overview', 'devices', 'files'] as const
type Tab = (typeof TABS)[number]

export const Route = createFileRoute('/_authenticated/_floor/rooms/$roomId')({
  validateSearch: zod.object({
    tab: zod.enum(TABS).optional().catch(undefined),
  }),
  component: ViewRoom,
})

function ViewRoom() {
  const { t } = useTranslation(['rooms', 'common', 'devices'])
  const lifecycleStatusLabels = useLifecycleStatusLabels()
  const roomTypeLabel = useRoomTypeLabel()
  const { roomId } = Route.useParams()
  const canWrite = useCan('records:write')
  const { data, isPending } = useGetRoom(roomId)
  const deleteRoom = useDeleteRoom()
  const updateStatus = useUpdateRoomStatus()
  const queryClient = useQueryClient()
  const { fitBounds } = useWorldMap()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const { tab = 'overview' } = Route.useSearch()
  const { data: devicesData } = useListDevices({ roomId })
  const navigate = Route.useNavigate()

  const room = data?.status === 200 ? data.data : undefined
  const buildingId = room?.building.id ?? ''
  const floorId = room?.floor.id ?? ''

  const { data: assetsData } = useListAssets({
    resourceType: 'room',
    resourceId: roomId,
  })
  const assets = assetsData?.status === 200 ? assetsData.data : undefined

  const outline = room?.outline
  const { frame: frameFloor } = useFloorView()
  const frame = useCallback(() => {
    if (outline) fitBounds(multiPolygonBounds(outline), 21)
    else frameFloor()
  }, [outline, fitBounds, frameFloor])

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

  // Captured before the request: after a successful delete the query is gone.
  const name = room.name

  async function handleStatusChange(status: LifecycleStatus) {
    try {
      const res = await updateStatus.mutateAsync({
        id: roomId,
        data: { status },
      })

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

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetRoomQueryKey(roomId) }),
      queryClient.invalidateQueries({ queryKey: getListRoomsQueryKey() }),
    ])
    toast.add({
      type: 'success',
      description: t('detail.statusChanged', {
        name,
        status: lifecycleStatusLabels[status].toLowerCase(),
      }),
    })
  }

  async function handleDelete() {
    try {
      const res = await deleteRoom.mutateAsync({ id: roomId })

      if (res.status !== 204) {
        setConfirmingDelete(false)
        toast.add({
          type: 'error',
          title: t('common:errors.couldNotDelete'),
          description: res.data.detail ?? t('delete.stillThere', { name }),
        })
        return
      }
    } catch {
      toast.add({
        type: 'error',
        title: t('common:errors.couldNotDelete'),
        description: t('common:errors.requestFailed'),
      })
      return
    }

    setConfirmingDelete(false)
    queryClient.removeQueries({ queryKey: getGetRoomQueryKey(roomId) })
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getListRoomsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetFloorQueryKey(floorId) }),
    ])
    toast.add({ type: 'success', description: t('delete.deleted', { name }) })
    navigate({ to: '/floors/$floorId', params: { floorId }, replace: true })
  }

  return (
    <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
      <RecordTabs
        value={tab}
        onValueChange={(value) =>
          navigate({
            search: { tab: value === 'overview' ? undefined : (value as Tab) },
            replace: true,
          })
        }
      >
        <Panel
          title={
            <span className="flex min-w-0 items-center gap-2">
              <RoomTypeIcon type={room.roomType} />
              <span className="truncate">{room.name}</span>
            </span>
          }
          back={<Link to="/floors/$floorId" params={{ floorId }} />}
          backLabel={t('detail.back')}
          action={
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('detail.frame')}
                title={t('detail.frame')}
                onClick={frame}
              >
                <Crosshair />
              </Button>
              {canWrite && (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('detail.edit')}
                    render={
                      <Link to="/rooms/$roomId/edit" params={{ roomId }} />
                    }
                    nativeButton={false}
                  >
                    <Pencil />
                  </Button>
                  <AlertDialogTrigger
                    aria-label={t('delete.label')}
                    render={<Button variant="ghost" size="icon" />}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 />
                  </AlertDialogTrigger>
                </>
              )}
            </>
          }
          summary={
            <LifecycleStatusSelect
              value={room.status}
              onValueChange={handleStatusChange}
              readOnly={!canWrite}
              disabled={updateStatus.isPending}
              aria-label={t('detail.status')}
            />
          }
          tabs={
            <RecordTabsList>
              <RecordTab value="overview">
                {t('common:tabs.overview')}
              </RecordTab>
              <RecordTab
                value="devices"
                count={
                  devicesData?.status === 200
                    ? devicesData.data.length
                    : undefined
                }
              >
                {t('devices:list.title')}
              </RecordTab>
              <RecordTab value="files" count={assets?.length}>
                {t('common:tabs.files')}
              </RecordTab>
            </RecordTabsList>
          }
        >
          <TabsContent value="overview">
            <DetailGrid>
              <DetailList title={t('form.room')}>
                <Detail label={t('fields.type')}>
                  {room.roomType ? (
                    roomTypeLabel(room.roomType)
                  ) : (
                    <DetailEmpty>{t('form.noType')}</DetailEmpty>
                  )}
                </Detail>
                <Detail label={t('fields.number')}>
                  {room.number ?? (
                    <DetailEmpty>{t('common:states.notRecorded')}</DetailEmpty>
                  )}
                </Detail>
                <Detail label={t('fields.department')}>
                  {room.department ?? (
                    <DetailEmpty>{t('common:states.notRecorded')}</DetailEmpty>
                  )}
                </Detail>
              </DetailList>

              <DetailList title={t('fields.placement')}>
                <Detail label={t('fields.building')}>
                  <Link
                    to="/buildings/$buildingId"
                    params={{ buildingId }}
                    className="truncate hover:text-foreground hover:underline"
                  >
                    {room.building.name}
                  </Link>
                </Detail>
                <Detail label={t('fields.floor')}>
                  <Link
                    to="/floors/$floorId"
                    params={{ floorId }}
                    className="truncate hover:text-foreground hover:underline"
                  >
                    {room.floor.name}
                  </Link>
                </Detail>
                <Detail label={t('form.outline')}>
                  {room.outline ? (
                    t('detail.drawn')
                  ) : (
                    <DetailEmpty>{t('detail.noOutline')}</DetailEmpty>
                  )}
                </Detail>
              </DetailList>

              {room.description && (
                <DetailNote title={t('fields.description')}>
                  {room.description}
                </DetailNote>
              )}

              {room.notes && (
                <DetailNote title={t('fields.notes')}>{room.notes}</DetailNote>
              )}

              <DetailMeta
                createdAt={room.createdAt}
                updatedAt={room.updatedAt}
              />
            </DetailGrid>
          </TabsContent>

          <TabsContent value="devices">
            <DetailGrid>
              <RoomDeviceList room={room} />
            </DetailGrid>
          </TabsContent>

          <TabsContent value="files">
            <div className="mx-auto w-full max-w-4xl">
              <AssetList resourceType="room" resourceId={roomId} />
            </div>
          </TabsContent>
        </Panel>
      </RecordTabs>

      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogMedia>
            <Trash2 />
          </AlertDialogMedia>
          <AlertDialogTitle>{t('delete.title', { name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('delete.description', {
              decommissioned: lifecycleStatusLabels.decommissioned,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline" disabled={deleteRoom.isPending}>
            {t('common:actions.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleteRoom.isPending}
            onClick={handleDelete}
          >
            {deleteRoom.isPending
              ? t('common:actions.deleting')
              : t('delete.label')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
