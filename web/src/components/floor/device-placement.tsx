import {
  getGetDeviceQueryKey,
  getListDevicePlacementsQueryKey,
  getListDevicesQueryKey,
  useRemoveDevicePlacement,
  useSetDevicePlacement,
} from '#/api/devices/devices'
import type { DeviceResponse, SetDevicePlacementRequest } from '#/api/model'
import { toast } from '#/components/ui/toast'
import type { LngLat } from '#/lib/floor-plan'
import { formatDeviceName } from '#/lib/devices'
import { useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export type PlacedDevice = Pick<
  DeviceResponse,
  'id' | 'code' | 'name' | 'deviceType' | 'placement'
>

/** "2.14 · Server room", or the name alone for a room without a number. */
export function roomLabel(room: { name: string; number?: string }) {
  return room.number ? `${room.number} · ${room.name}` : room.name
}

/**
 * What placing devices on the floor is doing:
 * - `idle`: the floor as it is, with one device's card open perhaps, and
 *   the map brought to it when `focus` asks;
 * - `picking`: the next click on the floor is where a device goes, a chosen
 *   one or, without one, whichever the popover at that point then picks;
 * - `choosing`: the popover at a clicked point asks which device goes there.
 */
type PlacementMode =
  | { kind: 'idle'; selectedId?: string; focus?: boolean }
  | { kind: 'picking'; device?: PlacedDevice }
  | { kind: 'choosing'; point: LngLat }

type DevicePlacementValue = {
  mode: PlacementMode
  setMode: (mode: PlacementMode) => void
}

const DevicePlacementContext = createContext<DevicePlacementValue | null>(null)

export function DevicePlacementProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<PlacementMode>({ kind: 'idle' })

  useEffect(() => {
    if (mode.kind === 'idle' && !mode.selectedId) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMode({ kind: 'idle' })
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode])

  const value = useMemo(() => ({ mode, setMode }), [mode])

  return (
    <DevicePlacementContext.Provider value={value}>
      {children}
    </DevicePlacementContext.Provider>
  )
}

export function useDevicePlacement() {
  const context = useContext(DevicePlacementContext)

  if (!context) {
    throw new Error(
      'useDevicePlacement must be used inside DevicePlacementProvider',
    )
  }

  return context
}

/**
 * Puts a device somewhere, or takes it off the map, and refreshes every list
 * and detail that shows where it is. Both say what went wrong in a toast and
 * answer whether it worked.
 */
export function usePlaceDevice() {
  const { t } = useTranslation(['devices', 'common'])
  const queryClient = useQueryClient()
  const setPlacement = useSetDevicePlacement()
  const removePlacement = useRemoveDevicePlacement()

  const refresh = useCallback(
    (id: string) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: getListDevicesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetDeviceQueryKey(id) }),
        queryClient.invalidateQueries({
          queryKey: getListDevicePlacementsQueryKey(id),
        }),
      ]),
    [queryClient],
  )

  const place = useCallback(
    async (device: PlacedDevice, data: SetDevicePlacementRequest) => {
      try {
        const res = await setPlacement.mutateAsync({ id: device.id, data })
        if (res.status !== 200) {
          toast.add({
            type: 'error',
            title: t('placement.couldNotPlace'),
            description: res.data.detail ?? t('placement.notPlaced'),
          })
          return false
        }
      } catch {
        toast.add({
          type: 'error',
          title: t('placement.couldNotPlace'),
          description: t('common:errors.requestFailed'),
        })
        return false
      }

      await refresh(device.id)
      return true
    },
    [setPlacement, refresh, t],
  )

  const remove = useCallback(
    async (device: PlacedDevice) => {
      try {
        const res = await removePlacement.mutateAsync({ id: device.id })
        if (res.status !== 204) {
          toast.add({
            type: 'error',
            title: t('placement.couldNotRemove'),
            description: res.data.detail ?? t('placement.notRemoved'),
          })
          return false
        }
      } catch {
        toast.add({
          type: 'error',
          title: t('placement.couldNotRemove'),
          description: t('common:errors.requestFailed'),
        })
        return false
      }

      await refresh(device.id)
      toast.add({
        type: 'success',
        description: t('placement.removed', {
          name: formatDeviceName(device),
        }),
      })
      return true
    },
    [removePlacement, refresh, t],
  )

  return {
    place,
    remove,
    pending: setPlacement.isPending || removePlacement.isPending,
  }
}
