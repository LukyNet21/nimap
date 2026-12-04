import { useListLocations } from '#/api/locations/locations'
import type { listLocationsResponse } from '#/api/locations/locations'
import { useMatchRoute } from '@tanstack/react-router'
import type { ExpressionSpecification } from 'maplibre-gl'
import { useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
import { useMapColors } from './colors'

/** Spelled out rather than a bare `get`, which would also accept "false". */
const SELECTED: ExpressionSpecification = ['==', ['get', 'selected'], true]

type LocationFeature = {
  type: 'Feature'
  properties: { id: string; name: string }
  geometry: NonNullable<
    Extract<listLocationsResponse, { status: 200 }>['data'][number]['area']
  >
}

function toFeatures(
  data: listLocationsResponse,
): LocationFeature[] | undefined {
  if (data.status !== 200) return

  return data.data.flatMap((location) =>
    location.area
      ? [
          {
            type: 'Feature' as const,
            properties: { id: location.id, name: location.name },
            geometry: location.area,
          },
        ]
      : [],
  )
}

export function LocationsSource() {
  const matchRoute = useMatchRoute()
  const colors = useMapColors()
  const viewed = matchRoute({ to: '/locations/$locationId' })
  const edited = matchRoute({ to: '/locations/$locationId/edit' })

  const selectedId = viewed ? viewed.locationId : undefined

  // The one being edited is the exception to "draw them all": Terra Draw
  // already renders it as ediable shape
  const hiddenId = edited ? edited.locationId : undefined

  const { data: features } = useListLocations(undefined, {
    query: { select: toFeatures },
  })

  const data = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: (features ?? [])
        .filter((feature) => feature.properties.id !== hiddenId)
        .map((feature) => ({
          ...feature,
          properties: {
            ...feature.properties,
            selected: feature.properties.id === selectedId,
          },
        })),
    }),
    [features, hiddenId, selectedId],
  )

  return (
    <Source type="geojson" data={data}>
      <Layer
        id="locations-fill"
        type="fill"
        paint={{ 'fill-color': colors.location, 'fill-opacity': 0.05 }}
      />
      <Layer
        id="locations-outline"
        type="line"
        paint={{
          'line-color': colors.location,
          // Width is the only thing marking the location you opened.
          'line-width': ['case', SELECTED, 3, 1.5],
        }}
      />
      <Layer
        id="locations-label"
        type="symbol"
        layout={{
          'symbol-placement': 'line',
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-letter-spacing': 0.08,
          'text-offset': [0, -0.8],
          'symbol-spacing': 350,
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        }}
        paint={{
          'text-color': colors.location,
          'text-halo-color': colors.halo,
          'text-halo-width': 2,
        }}
      />
    </Source>
  )
}
