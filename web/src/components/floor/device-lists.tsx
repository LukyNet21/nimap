import { useListDevices } from '#/api/devices/devices'
import type { DeviceResponse, RoomResponse } from '#/api/model'
import { DeviceTypeIcon } from '#/components/device-type-icon'
import { RelatedLink, RelatedList } from '#/components/related-list'
import { Button } from '#/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '#/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { toast } from '#/components/ui/toast'
import { useCan } from '#/lib/auth'
import { formatDeviceName } from '#/lib/devices'
import { cn, containsFilter } from '#/lib/utils'
import { Link } from '@tanstack/react-router'
import { ChevronRight, Crosshair, Plus } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  roomLabel,
  useDevicePlacement,
  usePlaceDevice,
} from './device-placement'

function DeviceRow({
  device,
  meta,
  onClick,
}: {
  device: DeviceResponse
  meta?: ReactNode
  onClick: () => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
      >
        <DeviceTypeIcon type={device.deviceType} />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-mono">{device.code}</span> {device.name}
        </span>
        {meta && (
          <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>
        )}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  )
}

/** A device not placed anywhere yet, found by its code, name or serial number. */
export function UnplacedDeviceItem({
  device,
  disabled,
  onSelect,
}: {
  device: DeviceResponse
  disabled: boolean
  onSelect: () => void
}) {
  return (
    <CommandItem
      value={device.id}
      keywords={[device.code, device.name, device.serialNumber ?? '']}
      disabled={disabled}
      onSelect={onSelect}
    >
      <DeviceTypeIcon type={device.deviceType} />
      <span className="font-mono">{device.code}</span>
      <span className="truncate text-muted-foreground">{device.name}</span>
    </CommandItem>
  )
}

/**
 * The floor's devices. A row opens the device's card on the map, or, for a
 * device known only by its room, starts placing it there. Below them the
 * devices placed nowhere yet, each a click away from the floor.
 */
export function FloorDeviceList({ floorId }: { floorId: string }) {
  const { t } = useTranslation('devices')
  const canWrite = useCan('records:write')
  const { setMode } = useDevicePlacement()

  const { data } = useListDevices({ floorId, placement: 'placed' })
  const devices = data?.status === 200 ? data.data : []

  const { data: unplacedData } = useListDevices(
    { placement: 'unplaced' },
    { query: { enabled: canWrite } },
  )
  const unplaced = unplacedData?.status === 200 ? unplacedData.data : []

  return (
    <>
      <RelatedList
        count={devices.length}
        title={t('list.title')}
        empty={t('placement.noneOnFloor')}
        action={
          canWrite && (
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMode({ kind: 'picking' })}
              >
                <Crosshair />
                {t('placement.place')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                render={
                  <Link
                    to="/floors/$floorId/devices/new"
                    params={{ floorId }}
                  />
                }
                nativeButton={false}
              >
                <Plus />
                {t('list.new')}
              </Button>
            </div>
          )
        }
      >
        {devices.map((device) => {
          const room = device.placement?.room
          const located = !!device.placement?.position

          return (
            <DeviceRow
              key={device.id}
              device={device}
              meta={
                <>
                  {room && roomLabel(room)}
                  {!located && (
                    <span className={cn(room && 'ml-1.5')}>
                      {t('placement.noPosition')}
                    </span>
                  )}
                </>
              }
              onClick={() =>
                setMode(
                  located || !canWrite
                    ? { kind: 'idle', selectedId: device.id, focus: true }
                    : { kind: 'picking', device },
                )
              }
            />
          )
        })}
      </RelatedList>

      {canWrite && unplaced.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="group flex w-full items-center gap-1 px-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            <ChevronRight className="size-3.5 transition-transform group-data-panel-open:rotate-90" />
            {t('placement.unplaced')}
            <span className="tabular-nums">{unplaced.length}</span>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-1.5 max-h-80 divide-y overflow-y-auto rounded-lg border bg-card">
              {unplaced.map((device) => (
                <DeviceRow
                  key={device.id}
                  device={device}
                  meta={t('placement.placeOnMap')}
                  onClick={() => setMode({ kind: 'picking', device })}
                />
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  )
}

/**
 * The devices in a room, and a way to add one without saying exactly where:
 * a room is a full placement of its own.
 */
export function RoomDeviceList({ room }: { room: RoomResponse }) {
  const { t } = useTranslation('devices')
  const canWrite = useCan('records:write')
  const { place, pending } = usePlaceDevice()
  const [adding, setAdding] = useState(false)

  const { data } = useListDevices({ roomId: room.id })
  const devices = data?.status === 200 ? data.data : []

  const { data: unplacedData } = useListDevices(
    { placement: 'unplaced' },
    { query: { enabled: adding } },
  )
  const unplaced = unplacedData?.status === 200 ? unplacedData.data : []
  const roomName = roomLabel(room)

  async function add(device: DeviceResponse) {
    const placed = await place(device, {
      floorId: room.floor.id,
      roomId: room.id,
    })
    if (!placed) return

    setAdding(false)
    toast.add({
      type: 'success',
      description: t('placement.placedInRoom', {
        name: formatDeviceName(device),
        room: roomName,
      }),
    })
  }

  return (
    <>
      <RelatedList
        count={devices.length}
        title={t('list.title')}
        empty={t('placement.noneInRoom')}
        action={
          canWrite && (
            <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
              <Plus />
              {t('placement.placeInRoom')}
            </Button>
          )
        }
      >
        {devices.map((device) => (
          <li key={device.id}>
            <RelatedLink
              to="/devices/$deviceId"
              params={{ deviceId: device.id }}
              icon={<DeviceTypeIcon type={device.deviceType} />}
              meta={
                !device.placement?.position && (
                  <span className="text-muted-foreground">
                    {t('placement.noPosition')}
                  </span>
                )
              }
            >
              <span className="font-mono">{device.code}</span> {device.name}
            </RelatedLink>
          </li>
        ))}
      </RelatedList>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="gap-3 p-0 sm:max-w-md">
          <DialogHeader className="px-4 pt-4">
            <DialogTitle>
              {t('placement.placeInRoomTitle', { room: roomName })}
            </DialogTitle>
            <DialogDescription>
              {t('placement.placeInRoomDescription')}
            </DialogDescription>
          </DialogHeader>
          <Command
            filter={containsFilter}
            className="rounded-none! border-t bg-transparent"
          >
            <CommandInput autoFocus placeholder={t('placement.search')} />
            <CommandList className="max-h-72">
              <CommandEmpty>{t('placement.noneUnplaced')}</CommandEmpty>
              {unplaced.map((device) => (
                <UnplacedDeviceItem
                  key={device.id}
                  device={device}
                  disabled={pending}
                  onSelect={() => add(device)}
                />
              ))}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  )
}
