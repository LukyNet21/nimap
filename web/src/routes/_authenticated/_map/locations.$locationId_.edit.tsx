import {
  getGetLocationQueryKey,
  getListLocationsQueryKey,
  useGetLocation,
  useUpdateLocation,
} from '#/api/locations/locations'
import type { LocationResponse } from '#/api/model'
import {
  LocationForm,
  locationToRequest,
  locationToValues,
} from '#/components/location-form'
import type { LocationFormValues } from '#/components/location-form'
import { Panel, PanelNotFound, PanelPending } from '#/components/panel'
import { toast } from '#/components/ui/toast'
import { can } from '#/lib/auth'
import { multiPolygonBounds, useSeedPolygon, useWorldMap } from '#/lib/map'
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
  '/_authenticated/_map/locations/$locationId_/edit',
)({
  beforeLoad: ({ context }) => {
    if (!can(context.queryClient, 'records:write')) {
      throw redirect({ to: '/locations' })
    }
  },
  component: EditLocation,
})

function EditLocation() {
  const { t } = useTranslation('locations')
  const { locationId } = Route.useParams()
  const { data, isPending } = useGetLocation(locationId)

  const location = data?.status === 200 ? data.data : undefined

  if (isPending) {
    return (
      <PanelPending
        back={<Link to="/locations" />}
        backLabel={t('detail.back')}
      />
    )
  }

  if (!location) {
    return (
      <PanelNotFound
        description={t('detail.notFound')}
        back={<Link to="/locations" />}
        backLabel={t('detail.back')}
      />
    )
  }

  return <EditLocationForm location={location} />
}

function EditLocationForm({ location }: { location: LocationResponse }) {
  const { t } = useTranslation(['locations', 'common'])
  const { fitBounds, cancelPicking, seedPoint } = useWorldMap()
  const updateLocation = useUpdateLocation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const initialArea = useSeedPolygon(location.area)

  const initialPoint = useRef(
    location.representativePointManual
      ? location.representativePoint
      : undefined,
  )
  useEffect(() => {
    seedPoint(initialPoint.current)
    return () => cancelPicking()
  }, [seedPoint, cancelPicking])

  useEffect(() => {
    const bounds = initialArea && multiPolygonBounds(initialArea)
    if (bounds) fitBounds(bounds)
  }, [fitBounds, initialArea])

  async function handleSubmit(value: LocationFormValues) {
    try {
      const res = await updateLocation.mutateAsync({
        id: location.id,
        data: locationToRequest(value),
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
        queryClient.invalidateQueries({ queryKey: getListLocationsQueryKey() }),
        queryClient.invalidateQueries({
          queryKey: getGetLocationQueryKey(location.id),
        }),
      ])
      toast.add({ type: 'success', description: t('edit.updated') })
      navigate({
        to: '/locations/$locationId',
        params: { locationId: location.id },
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
    <Link to="/locations/$locationId" params={{ locationId: location.id }} />
  )

  return (
    <Panel
      title={t('edit.title', { name: location.name })}
      back={backToDetail}
      backLabel={t('detail.backToLocation')}
    >
      <LocationForm
        formId="edit-location-form"
        defaultValues={locationToValues(location)}
        excludeSubtreeOf={location.id}
        submit={t('common:actions.saveChanges')}
        submitting={t('common:actions.saving')}
        cancel={backToDetail}
        onSubmit={handleSubmit}
      />
    </Panel>
  )
}
