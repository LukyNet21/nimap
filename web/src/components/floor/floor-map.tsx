import { useListDevices } from '#/api/devices/devices'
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
import { Map as MapIcon, Plus } from 'lucide-react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Map, { NavigationControl, ScaleControl } from 'react-map-gl/maplibre'
import type { MapLayerMouseEvent } from 'react-map-gl/maplibre'
import type { TerraDraw } from 'terra-draw'
import 'maplibre-gl/dist/maplibre-gl.css'
import '#/lib/maplibre-worker'
import { useCan } from '#/lib/auth'
import { useDevicePlacement } from './device-placement'
import { FloorDevices, usePlacementClick } from './floor-devices'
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
  const { t } = useTranslation(['floors', 'devices'])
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
  const canWrite = useCan('records:write')
  const { mode: placement, setMode: setPlacement } = useDevicePlacement()
  const placementClick = usePlacementClick()
  const canPlace = canWrite && !editor && !isDrawing && !isPicking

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

  // A device asked for from elsewhere takes the frame instead, near enough to
  // see the room around it, and keeps it while the rest of the floor loads.
  // It lets go when the user picks something else, which frames nothing, or
  // when the floor changes or a page asks for the whole floor again.
  const { data: placedData } = useListDevices(
    { floorId: floorId ?? '', placement: 'placed' },
    { query: { enabled: floorId !== undefined } },
  )
  const focusDevice =
    placement.kind === 'idle' && placement.focus && placedData?.status === 200
      ? placedData.data.find((device) => device.id === placement.selectedId)
      : undefined
  const focusKey = focusDevice?.id
  const focusPoint = focusDevice?.placement?.position?.coordinates
  const focusRef = useRef(focusPoint)
  focusRef.current = focusPoint
  const focusedRef = useRef<string | undefined>(undefined)
  const askedRef = useRef({ floorId, frameKey })
  const frameTarget = editor?.versionId ?? active?.id
  const activeStamp = active?.updatedAt

  useEffect(() => {
    const map = mapRef.current?.getMap()
    if (!map) return

    const asked =
      askedRef.current.floorId !== floorId ||
      askedRef.current.frameKey !== frameKey
    askedRef.current = { floorId, frameKey }

    const wasFocused = focusedRef.current
    focusedRef.current = asked || !focusRef.current ? undefined : focusKey
    if (!focusKey && wasFocused && !asked) return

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

      const point = focusedRef.current ? focusRef.current : undefined
      const move = point
        ? {
            center: [point[0], point[1]] as LngLat,
            zoom: Math.max(camera.zoom, 20),
            bearing,
          }
        : { center: camera.center, zoom: camera.zoom, bearing }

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
  }, [floorId, frameTarget, activeStamp, footprint, frameKey, focusKey, mapRef])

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

  // Placing belongs to one floor; stepping to another, or starting to place
  // a plan, ends it.
  // A floor id that only now arrives is the same floor, not another one.
  const placedOn = useRef(floorId)
  useEffect(() => {
    const previous = placedOn.current
    if (floorId) placedOn.current = floorId
    if (editor || (previous && floorId && previous !== floorId)) {
      setPlacement({ kind: 'idle' })
    }
  }, [floorId, editor, setPlacement])

  // `D` starts placing a device, as long as nothing else has the keyboard.
  useEffect(() => {
    if (!canPlace) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'd' && event.key !== 'D') return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      if (document.querySelector('[role="dialog"]')) return

      event.preventDefault()
      setPlacement({ kind: 'picking' })
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [canPlace, setPlacement])

  const picking =
    isPicking || !!editor?.onMapClick || placement.kind === 'picking'

  function handleClick(event: MapLayerMouseEvent) {
    if (!editor && placementClick([event.lngLat.lng, event.lngLat.lat])) {
      return
    }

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
      <FloorDevices />

      <PlanEditorHandles />
      <FloorSwitcher />

      <div className="absolute top-2.5 left-2.5 z-10 flex gap-1.5">
        <Button
          variant={basemap ? 'default' : 'outline'}
          size="sm"
          aria-pressed={basemap}
          onClick={() => setBasemap(!basemap)}
          className={cn(
            'shadow-sm',
            !basemap && 'bg-background dark:bg-background',
          )}
        >
          <MapIcon />
          {t('map.background')}
        </Button>

        {canPlace && (
          <Button
            variant={placement.kind === 'idle' ? 'outline' : 'default'}
            size="sm"
            aria-pressed={placement.kind !== 'idle'}
            title={t('devices:placement.addHint')}
            onClick={() =>
              setPlacement(
                placement.kind === 'idle'
                  ? { kind: 'picking' }
                  : { kind: 'idle' },
              )
            }
            className={cn(
              'shadow-sm',
              placement.kind === 'idle' && 'bg-background dark:bg-background',
            )}
          >
            <Plus />
            {t('devices:placement.add')}
          </Button>
        )}
      </div>

      {placement.kind === 'picking' && (
        <p className="pointer-events-none absolute top-12 left-1/2 z-10 -translate-x-1/2 rounded-md bg-foreground/85 px-2.5 py-1 text-xs whitespace-nowrap text-background shadow">
          {placement.device
            ? t('devices:placement.placeHint', { code: placement.device.code })
            : t('devices:placement.pickHint')}
        </p>
      )}

      <NavigationControl position="top-right" showCompass={false} />
      <ScaleControl position="bottom-left" />
    </Map>
  )
}
