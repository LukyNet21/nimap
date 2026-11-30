import { getListDeviceTypesQueryKey } from '#/api/device-types/device-types'
import { getListDevicesQueryKey, useCreateDevice } from '#/api/devices/devices'
import { DeviceForm } from '#/components/device-form'
import { usePlaceDevice } from '#/components/floor/device-placement'
import { Panel } from '#/components/panel'
import { toast } from '#/components/ui/toast'
import { can } from '#/lib/auth'
import {
  deviceToRequest,
  emptyDeviceValues,
  formatDeviceName,
} from '#/lib/devices'
import type { DeviceFormValues } from '#/lib/devices'
import { useQueryClient } from '@tanstack/react-query'
import {
  createFileRoute,
  Link,
  redirect,
  useNavigate,
} from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import * as zod from 'zod'

export const Route = createFileRoute(
  '/_authenticated/_floor/floors/$floorId_/devices/new',
)({
  validateSearch: zod.object({
    lon: zod.number().optional().catch(undefined),
    lat: zod.number().optional().catch(undefined),
    roomId: zod.string().optional().catch(undefined),
  }),
  beforeLoad: ({ context }) => {
    if (!can(context.queryClient, 'records:write')) {
      throw redirect({ to: '/buildings' })
    }
  },
  component: NewDeviceOnFloor,
})

/**
 * The full device form for a device that goes straight onto the floor, where
 * the popover's short form is not enough. The spot and the room come along
 * from where the floor was clicked.
 */
function NewDeviceOnFloor() {
  const { t } = useTranslation(['devices', 'common'])
  const { floorId } = Route.useParams()
  const { lon, lat, roomId } = Route.useSearch()
  const createDevice = useCreateDevice()
  const { place } = usePlaceDevice()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const back = (
    <Link
      to="/floors/$floorId"
      params={{ floorId }}
      search={{ tab: 'devices' }}
    />
  )

  async function handleSubmit(values: DeviceFormValues) {
    try {
      const res = await createDevice.mutateAsync({
        data: { ...deviceToRequest(values), status: values.status },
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
        queryClient.invalidateQueries({ queryKey: getListDevicesQueryKey() }),
        queryClient.invalidateQueries({
          queryKey: getListDeviceTypesQueryKey(),
        }),
      ])

      const placed = await place(res.data, {
        floorId,
        roomId,
        position:
          lon !== undefined && lat !== undefined
            ? { type: 'Point', coordinates: [lon, lat] }
            : undefined,
      })
      toast.add({
        type: 'success',
        description: placed
          ? t('placement.placed', { name: formatDeviceName(res.data) })
          : t('new.created', { name: formatDeviceName(res.data) }),
      })
      navigate({
        to: '/floors/$floorId',
        params: { floorId },
        search: { tab: 'devices' },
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

  return (
    <Panel
      title={t('placement.newOnFloor')}
      back={back}
      backLabel={t('detail.back')}
    >
      <DeviceForm
        formId="new-floor-device-form"
        defaultValues={emptyDeviceValues}
        submit={t('new.submit')}
        submitting={t('new.submitting')}
        cancel={back}
        onSubmit={handleSubmit}
      />
    </Panel>
  )
}
