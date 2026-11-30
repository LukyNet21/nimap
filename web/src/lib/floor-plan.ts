import { getGetAssetContentUrl } from '#/api/assets/assets'
import type { FloorPlanVersionResponse, MultiPolygon } from '#/api/model'

/**
 * Where a plan lies on the map: its centre, its rotation in degrees clockwise
 * from north, and the real metres one of its pixels covers. The server keeps
 * the same three numbers and draws the same corners from them.
 */
export type Placement = {
  lon: number
  lat: number
  rotation: number
  pixelSize: number
}

/** A raster pixel, `x` to the right and `y` down from the top left corner. */
export type Pixel = [number, number]

/** `[longitude, latitude]`, as MapLibre takes it. */
export type LngLat = [number, number]

export type PlanSize = { width: number; height: number }

const EARTH_RADIUS = 6378137
const DEG = Math.PI / 180

function toMercator([lon, lat]: LngLat): [number, number] {
  return [
    EARTH_RADIUS * lon * DEG,
    EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + (lat * DEG) / 2)),
  ]
}

function fromMercator([x, y]: [number, number]): LngLat {
  return [
    x / EARTH_RADIUS / DEG,
    (2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) / DEG,
  ]
}

/** Web Mercator metres per pixel, which grow away from the equator. */
function mercatorPixel(placement: Placement) {
  return placement.pixelSize / Math.cos(placement.lat * DEG)
}

export function normalizeRotation(degrees: number) {
  return ((degrees % 360) + 360) % 360
}

export function placementOf(version: FloorPlanVersionResponse): Placement {
  const { anchor, rotation, pixelSize } = version.georeference
  return { lon: anchor.lon, lat: anchor.lat, rotation, pixelSize }
}

export function project(
  placement: Placement,
  size: PlanSize,
  [px, py]: Pixel,
): LngLat {
  const k = mercatorPixel(placement)
  const [ax, ay] = toMercator([placement.lon, placement.lat])
  const dx = k * (px - size.width / 2)
  const dy = -k * (py - size.height / 2)
  const sin = Math.sin(placement.rotation * DEG)
  const cos = Math.cos(placement.rotation * DEG)

  return fromMercator([ax + dx * cos + dy * sin, ay - dx * sin + dy * cos])
}

export function unproject(
  placement: Placement,
  size: PlanSize,
  point: LngLat,
): Pixel {
  const k = mercatorPixel(placement)
  const [ax, ay] = toMercator([placement.lon, placement.lat])
  const [x, y] = toMercator(point)
  const sin = Math.sin(placement.rotation * DEG)
  const cos = Math.cos(placement.rotation * DEG)
  const rx = x - ax
  const ry = y - ay
  const dx = rx * cos - ry * sin
  const dy = rx * sin + ry * cos

  return [dx / k + size.width / 2, -dy / k + size.height / 2]
}

/** Top left, top right, bottom right, bottom left: MapLibre's image order. */
export function corners(
  placement: Placement,
  size: PlanSize,
): [LngLat, LngLat, LngLat, LngLat] {
  return [
    project(placement, size, [0, 0]),
    project(placement, size, [size.width, 0]),
    project(placement, size, [size.width, size.height]),
    project(placement, size, [0, size.height]),
  ]
}

/**
 * The placement that puts the pixel `from` exactly on the map point `to`,
 * keeping rotation and scale.
 */
export function moveTo(
  placement: Placement,
  size: PlanSize,
  from: Pixel,
  to: LngLat,
): Placement {
  const [fx, fy] = toMercator(project(placement, size, from))
  const [tx, ty] = toMercator(to)
  const [ax, ay] = toMercator([placement.lon, placement.lat])
  const [lon, lat] = fromMercator([ax + tx - fx, ay + ty - fy])

  return { ...placement, lon, lat }
}

/**
 * Turn and scale the plan about its centre so the pixel `handle` lands on the
 * map point `to`.
 */
export function rotateScaleTo(
  placement: Placement,
  size: PlanSize,
  handle: Pixel,
  to: LngLat,
): Placement {
  const [ax, ay] = toMercator([placement.lon, placement.lat])
  const [tx, ty] = toMercator(to)
  const vx = handle[0] - size.width / 2
  const vy = -(handle[1] - size.height / 2)
  const mx = tx - ax
  const my = ty - ay

  const pixels = Math.hypot(vx, vy)
  const metres = Math.hypot(mx, my)
  if (pixels === 0 || metres === 0) return placement

  return {
    ...placement,
    rotation: normalizeRotation(
      (Math.atan2(vy, vx) - Math.atan2(my, mx)) / DEG,
    ),
    pixelSize: (metres / pixels) * Math.cos(placement.lat * DEG),
  }
}

/**
 * The shift, rotation and scale that put two plan pixels on two map points.
 */
