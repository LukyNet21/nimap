import { useListBuildings } from '#/api/buildings/buildings'
import type { listBuildingsResponse } from '#/api/buildings/buildings'
import { Layer, Source } from 'react-map-gl/maplibre'
import { useMapColors } from './colors'
import { useMatchRoute } from '@tanstack/react-router'
import { useViewedFloor } from './floor'

function toFeatures(data: listBuildingsResponse) {
  if (data.status !== 200) return

  return data.data.flatMap((building) => ({
    type: 'Feature' as const,
    properties: {
      name: building.name,
      id: building.id,
      status: building.status,
    },
    geometry: building.footprint,
  }))
}

export function BuildingsSource() {
  const colors = useMapColors()
  const matchRoute = useMatchRoute()
  const viewed = matchRoute({ to: '/buildings/$buildingId' })
  const edited = matchRoute({ to: '/buildings/$buildingId/edit' })
  const { buildingId: floorBuildingId } = useViewedFloor()
  const { data } = useListBuildings(undefined, {
    query: {
      select: toFeatures,
    },
  })

  const selectedId = viewed ? viewed.buildingId : undefined

  const hiddenId = edited ? edited.buildingId : floorBuildingId

  return (
    <Source
      type="geojson"
      data={{
        type: 'FeatureCollection',
        features: (data ?? [])
          .filter((feature) => feature.properties.id !== hiddenId)
          .map((feature) => ({
            ...feature,
            properties: {
              ...feature.properties,
              selected: feature.properties.id === selectedId,
            },
          })),
      }}
    >
      <Layer
        id="buildings"
        type="fill"
        paint={{
          'fill-color': [
            'match',
            ['get', 'status'],
            'planned',
            '#2563eb',
            'active',
            '#ff0000',
            // Decommissioned and archived are filtered out by the API, so grey
            // only shows if a caller ever asks for them by status.
            '#71717a',
          ],
          'fill-opacity': 0.4,
        }}
      />
      {/* Held back until the footprints are big enough to read a name off. */}
      <Layer
        id="buildings-label"
        type="symbol"
        minzoom={15}
        layout={{
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11,
          'text-max-width': 8,
          'text-padding': 4,
        }}
        paint={{
          'text-color': colors.label,
          'text-halo-color': colors.halo,
          'text-halo-width': 1.5,
        }}
      />
    </Source>
  )
}
