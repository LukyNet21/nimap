import {
  getListDeviceTypesQueryKey,
  useListDeviceTypes,
} from '#/api/device-types/device-types'
import { useListDeviceModels } from '#/api/device-models/device-models'
import { useCreateDevice, useListDevices } from '#/api/devices/devices'
import type { DeviceResponse, RoomResponse } from '#/api/model'
import { useListRooms } from '#/api/rooms/rooms'
import { DeviceTypeIcon } from '#/components/device-type-icon'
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
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '#/components/ui/command'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { toast } from '#/components/ui/toast'
import { useCan } from '#/lib/auth'
import { formatModelName } from '#/lib/device-models'
import { formatDeviceName } from '#/lib/devices'
import { roomAt } from '#/lib/floor-plan'
import type { LngLat } from '#/lib/floor-plan'
import { usePlanEditor } from '#/lib/plan-editor'
import { cn, containsFilter } from '#/lib/utils'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, ExternalLink, MapPin, Move, Plus, X } from 'lucide-react'
import type { Marker as MapLibreMarker } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode, Ref, SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { useDevicePlacement, usePlaceDevice } from './device-placement'
import type { PlacedDevice } from './device-placement'
import { useViewedFloor } from './floor-source'

/** The zoom from which each device's code shows under its icon. */
const LABEL_ZOOM = 19

const NO_ROOM = 'none'

/** Half a card's width and a margin: closer to a side, it opens away from it. */
const CARD_HALF = 176

function positionOf(device: DeviceResponse): LngLat | undefined {
  const coordinates = device.placement?.position?.coordinates
  return coordinates ? [coordinates[0], coordinates[1]] : undefined
}

function roomLabel(room: Pick<RoomResponse, 'name' | 'number'>) {
  return room.number ? `${room.number} · ${room.name}` : room.name
}

/** Keeps clicks, drags and the wheel inside a card from reaching the map. */
const stop = (event: SyntheticEvent) => event.stopPropagation()
const contained = {
  onClick: stop,
  onDoubleClick: stop,
  onMouseDown: stop,
  onPointerDown: stop,
  onTouchStart: stop,
  onWheel: stop,
}

/** The circle a device sits in on the floor, with its type's icon. */
function DeviceDot({
  device,
  className,
}: {
  device: PlacedDevice
  className?: string
}) {
  return (
    <span
      className={cn(
        'flex size-7 items-center justify-center rounded-full border-2 bg-background shadow-sm',
        className,
      )}
      style={{ borderColor: device.deviceType.color }}
    >
      <DeviceTypeIcon type={device.deviceType} className="size-3.5" />
    </span>
  )
}

/**
 * Everything about devices on the floor map: their markers, the card of the
 * one clicked, the ghost that follows the cursor while placing, and the
 * popover that asks which device goes where the floor was clicked.
 */
