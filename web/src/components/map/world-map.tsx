import { useListBuildings } from '#/api/buildings/buildings'
import { useListLocations } from '#/api/locations/locations'
import { multiPolygonBounds, useWorldMap } from '#/lib/map'
import type { Bounds } from '#/lib/map'
import Map, {
  Marker,
  NavigationControl,
  ScaleControl,
} from 'react-map-gl/maplibre'
import type { MapLayerMouseEvent } from 'react-map-gl/maplibre'
import { BuildingsSource } from './buildings'
import { LocationsSource } from './locations'
import { MapSearch } from './map-search'
import { useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { MapPin } from 'lucide-react'
import type { TerraDraw } from 'terra-draw'
import { createDraw } from '#/lib/terra-draw'
import type { Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import '#/lib/maplibre-worker'
import { useResolvedTheme } from '#/lib/theme'

export const MAP_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
}

/**
 * Where the map was left. Coming back from a floor or a page in the nav pane
 * opens it there again; a reload forgets it, and the map frames every
 * building instead.
 */
let lastView: { longitude: number; latitude: number; zoom: number } | undefined

function unionBounds(all: (Bounds | undefined)[]): Bounds | undefined {
  const known = all.filter((bounds) => bounds !== undefined)
  if (known.length === 0) return undefined

  return [
    Math.min(...known.map((bounds) => bounds[0])),
    Math.min(...known.map((bounds) => bounds[1])),
    Math.max(...known.map((bounds) => bounds[2])),
    Math.max(...known.map((bounds) => bounds[3])),
  ]
}

export function WorldMap() {
  const {
    mapRef,
    registerDraw,
    setMapReady,
    isDrawing,
    isPicking,
    placePoint,
    point,
    frameIfIdle,
  } = useWorldMap()
  const navigate = useNavigate()
  const drawRef = useRef<TerraDraw | null>(null)

  // A freshly opened map starts on every building, or every location area
  // when there are no buildings yet. A page that frames its own record wins.
  const resumed = useRef(lastView !== undefined)
  const { data: buildingsData } = useListBuildings()
  const { data: locationsData } = useListLocations()

  useEffect(() => {
    if (resumed.current || buildingsData?.status !== 200) return

    if (buildingsData.data.length > 0) {
      frameIfIdle(
        unionBounds(
          buildingsData.data.map((building) =>
            multiPolygonBounds(building.footprint),
          ),
        ),
      )
      return
    }

    if (locationsData?.status !== 200) return
    frameIfIdle(
      unionBounds(
        locationsData.data.map((location) =>
          location.area ? multiPolygonBounds(location.area) : undefined,
        ),
      ),
    )
  }, [buildingsData, locationsData, frameIfIdle])

  const theme = useResolvedTheme()

  const setupDraw = useCallback(
    (map: MapLibreMap) => {
      if (drawRef.current) return

      const draw = createDraw(map)
      drawRef.current = draw
      registerDraw(draw)
    },
    [registerDraw],
  )

  useEffect(() => {
    return () => {
      drawRef.current?.stop()
      drawRef.current = null
      registerDraw(null)
      setMapReady(false)
    }
  }, [registerDraw, setMapReady])

  const [hoveredBuilding, setHoveredBuilding] = useState<{
    name: string
    longitude: number
    latitude: number
  } | null>(null)

  function handleClick(event: MapLayerMouseEvent) {
    if (isPicking) {
      placePoint(event.lngLat.lng, event.lngLat.lat)
      return
    }

    if (isDrawing) return

    const feature = event.features?.[0]

    if (!feature) return

    const id = feature.properties.id
    if (!id) return

    navigate({
      to: '/buildings/$buildingId',
      params: {
        buildingId: id,
      },
    })
  }

  function handleMouseMove(event: MapLayerMouseEvent) {
    if (isDrawing || isPicking) return

    const feature = event.features?.[0]

    if (!feature) {
      setHoveredBuilding(null)
      return
    }

    setHoveredBuilding({
      name: feature.properties.name,
      longitude: event.lngLat.lng,
      latitude: event.lngLat.lat,
    })
  }

  function onMapReady(event: { target: MapLibreMap }) {
    event.target.resize()
    setupDraw(event.target)
    setMapReady(true)
  }

  return (
    <Map
      ref={mapRef}
      initialViewState={
        lastView ?? { longitude: 14.42085, latitude: 50.0872, zoom: 8 }
      }
      onMoveEnd={(event) => {
        const center = event.target.getCenter()
        lastView = {
          longitude: center.lng,
          latitude: center.lat,
          zoom: event.target.getZoom(),
        }
      }}
      mapStyle={MAP_STYLES[theme]}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
      }}
      maxZoom={23}
      interactiveLayerIds={['buildings']}
      onClick={handleClick}
      onMouseMove={handleMouseMove}
      cursor={
        isDrawing || isPicking
          ? 'crosshair'
          : hoveredBuilding
            ? 'pointer'
            : 'grab'
      }
      onLoad={onMapReady}
    >
      <LocationsSource />
      <BuildingsSource />
      <MapSearch />

      {point && (
        <Marker
          longitude={point.coordinates[0]}
          latitude={point.coordinates[1]}
          anchor="bottom"
        >
          <MapPin className="size-7 fill-teal-600 stroke-background drop-shadow-md" />
        </Marker>
      )}

      <NavigationControl position="top-right" />
      <ScaleControl position="bottom-left" />
    </Map>
  )
}
