import { useListAssets } from '#/api/assets/assets'
import {
  getGetFloorQueryKey,
  getListFloorsQueryKey,
  useDeleteFloor,
  useGetFloor,
  useUpdateFloorStatus,
} from '#/api/floors/floors'
import { useListRooms } from '#/api/rooms/rooms'
import { AssetList } from '#/components/asset-list'
import { useGetDevice } from '#/api/devices/devices'
import { FloorDeviceList } from '#/components/floor/device-lists'
import { useDevicePlacement } from '#/components/floor/device-placement'
import { FloorPlanVersions } from '#/components/floor-plan-versions'
import {
  Detail,
  DetailEmpty,
  DetailGrid,
  DetailList,
  DetailMeta,
} from '#/components/detail-list'
import { LifecycleBadge } from '#/components/lifecycle-badge'
import { LifecycleStatusSelect } from '#/components/lifecycle-status-select'
import { Panel, PanelNotFound, PanelPending } from '#/components/panel'
import { RecordTab, RecordTabs, RecordTabsList } from '#/components/record-tabs'
import { RelatedLink, RelatedList } from '#/components/related-list'
import { RoomTypeIcon } from '#/components/room-type-icon'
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
import { toast } from '#/components/ui/toast'
import { useCan } from '#/lib/auth'
import { useLifecycleStatusLabels } from '#/lib/lifecycle'
import type { LifecycleStatus } from '#/lib/lifecycle'
import { useFloorView } from '#/components/floor/floor-view'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Crosshair, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as zod from 'zod'

const TABS = ['rooms', 'devices', 'plan', 'overview', 'files'] as const
type Tab = (typeof TABS)[number]

export const Route = createFileRoute('/_authenticated/_floor/floors/$floorId')({
  validateSearch: zod.object({
    tab: zod.enum(TABS).optional().catch(undefined),
    place: zod.string().optional().catch(undefined),
    show: zod.string().optional().catch(undefined),
  }),
  component: ViewFloor,
})