export function fromTwoPairs(
  size: PlanSize,
  [pa, pb]: [Pixel, Pixel],
  [ma, mb]: [LngLat, LngLat],
): Placement | undefined {
  const [ax, ay] = toMercator(ma)
  const [bx, by] = toMercator(mb)
  const vx = pb[0] - pa[0]
  const vy = -(pb[1] - pa[1])
  const mx = bx - ax
  const my = by - ay

  const pixels = Math.hypot(vx, vy)
  const metres = Math.hypot(mx, my)
  if (pixels === 0 || metres === 0) return undefined

  const k = metres / pixels
  const rotation = normalizeRotation(
    (Math.atan2(vy, vx) - Math.atan2(my, mx)) / DEG,
  )
  const sin = Math.sin(rotation * DEG)
  const cos = Math.cos(rotation * DEG)
  const dx = k * (size.width / 2 - pa[0])
  const dy = -k * (size.height / 2 - pa[1])
  const [lon, lat] = fromMercator([
    ax + dx * cos + dy * sin,
    ay - dx * sin + dy * cos,
  ])

  return { lon, lat, rotation, pixelSize: k * Math.cos(lat * DEG) }
}

/** Real metres between two map points, near enough for a building. */
export function distance(a: LngLat, b: LngLat) {
  const [ax, ay] = toMercator(a)
  const [bx, by] = toMercator(b)
  const lat = ((a[1] + b[1]) / 2) * DEG

  return Math.hypot(bx - ax, by - ay) * Math.cos(lat)
}

export function pixelDistance(a: Pixel, b: Pixel) {
  return Math.hypot(b[0] - a[0], b[1] - a[1])
}

let maxTextureSize: number | undefined

/**
 * The full raster is up to 8192 pixels on a side, which not every GPU can hold
 * as one texture; those get the 4096 variant. So does a plan being placed:
 * moving it should be quick, and two full textures at once cost half a
 * gigabyte of video memory.
 */
export function planImageUrl(rasterAssetId: string, small = false) {
  if (maxTextureSize === undefined) {
    const gl =
      document.createElement('canvas').getContext('webgl2') ??
      document.createElement('canvas').getContext('webgl')
    maxTextureSize = gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? 0
  }

  return getGetAssetContentUrl(rasterAssetId, {
    variant:
      !small && (maxTextureSize ?? 0) >= 8192 ? 'original' : 'plan-small',
  })
}

/**
 * The bearing that puts the longest edge of a building's outline across the
 * screen, kept between -90 and 90 degrees so the building is never upside down.
 */
export function outlineBearing(outline: MultiPolygon) {
  let longest = 0
  let bearing = 0

  for (const [ring] of outline.coordinates) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [ax, ay] = toMercator(ring[i] as LngLat)
      const [bx, by] = toMercator(ring[i + 1] as LngLat)
      const length = Math.hypot(bx - ax, by - ay)
      if (length <= longest) continue

      longest = length
      bearing = Math.atan2(bx - ax, by - ay) / DEG - 90
    }
  }

  bearing = ((((bearing + 90) % 180) + 180) % 180) - 90
  return bearing === -90 ? 90 : bearing
}

/**
 * The centre and zoom that fit points into a viewport turned to `bearing`,
 * fitting the turned box tightly rather than the north-up box MapLibre fits.
 */
export function frameRotated(
  points: LngLat[],
  bearing: number,
  viewport: { width: number; height: number },
  padding = 48,
): { center: LngLat; zoom: number } | undefined {
  if (points.length === 0) return undefined

  const sin = Math.sin(bearing * DEG)
  const cos = Math.cos(bearing * DEG)
  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity

  for (const point of points) {
    const [x, y] = toMercator(point)
    const u = x * cos - y * sin
    const v = x * sin + y * cos
    minU = Math.min(minU, u)
    maxU = Math.max(maxU, u)
    minV = Math.min(minV, v)
    maxV = Math.max(maxV, v)
  }

  const cu = (minU + maxU) / 2
  const cv = (minV + maxV) / 2
  const center = fromMercator([cu * cos + cv * sin, -cu * sin + cv * cos])

  const metresPerTile = (2 * Math.PI * EARTH_RADIUS) / 512
  const width = Math.max(viewport.width - 2 * padding, 1)
  const height = Math.max(viewport.height - 2 * padding, 1)
  const zoom = Math.log2(
    Math.min(
      (width * metresPerTile) / Math.max(maxU - minU, 0.01),
      (height * metresPerTile) / Math.max(maxV - minV, 0.01),
    ),
  )

  return { center, zoom: Math.min(zoom, 22) }
}

function ringContains(ring: number[][], [x, y]: LngLat) {
  let inside = false

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }

  return inside
}

function ringArea(ring: number[][]) {
  let area = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1])
  }

  return Math.abs(area / 2)
}

/**
 * The room whose outline holds the point, the smallest one where outlines
 * overlap, as the server picks it for `autoRoom`.
 */
export function roomAt<T extends { outline?: MultiPolygon }>(
  rooms: T[],
  point: LngLat,
): T | undefined {
  let found: T | undefined
  let foundArea = Infinity

  for (const room of rooms) {
    for (const [outer, ...holes] of room.outline?.coordinates ?? []) {
      if (!ringContains(outer, point)) continue
      if (holes.some((hole) => ringContains(hole, point))) continue

      const area = ringArea(outer)
      if (area < foundArea) {
        found = room
        foundArea = area
      }
    }
  }

  return found
}
