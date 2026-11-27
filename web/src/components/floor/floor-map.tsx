import { useListFloorPlanVersions } from '#/api/floor-plans/floor-plans'
import { MAP_STYLES } from '#/components/map/world-map'
import { Button } from '#/components/ui/button'
import {
  corners,
  frameRotated,
  outlineBearing,
  placementOf,
} from '#/lib/floor-plan'
import type { LngLat, Placement, PlanSize } from '#/lib/floor-plan'
import { useWorldMap } from '#/lib/map'
import { usePlanEditor } from '#/lib/plan-editor'
import { createDraw } from '#/lib/terra-draw'
import { useResolvedTheme } from '#/lib/theme'
import { cn } from '#/lib/utils'
import { useNavigate } from '@tanstack/react-router'
import { Map as MapIcon } from 'lucide-react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Map, { NavigationControl, ScaleControl } from 'react-map-gl/maplibre'
import type { MapLayerMouseEvent } from 'react-map-gl/maplibre'
import type { TerraDraw } from 'terra-draw'
import 'maplibre-gl/dist/maplibre-gl.css'
import '#/lib/maplibre-worker'
import { FloorPlanSource, PlanEditorHandles } from './floor-plan'
import {
  BuildingFill,
  FloorBackground,
  FloorSource,
  FloorSwitcher,
  useViewedFloor,
  useViewedFootprint,
} from './floor-source'
import { useFloorView } from './floor-view'

/** Layers the floor adds itself; everything else belongs to the street map. */
function isOwnLayer(id: string) {
  return id.startsWith('floor-') || id.startsWith('td-')
}

/**
 * A floor on its own: the plan upright in the middle and the street map
 * hidden underneath unless asked for. It is a map of its own rather than the
 * world map, so nothing of the world map is redrawn while a plan is moved.
 */
