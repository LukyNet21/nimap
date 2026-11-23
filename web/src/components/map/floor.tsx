import { useGetBuilding } from '#/api/buildings/buildings'
import { useGetFloor, useListFloors } from '#/api/floors/floors'
import { useGetRoom, useListRooms } from '#/api/rooms/rooms'
import { cn } from '#/lib/utils'
import { Link, useMatchRoute } from '@tanstack/react-router'
import type { ExpressionSpecification } from 'maplibre-gl'
import { useTranslation } from 'react-i18next'
import { Layer, Source } from 'react-map-gl/maplibre'
import { useMapColors } from './colors'

const SELECTED: ExpressionSpecification = ['==', ['get', 'selected'], true]

export function useViewedFloor() {
  const matchRoute = useMatchRoute()

  const floorPage =
    matchRoute({ to: '/floors/$floorId' }) ||
    matchRoute({ to: '/floors/$floorId/edit' }) ||
    matchRoute({ to: '/floors/$floorId/rooms/new' })
  const roomPage = matchRoute({ to: '/rooms/$roomId' })
  const roomEdit = matchRoute({ to: '/rooms/$roomId/edit' })

  const roomId = roomPage
    ? roomPage.roomId
    : roomEdit
      ? roomEdit.roomId
      : undefined

  const { data: roomData } = useGetRoom(roomId ?? '', {
    query: { enabled: roomId !== undefined },
  })
  const room = roomId && roomData?.status === 200 ? roomData.data : undefined

  const floorId = floorPage ? floorPage.floorId : room?.floor.id

  const { data: floorData } = useGetFloor(floorId ?? '', {
    query: { enabled: floorId !== undefined && !room },
  })
  const buildingId =
    room?.building.id ??
    (floorId && floorData?.status === 200
      ? floorData.data.building.id
      : undefined)

  return {
    floorId,
    buildingId,
    selectedRoomId: roomPage ? roomPage.roomId : undefined,
    /** Terra Draw renders the room being edited, so the layer leaves it out. */
    editedRoomId: roomEdit ? roomEdit.roomId : undefined,
  }
}

const EMPTY = { type: 'FeatureCollection' as const, features: [] }

/**
 * The floor on the map: its building outlined and its rooms drawn on top. The
 * rooms source is always there, empty when no floor is open, so the map can
 * keep listing it as interactive.
 */
export function FloorSource() {
  const colors = useMapColors()
  const { floorId, buildingId, selectedRoomId, editedRoomId } = useViewedFloor()

  const { data: buildingData } = useGetBuilding(buildingId ?? '', {
    query: { enabled: buildingId !== undefined },
  })
  const footprint =
    buildingId && buildingData?.status === 200
      ? buildingData.data.footprint
      : undefined

  const { data: roomsData } = useListRooms(
    { floorId: floorId ?? '' },
    { query: { enabled: floorId !== undefined } },
  )
  const rooms = floorId && roomsData?.status === 200 ? roomsData.data : []

  const roomFeatures = rooms.flatMap((room) =>
    room.outline && room.id !== editedRoomId
      ? [
          {
            type: 'Feature' as const,
            properties: {
              id: room.id,
              name: room.number ? `${room.number} ${room.name}` : room.name,
              selected: room.id === selectedRoomId,
            },
            geometry: room.outline,
          },
        ]
      : [],
  )

  return (
    <>
      <Source
        type="geojson"
        data={
          footprint
            ? {
                type: 'FeatureCollection',
                features: [
                  { type: 'Feature', properties: {}, geometry: footprint },
                ],
              }
            : EMPTY
        }
      >
        <Layer
          id="floor-building-outline"
          type="line"
          paint={{ 'line-color': colors.label, 'line-width': 2.5 }}
        />
      </Source>
      <Source
        type="geojson"
        data={{ type: 'FeatureCollection', features: roomFeatures }}
      >
        <Layer
          id="rooms"
          type="fill"
          paint={{
            'fill-color': colors.room,
            'fill-opacity': ['case', SELECTED, 0.45, 0.18],
          }}
        />
        <Layer
          id="rooms-outline"
          type="line"
          paint={{
            'line-color': colors.room,
            'line-width': ['case', SELECTED, 2.5, 1.25],
          }}
        />
        <Layer
          id="rooms-label"
          type="symbol"
          minzoom={18}
          layout={{
            'text-field': ['get', 'name'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 11,
            'text-max-width': 8,
            'text-padding': 2,
          }}
          paint={{
            'text-color': colors.label,
            'text-halo-color': colors.halo,
            'text-halo-width': 1.5,
          }}
        />
      </Source>
    </>
  )
}

/**
 * The building's floors, top floor first as in a lift, to step between them
 * without going back through the panel. Shown on a building, floor or room
 * page.
 */
export function FloorSwitcher() {
  const { t } = useTranslation('floors')
  const matchRoute = useMatchRoute()
  const viewed = useViewedFloor()
  const buildingPage = matchRoute({ to: '/buildings/new' })
    ? false
    : matchRoute({ to: '/buildings/$buildingId' }) ||
      matchRoute({ to: '/buildings/$buildingId/floors/new' })
  const { floorId } = viewed
  const buildingId = buildingPage ? buildingPage.buildingId : viewed.buildingId

  const { data } = useListFloors(
    { buildingId: buildingId ?? '' },
    { query: { enabled: buildingId !== undefined } },
  )
  const floors = buildingId && data?.status === 200 ? data.data : []

  if (floors.length === 0) return null

  return (
    <nav
      aria-label={t('switcher.label')}
      className="absolute bottom-10 right-2.5 z-10 flex max-h-[50%] flex-col overflow-y-auto rounded-lg border bg-background/95 p-1 shadow-sm"
    >
      {floors.map((floor) => (
        <Link
          key={floor.id}
          to="/floors/$floorId"
          params={{ floorId: floor.id }}
          title={floor.name}
          aria-current={floor.id === floorId ? 'page' : undefined}
          className={cn(
            'min-w-9 rounded-md px-2 py-1 text-center text-sm tabular-nums hover:bg-accent hover:text-accent-foreground',
            floor.id === floorId &&
              'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
          )}
        >
          {floor.number}
        </Link>
      ))}
    </nav>
  )
}