export function FloorDevices() {
  const editor = usePlanEditor()
  const { floorId } = useViewedFloor()
  const { mode, setMode } = useDevicePlacement()
  const { current: map } = useMap()
  const [labels, setLabels] = useState(false)
  const [, setSettled] = useState(0)

  const { data } = useListDevices(
    { floorId: floorId ?? '', placement: 'placed' },
    { query: { enabled: floorId !== undefined } },
  )
  const devices = floorId && data?.status === 200 ? data.data : []

  useEffect(() => {
    if (!map) return

    const update = () => setLabels(map.getZoom() >= LABEL_ZOOM)
    // An open card picks its side from where its device is on screen, which
    // only a finished move changes.
    const settle = () => setSettled((count) => count + 1)
    update()
    map.on('zoom', update)
    map.on('moveend', settle)
    return () => {
      map.off('zoom', update)
      map.off('moveend', settle)
    }
  }, [map])

  if (editor || !floorId) return null

  const picking = mode.kind !== 'idle'
  const moving = mode.kind === 'picking' ? mode.device?.id : undefined
  const selected = devices.find(
    (device) => mode.kind === 'idle' && device.id === mode.selectedId,
  )
  const selectedAt = selected && positionOf(selected)

  // A card opens away from the nearer edges, so one near the top or a side
  // of the floor does not run off the map.
  const cardAt = (point: LngLat, gap: number) => {
    if (!map) {
      return {
        anchor: 'bottom' as const,
        offset: [0, -gap] as [number, number],
      }
    }

    const { x, y } = map.project(point)
    const { clientWidth, clientHeight } = map.getContainer()
    const vertical = y < clientHeight / 2 ? 'top' : 'bottom'
    const horizontal =
      x < CARD_HALF ? '-left' : x > clientWidth - CARD_HALF ? '-right' : ''
    const dx = horizontal === '-left' ? -24 : horizontal === '-right' ? 24 : 0

    return {
      anchor: `${vertical}${horizontal}` as const,
      offset: [dx, vertical === 'top' ? gap : -gap] as [number, number],
    }
  }

  return (
    <>
      {devices.map((device) => {
        const position = positionOf(device)
        if (!position || device.id === moving) return null

        return (
          <Marker
            key={device.id}
            longitude={position[0]}
            latitude={position[1]}
            style={{ pointerEvents: picking ? 'none' : 'auto' }}
            onClick={(event) => {
              event.originalEvent.stopPropagation()
              setMode({ kind: 'idle', selectedId: device.id })
            }}
          >
            <button
              type="button"
              title={formatDeviceName(device)}
              aria-label={formatDeviceName(device)}
              className="relative flex cursor-pointer flex-col items-center"
            >
              <DeviceDot
                device={device}
                className={cn(
                  device.id === selected?.id && 'ring-2 ring-primary',
                )}
              />
              {labels && (
                <span className="absolute top-full mt-0.5 rounded bg-background/90 px-1 font-mono text-[10px] leading-tight whitespace-nowrap shadow-sm">
                  {device.code}
                </span>
              )}
            </button>
          </Marker>
        )
      })}

      {selected && selectedAt && (
        // MapLibre keeps the anchor a marker was made with, so a card that
        // should open on another side after the map moves is made again.
        <Marker
          key={cardAt(selectedAt, 20).anchor}
          longitude={selectedAt[0]}
          latitude={selectedAt[1]}
          {...cardAt(selectedAt, 20)}
          style={{ zIndex: 2 }}
        >
          <DeviceCard device={selected} />
        </Marker>
      )}

      {mode.kind === 'picking' && <Ghost device={mode.device} />}

      {mode.kind === 'choosing' && (
        <>
          <Marker longitude={mode.point[0]} latitude={mode.point[1]}>
            <span className="block size-3 rounded-full border-2 border-background bg-primary shadow" />
          </Marker>
          <Marker
            longitude={mode.point[0]}
            latitude={mode.point[1]}
            {...cardAt(mode.point, 12)}
            style={{ zIndex: 2 }}
          >
            <Chooser
              key={mode.point.join()}
              floorId={floorId}
              point={mode.point}
            />
          </Marker>
        </>
      )}
    </>
  )
}

/**
 * Follows the cursor while a device is being placed, straight through
 * MapLibre: a React render on every mouse move is what made placing a plan
 * crawl.
 */
function Ghost({ device }: { device?: PlacedDevice }) {
  const { current: map } = useMap()
  const marker = useRef<MapLibreMarker>(null)
  const [start] = useState(() => map?.getCenter())

  useEffect(() => {
    if (!map) return

    const follow = (event: { lngLat: { lng: number; lat: number } }) => {
      const element = marker.current?.getElement()
      if (element) element.style.visibility = 'visible'
      marker.current?.setLngLat(event.lngLat)
    }
    const hide = () => {
      const element = marker.current?.getElement()
      if (element) element.style.visibility = 'hidden'
    }

    map.on('mousemove', follow)
    map.on('mouseout', hide)
    return () => {
      map.off('mousemove', follow)
      map.off('mouseout', hide)
    }
  }, [map])

  if (!start) return null

  return (
    <Marker
      ref={marker}
      longitude={start.lng}
      latitude={start.lat}
      style={{ pointerEvents: 'none', visibility: 'hidden', opacity: 0.7 }}
    >
      {device ? (
        <DeviceDot device={device} />
      ) : (
        <span className="flex size-7 items-center justify-center rounded-full border-2 border-dashed border-primary bg-background">
          <Plus className="size-3.5 text-primary" />
        </span>
      )}
    </Marker>
  )
}