export function FloorMap() {
  const { t } = useTranslation('floors')
  const {
    mapRef,
    registerDraw,
    setMapReady,
    isDrawing,
    isPicking,
    placePoint,
  } = useWorldMap()
  const editor = usePlanEditor()
  const { basemap, setBasemap, frameKey } = useFloorView()
  const theme = useResolvedTheme()
  const navigate = useNavigate()
  const drawRef = useRef<TerraDraw | null>(null)
  const [hovering, setHovering] = useState(false)

  const { floorId, buildingId } = useViewedFloor()
  const footprint = useViewedFootprint(buildingId)
  const { data: versionsData } = useListFloorPlanVersions(floorId ?? '', {
    query: { enabled: floorId !== undefined },
  })
  const active =
    floorId && versionsData?.status === 200
      ? versionsData.data.find((version) => version.status === 'active')
      : undefined

  // The street map's own visibility for each layer, so showing it again
  // brings back only what the style showed.
  const styleVisibility = useRef(
    new globalThis.Map<string, 'visible' | 'none'>(),
  )

  const applyBasemap = useCallback((map: MapLibreMap, shown: boolean) => {
    // Until the style itself has arrived there is nothing to hide.
    let layers
    try {
      layers = map.getStyle().layers
    } catch {
      return
    }

    for (const layer of layers) {
      if (isOwnLayer(layer.id)) continue

      if (!styleVisibility.current.has(layer.id)) {
        styleVisibility.current.set(
          layer.id,
          map.getLayoutProperty(layer.id, 'visibility') === 'none'
            ? 'none'
            : 'visible',
        )
      }

      const wanted = shown ? styleVisibility.current.get(layer.id) : 'none'
      if (map.getLayoutProperty(layer.id, 'visibility') !== wanted) {
        map.setLayoutProperty(layer.id, 'visibility', wanted)
      }
    }
  }, [])

  const basemapRef = useRef(basemap)
  basemapRef.current = basemap

  useEffect(() => {
    const map = mapRef.current?.getMap()
    if (map) applyBasemap(map, basemap)
  }, [basemap, applyBasemap, mapRef])

  // Frame the floor when it opens, when its plan changes, when a plan starts
  // being placed, and when a page asks to. The camera turns so the plan is
  // upright; without a plan, so the building's longest side runs across.
  const editorRef = useRef(editor)
  editorRef.current = editor
  const framedRef = useRef(false)
  const frameTarget = editor?.versionId ?? active?.id
  const activeStamp = active?.updatedAt

  useEffect(() => {
    const map = mapRef.current?.getMap()
    if (!map) return

    const placing = editorRef.current
    let target: { placement: Placement; size: PlanSize } | undefined
    if (placing) {
      target = { placement: placing.placement, size: placing.size }
    } else if (active) {
      target = { placement: placementOf(active), size: active.raster }
    }

    let points: LngLat[] = []
    let bearing = 0
    if (target) {
      points = corners(target.placement, target.size)
      bearing = target.placement.rotation
    } else if (footprint) {
      points = footprint.coordinates.flatMap(([ring]) => ring as LngLat[])
      bearing = outlineBearing(footprint)
    }

    const apply = () => {
      const container = map.getContainer()

      // The page lays out after the map loads; framing a map with no size
      // yet would zoom far out, so it waits for the first real size.
      if (container.clientWidth < 100 || container.clientHeight < 100) {
        map.once('resize', apply)
        return
      }

      const camera = frameRotated(points, bearing, {
        width: container.clientWidth,
        height: container.clientHeight,
      })
      if (!camera) return

      const move = { center: camera.center, zoom: camera.zoom, bearing }
      if (framedRef.current) {
        map.easeTo({ ...move, duration: 600 })
      } else {
        map.jumpTo(move)
        framedRef.current = true
      }
    }

    apply()
    return () => {
      map.off('resize', apply)
    }
    // The placement is read when the frame is asked for, not on every drag.
  }, [floorId, frameTarget, activeStamp, footprint, frameKey, mapRef])

  useEffect(() => {
    return () => {
      drawRef.current?.stop()
      drawRef.current = null
      registerDraw(null)
      setMapReady(false)
    }
  }, [registerDraw, setMapReady])

  function onLoad(event: { target: MapLibreMap }) {
    const map = event.target
    map.resize()

    if (!drawRef.current) {
      drawRef.current = createDraw(map)
      registerDraw(drawRef.current)
    }

    setMapReady(true)
  }

  const picking = isPicking || !!editor?.onMapClick

  function handleClick(event: MapLayerMouseEvent) {
    if (editor?.onMapClick) {
      editor.onMapClick([event.lngLat.lng, event.lngLat.lat])
      return
    }

    if (isPicking) {
      placePoint(event.lngLat.lng, event.lngLat.lat)
      return
    }

    if (isDrawing) return

    const id = event.features?.[0]?.properties.id
    if (id) navigate({ to: '/rooms/$roomId', params: { roomId: id } })
  }

  return (
    <Map
      ref={mapRef}
      initialViewState={{ longitude: 14.42085, latitude: 50.0872, zoom: 8 }}
      mapStyle={MAP_STYLES[theme]}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      maxZoom={23}
      dragRotate={false}
      touchPitch={false}
      pitchWithRotate={false}
      interactiveLayerIds={['floor-rooms']}
      onClick={handleClick}
      onMouseMove={(event) =>
        setHovering(!isDrawing && !picking && !!event.features?.length)
      }
      cursor={
        isDrawing || picking ? 'crosshair' : hovering ? 'pointer' : 'grab'
      }
      onLoad={onLoad}
      onStyleData={(event) => applyBasemap(event.target, basemapRef.current)}
    >
      <FloorBackground />
      <BuildingFill />
      <FloorSource />
      <FloorPlanSource />

      <PlanEditorHandles />
      <FloorSwitcher />

      <Button
        variant={basemap ? 'default' : 'outline'}
        size="sm"
        aria-pressed={basemap}
        onClick={() => setBasemap(!basemap)}
        className={cn(
          'absolute top-2.5 left-2.5 z-10 shadow-sm',
          !basemap && 'bg-background',
        )}
      >
        <MapIcon />
        {t('map.background')}
      </Button>

      <NavigationControl position="top-right" showCompass={false} />
      <ScaleControl position="bottom-left" />
    </Map>
  )
}