function ViewFloor() {
  const { t } = useTranslation(['floors', 'common'])
  const lifecycleStatusLabels = useLifecycleStatusLabels()
  const { floorId } = Route.useParams()
  const canWrite = useCan('records:write')
  const { data, isPending } = useGetFloor(floorId)
  const deleteFloor = useDeleteFloor()
  const updateStatus = useUpdateFloorStatus()
  const queryClient = useQueryClient()
  const { frame } = useFloorView()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const { tab = 'rooms', place, show } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { setMode } = useDevicePlacement()

  // A device sent here to be placed: the floor waits for the click that says
  // where, and the address forgets it so a reload does not start over.
  const { data: placeData } = useGetDevice(place ?? '', {
    query: { enabled: place !== undefined },
  })
  const placing = placeData?.status === 200 ? placeData.data : undefined
  useEffect(() => {
    if (!placing) return

    setMode({ kind: 'picking', device: placing })
    navigate({
      search: (search) => ({ ...search, place: undefined, tab: 'devices' }),
      replace: true,
    })
  }, [placing, setMode, navigate])

  // A device to show: its card opens and the map goes to it.
  useEffect(() => {
    if (!show) return

    setMode({ kind: 'idle', selectedId: show, focus: true })
    navigate({
      search: (search) => ({ ...search, show: undefined, tab: 'devices' }),
      replace: true,
    })
  }, [show, setMode, navigate])

  const floor = data?.status === 200 ? data.data : undefined
  const buildingId = floor?.building.id ?? ''

  const { data: roomsData } = useListRooms({ floorId })
  const rooms = roomsData?.status === 200 ? roomsData.data : []

  const { data: assetsData } = useListAssets({
    resourceType: 'floor',
    resourceId: floorId,
  })
  const assets = assetsData?.status === 200 ? assetsData.data : undefined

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

  const name = floor.name

  async function handleStatusChange(status: LifecycleStatus) {
    try {
      const res = await updateStatus.mutateAsync({
        id: floorId,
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
      queryClient.invalidateQueries({ queryKey: getGetFloorQueryKey(floorId) }),
      queryClient.invalidateQueries({ queryKey: getListFloorsQueryKey() }),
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
      const res = await deleteFloor.mutateAsync({ id: floorId })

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
    queryClient.removeQueries({ queryKey: getGetFloorQueryKey(floorId) })
    await queryClient.invalidateQueries({ queryKey: getListFloorsQueryKey() })
    toast.add({ type: 'success', description: t('delete.deleted', { name }) })
    navigate({
      to: '/buildings/$buildingId',
      params: { buildingId },
      search: { tab: 'floors' },
      replace: true,
    })
  }

  const backToBuilding = (
    <Link
      to="/buildings/$buildingId"
      params={{ buildingId }}
      search={{ tab: 'floors' }}
    />
  )

  return (
    <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
      <RecordTabs
        value={tab}
        onValueChange={(value) =>
          navigate({
            search: (search) => ({
              ...search,
              tab: value === 'rooms' ? undefined : (value as Tab),
            }),
            replace: true,
          })
        }
      >
        <Panel
          title={floor.name}
          back={backToBuilding}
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
                      <Link to="/floors/$floorId/edit" params={{ floorId }} />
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
              value={floor.status}
              onValueChange={handleStatusChange}
              readOnly={!canWrite}
              disabled={updateStatus.isPending}
              aria-label={t('detail.status')}
            />
          }
          tabs={
            <RecordTabsList>
              <RecordTab value="rooms" count={rooms.length}>
                {t('tabs.rooms')}
              </RecordTab>
              <RecordTab value="devices">{t('tabs.devices')}</RecordTab>
              <RecordTab value="plan">{t('tabs.plan')}</RecordTab>
              <RecordTab value="overview">
                {t('common:tabs.overview')}
              </RecordTab>
              <RecordTab value="files" count={assets?.length}>
                {t('common:tabs.files')}
              </RecordTab>
            </RecordTabsList>
          }
        >
          <TabsContent value="rooms">
            <DetailGrid>
              <RelatedList
                count={rooms.length}
                empty={t('detail.noRooms')}
                title={t('fields.rooms')}
                action={
                  canWrite && (
                    <Button
                      variant="ghost"
                      size="sm"
                      render={
                        <Link
                          to="/floors/$floorId/rooms/new"
                          params={{ floorId }}
                        />
                      }
                      nativeButton={false}
                    >
                      <Plus />
                      {t('detail.addRoom')}
                    </Button>
                  )
                }
              >
                {rooms.map((room) => (
                  <li key={room.id}>
                    <RelatedLink
                      to="/rooms/$roomId"
                      params={{ roomId: room.id }}
                      icon={<RoomTypeIcon type={room.roomType} />}
                      meta={<LifecycleBadge status={room.status} />}
                    >
                      {room.number && (
                        <span className="tabular-nums">{`${room.number} · `}</span>
                      )}
                      {room.name}
                      {!room.outline && (
                        <span className="text-muted-foreground">
                          {t('detail.noOutline')}
                        </span>
                      )}
                    </RelatedLink>
                  </li>
                ))}
              </RelatedList>
            </DetailGrid>
          </TabsContent>

          <TabsContent value="devices">
            <DetailGrid>
              <div className="grid content-start gap-3">
                <FloorDeviceList floorId={floorId} />
              </div>
            </DetailGrid>
          </TabsContent>

          <TabsContent value="plan">
            <DetailGrid>
              <FloorPlanVersions floorId={floorId} />
            </DetailGrid>
          </TabsContent>

          <TabsContent value="overview">
            <DetailGrid>
              <DetailList title={t('form.floor')}>
                <Detail label={t('fields.building')}>
                  <Link
                    to="/buildings/$buildingId"
                    params={{ buildingId }}
                    className="truncate hover:text-foreground hover:underline"
                  >
                    {floor.building.name}
                  </Link>
                </Detail>
                <Detail label={t('fields.number')}>
                  <span className="tabular-nums">{floor.number}</span>
                </Detail>
                <Detail label={t('fields.elevation')}>
                  {floor.elevation === undefined ? (
                    <DetailEmpty>{t('common:states.notRecorded')}</DetailEmpty>
                  ) : (
                    <span className="tabular-nums">{`${floor.elevation} m`}</span>
                  )}
                </Detail>
              </DetailList>

              <DetailMeta
                createdAt={floor.createdAt}
                updatedAt={floor.updatedAt}
              />
            </DetailGrid>
          </TabsContent>

          <TabsContent value="files">
            <div className="mx-auto w-full max-w-4xl">
              <AssetList resourceType="floor" resourceId={floorId} />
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
          <AlertDialogCancel variant="outline" disabled={deleteFloor.isPending}>
            {t('common:actions.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleteFloor.isPending}
            onClick={handleDelete}
          >
            {deleteFloor.isPending
              ? t('common:actions.deleting')
              : t('delete.label')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
