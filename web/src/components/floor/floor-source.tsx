import { useGetBuilding } from '#/api/buildings/buildings'
import { useGetFloor, useListFloors } from '#/api/floors/floors'
import { useGetRoom, useListRooms } from '#/api/rooms/rooms'
import { useMapColors } from '#/components/map/colors'
import { cn } from '#/lib/utils'
import { Link, useMatchRoute } from '@tanstack/react-router'
import type { ExpressionSpecification } from 'maplibre-gl'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Layer, Source } from 'react-map-gl/maplibre'
import { useFloorView } from './floor-view'

const SELECTED: ExpressionSpecification = ['==', ['get', 'selected'], true]

/** The first layer over the plans, which the plan layers slot in under. */
export const FLOOR_OVERLAY_LAYER = 'floor-building-outline'

/**
 * The floor the open page is about, and the building it is in. A floor page
 * names it in the address, a room page through the room. Every request here
 * is one the page itself makes, so this reads from the cache.
 */
export function useViewedFloor() {
  const matchRoute = useMatchRoute()

  const floorPage =
    matchRoute({ to: '/floors/$floorId' }) ||
    matchRoute({ to: '/floors/$floorId/edit' }) ||
    matchRoute({ to: '/floors/$floorId/rooms/new' }) ||
    matchRoute({ to: '/floors/$floorId/devices/new' }) ||
    matchRoute({ to: '/floors/$floorId/plans/new' }) ||
    matchRoute({ to: '/floors/$floorId/plans/$versionId' })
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

export function useViewedFootprint(buildingId: string | undefined) {
  const { data } = useGetBuilding(buildingId ?? '', {
    query: { enabled: buildingId !== undefined },
  })

  return buildingId && data?.status === 200 ? data.data.footprint : undefined
}

const EMPTY = { type: 'FeatureCollection' as const, features: [] }

/**
 * The plain backdrop that stands in for the street map while it is hidden. It
 * is the first of the floor's layers, so it covers the street map and nothing
 * of the floor.
 */
export function FloorBackground() {
  const colors = useMapColors()
  const { basemap } = useFloorView()

  return (
    <Layer
      id="floor-background"
      type="background"
      layout={{ visibility: basemap ? 'none' : 'visible' }}
      paint={{ 'background-color': colors.halo }}
    />
  )
}

/**
 * The building's footprint, shaded under the plan so a floor without one
 * still shows where rooms can go, and outlined over it.
 */
export function BuildingFill() {
  const colors = useMapColors()
  const { buildingId } = useViewedFloor()
  const footprint = useViewedFootprint(buildingId)

  const data = useMemo(
    () =>
      footprint
        ? {
            type: 'FeatureCollection' as const,
            features: [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: footprint,
              },
            ],
          }
        : EMPTY,
    [footprint],
  )

  return (
    <Source id="floor-building" type="geojson" data={data}>
      <Layer
        id="floor-building-fill"
        type="fill"
        paint={{ 'fill-color': colors.label, 'fill-opacity': 0.06 }}
      />
    </Source>
  )
}

/** The building outline and the floor's rooms, over the plan. */
export function FloorSource() {
  const colors = useMapColors()
  const { floorId, buildingId, selectedRoomId, editedRoomId } = useViewedFloor()
  const footprint = useViewedFootprint(buildingId)

  const { data: roomsData } = useListRooms(
    { floorId: floorId ?? '' },
    { query: { enabled: floorId !== undefined } },
  )
  const rooms =
    floorId && roomsData?.status === 200 ? roomsData.data : undefined

  const outline = useMemo(
    () =>
      footprint
        ? {
            type: 'FeatureCollection' as const,
            features: [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: footprint,
              },
            ],
          }
        : EMPTY,
    [footprint],
  )

  const roomFeatures = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: (rooms ?? []).flatMap((room) =>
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
      ),
    }),
    [rooms, editedRoomId, selectedRoomId],
  )

  return (
    <>
      <Source id="floor-building-overlay" type="geojson" data={outline}>
        <Layer
          id={FLOOR_OVERLAY_LAYER}
          type="line"
          paint={{ 'line-color': colors.label, 'line-width': 2.5 }}
        />
      </Source>
      <Source id="floor-rooms" type="geojson" data={roomFeatures}>
        <Layer
          id="floor-rooms"
          type="fill"
          paint={{
            'fill-color': colors.room,
            'fill-opacity': ['case', SELECTED, 0.45, 0.18],
          }}
        />
        <Layer
          id="floor-rooms-outline"
          type="line"
          paint={{
            'line-color': colors.room,
            'line-width': ['case', SELECTED, 2.5, 1.25],
          }}
        />
        <Layer
          id="floor-rooms-label"
          type="symbol"
          minzoom={17}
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
 * without going back through the panel.
 */
export function FloorSwitcher() {
  const { t } = useTranslation('floors')
  const { floorId, buildingId } = useViewedFloor()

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