function Card({
  ref,
  className,
  children,
}: {
  ref?: Ref<HTMLDivElement>
  className?: string
  children: ReactNode
}) {
  return (
    <div
      ref={ref}
      {...contained}
      className={cn(
        'w-80 cursor-auto rounded-lg border bg-popover text-popover-foreground shadow-lg',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** The card of a device clicked on the floor. */
function DeviceCard({ device }: { device: DeviceResponse }) {
  const { t } = useTranslation(['devices', 'common'])
  const { setMode } = useDevicePlacement()
  const { remove, pending } = usePlaceDevice()
  const canWrite = useCan('records:write')
  const [confirming, setConfirming] = useState(false)
  const room = device.placement?.room

  return (
    <Card>
      <div className="flex items-start gap-2 p-3 pb-2">
        <DeviceTypeIcon type={device.deviceType} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">
            <span className="font-mono">{device.code}</span> {device.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {[device.deviceType.name, device.managementIp]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {room ? (
              <Link
                to="/rooms/$roomId"
                params={{ roomId: room.id }}
                className="hover:text-foreground hover:underline"
              >
                {roomLabel(room)}
              </Link>
            ) : (
              t('placement.noRoom')
            )}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('common:actions.close')}
          onClick={() => setMode({ kind: 'idle' })}
        >
          <X />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1 border-t p-2">
        <Button
          variant="ghost"
          size="sm"
          render={
            <Link to="/devices/$deviceId" params={{ deviceId: device.id }} />
          }
          nativeButton={false}
        >
          <ExternalLink />
          {t('placement.detail')}
        </Button>
        {canWrite && (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMode({ kind: 'picking', device })}
            >
              <Move />
              {t('placement.move')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setConfirming(true)}
            >
              {t('placement.remove')}
            </Button>
          </>
        )}
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('placement.removeTitle', { name: formatDeviceName(device) })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('placement.removeDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={pending}>
              {t('common:actions.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={async () => {
                if (await remove(device)) {
                  setConfirming(false)
                  setMode({ kind: 'idle' })
                }
              }}
            >
              {t('placement.remove')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

/**
 * The popover at a clicked point: the room it falls in, then which device
 * goes there, an unplaced one or a new one.
 */
function Chooser({ floorId, point }: { floorId: string; point: LngLat }) {
  const { t } = useTranslation(['devices', 'common'])
  const { setMode } = useDevicePlacement()
  const { place, pending } = usePlaceDevice()
  const [creating, setCreating] = useState(false)

  const { data: roomsData } = useListRooms({ floorId })
  const rooms = roomsData?.status === 200 ? roomsData.data : []
  const [roomId, setRoomId] = useState(
    () => roomAt(rooms, point)?.id ?? NO_ROOM,
  )

  const { data: unplacedData } = useListDevices({ placement: 'unplaced' })
  const unplaced = unplacedData?.status === 200 ? unplacedData.data : []

  // The click that opened the popover leaves the focus on the map, after any
  // autofocus has run; the search takes it once the click is done.
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = setTimeout(() =>
      root.current?.querySelector<HTMLInputElement>('[cmdk-input]')?.focus(),
    )
    return () => clearTimeout(timer)
  }, [])

  async function put(device: PlacedDevice) {
    const room = rooms.find((candidate) => candidate.id === roomId)
    const placed = await place(device, {
      floorId,
      roomId: room?.id,
      position: { type: 'Point', coordinates: point },
    })
    if (!placed) return

    toast.add({
      type: 'success',
      description: room
        ? t('placement.placedInRoom', {
            name: formatDeviceName(device),
            room: roomLabel(room),
          })
        : t('placement.placed', { name: formatDeviceName(device) }),
    })
    setMode({ kind: 'picking' })
  }

  const roomItems: Record<string, string> = {
    [NO_ROOM]: t('placement.outsideRooms'),
    ...Object.fromEntries(rooms.map((room) => [room.id, roomLabel(room)])),
  }

  return (
    <Card ref={root}>
      <div className="flex items-center gap-2 border-b p-2">
        <MapPin className="size-4 shrink-0 text-muted-foreground" />
        <Select
          items={roomItems}
          value={roomId}
          onValueChange={(value) => setRoomId(value ?? NO_ROOM)}
        >
          <SelectTrigger
            size="sm"
            aria-label={t('placement.room')}
            className="min-w-0 flex-1"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_ROOM}>{roomItems[NO_ROOM]}</SelectItem>
            {rooms
              .filter((room) => room.outline || room.id === roomId)
              .map((room) => (
                <SelectItem key={room.id} value={room.id}>
                  {roomLabel(room)}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('common:actions.close')}
          onClick={() => setMode({ kind: 'picking' })}
        >
          <X />
        </Button>
      </div>

      {creating ? (
        <QuickCreate
          floorId={floorId}
          point={point}
          roomId={roomId === NO_ROOM ? undefined : roomId}
          busy={pending}
          onBack={() => setCreating(false)}
          onCreated={put}
        />
      ) : (
        <Command
          filter={containsFilter}
          className="rounded-none! bg-transparent"
        >
          <CommandInput autoFocus placeholder={t('placement.search')} />
          <CommandList className="max-h-60">
            <CommandEmpty>{t('placement.noneUnplaced')}</CommandEmpty>
            {unplaced.length > 0 && (
              <CommandGroup heading={t('placement.unplaced')}>
                {unplaced.map((device) => (
                  <CommandItem
                    key={device.id}
                    value={device.id}
                    keywords={[
                      device.code,
                      device.name,
                      device.serialNumber ?? '',
                    ]}
                    disabled={pending}
                    onSelect={() => put(device)}
                  >
                    <DeviceTypeIcon type={device.deviceType} />
                    <span className="font-mono">{device.code}</span>
                    <span className="truncate text-muted-foreground">
                      {device.name}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandSeparator alwaysRender />
            <CommandGroup forceMount>
              <CommandItem
                value="new-device"
                forceMount
                onSelect={() => setCreating(true)}
              >
                <Plus />
                {t('placement.newDevice')}
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      )}
    </Card>
  )
}

/**
 * A new device with only what it cannot do without, a name and a model or a
 * type; the server gives it the next code. The rest waits for the full form.
 */
function QuickCreate({
  floorId,
  point,
  roomId,
  busy,
  onBack,
  onCreated,
}: {
  floorId: string
  point: LngLat
  roomId: string | undefined
  busy: boolean
  onBack: () => void
  onCreated: (device: PlacedDevice) => Promise<void>
}) {
  const { t } = useTranslation(['devices', 'common'])
  const queryClient = useQueryClient()
  const createDevice = useCreateDevice()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<
    { model: string } | { type: string } | undefined
  >()

  const { data: modelsData } = useListDeviceModels()
  const { data: typesData } = useListDeviceTypes()
  const models = modelsData?.status === 200 ? modelsData.data : []
  const types = typesData?.status === 200 ? typesData.data : []

  async function submit() {
    if (!name.trim() || !kind) return

    try {
      const res = await createDevice.mutateAsync({
        data: {
          name: name.trim(),
          deviceModelId: 'model' in kind ? kind.model : undefined,
          deviceTypeId: 'type' in kind ? kind.type : undefined,
          status: 'active',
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
        queryKey: getListDeviceTypesQueryKey(),
      })
      await onCreated(res.data)
    } catch {
      toast.add({
        type: 'error',
        title: t('new.couldNotCreate'),
        description: t('common:errors.requestFailed'),
      })
    }
  }

  const working = busy || createDevice.isPending

  return (
    <form
      className="grid gap-2 p-2"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Input
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={t('placement.quickName')}
        aria-label={t('fields.name')}
      />
      <Command
        filter={containsFilter}
        className="rounded-lg! border bg-transparent"
      >
        <CommandInput placeholder={t('placement.quickKind')} />
        <CommandList className="max-h-44">
          <CommandEmpty>{t('placement.noKind')}</CommandEmpty>
          <CommandGroup heading={t('placement.models')}>
            {models.map((model) => (
              <CommandItem
                key={model.id}
                value={`model-${model.id}`}
                keywords={[model.manufacturer.name, formatModelName(model)]}
                data-checked={
                  kind && 'model' in kind && kind.model === model.id
                }
                onSelect={() => setKind({ model: model.id })}
              >
                <DeviceTypeIcon type={model.deviceType} />
                <span className="truncate">
                  {`${model.manufacturer.name} ${formatModelName(model)}`}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading={t('placement.types')}>
            {types.map((type) => (
              <CommandItem
                key={type.id}
                value={`type-${type.id}`}
                keywords={[type.name]}
                data-checked={kind && 'type' in kind && kind.type === type.id}
                onSelect={() => setKind({ type: type.id })}
              >
                <DeviceTypeIcon type={type} />
                <span className="truncate">{type.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('placement.back')}
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          render={
            <Link
              to="/floors/$floorId/devices/new"
              params={{ floorId }}
              search={{ lon: point[0], lat: point[1], roomId }}
            />
          }
          nativeButton={false}
        >
          {t('placement.moreDetails')}
        </Button>
        <Button
          type="submit"
          size="sm"
          className="ml-auto"
          disabled={working || !name.trim() || !kind}
        >
          {working ? t('placement.creating') : t('placement.createAndPlace')}
        </Button>
      </div>
    </form>
  )
}

/**
 * What a click on the floor does while a device is being placed: with a
 * device already chosen it goes straight there, otherwise the popover asks
 * which. Answers whether the click was taken.
 */
export function usePlacementClick() {
  const { t } = useTranslation('devices')
  const { mode, setMode } = useDevicePlacement()
  const { place } = usePlaceDevice()
  const { floorId } = useViewedFloor()
  const { data: roomsData } = useListRooms(
    { floorId: floorId ?? '' },
    { query: { enabled: floorId !== undefined } },
  )
  const rooms = roomsData?.status === 200 ? roomsData.data : []

  return (point: LngLat) => {
    if (!floorId) return false

    if (mode.kind === 'choosing') {
      setMode({ kind: 'choosing', point })
      return true
    }

    if (mode.kind !== 'picking') {
      if (mode.selectedId) {
        setMode({ kind: 'idle' })
        return true
      }
      return false
    }

    const { device } = mode
    if (!device) {
      setMode({ kind: 'choosing', point })
      return true
    }

    // A room nobody has drawn cannot say the point is outside it, so a
    // device already in one stays there.
    const current = rooms.find(
      (room) =>
        room.id === device.placement?.room?.id &&
        device.placement.floor.id === floorId,
    )
    const room =
      roomAt(rooms, point) ??
      (current && !current.outline ? current : undefined)
    place(device, {
      floorId,
      roomId: room?.id,
      position: { type: 'Point', coordinates: point },
    }).then((placed) => {
      if (!placed) return

      toast.add({
        type: 'success',
        description: room
          ? t('placement.placedInRoom', {
              name: formatDeviceName(device),
              room: roomLabel(room),
            })
          : t('placement.placed', { name: formatDeviceName(device) }),
      })
      setMode({ kind: 'idle', selectedId: device.id })
    })
    return true
  }
}
