import { TerraDraw, TerraDrawPolygonMode } from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * The polygon drawing both maps hand to `MapProvider`, started in the static
 * mode so the map behaves normally until a form asks to draw.
 */
export function createDraw(map: MapLibreMap) {
  const draw = new TerraDraw({
    adapter: new TerraDrawMapLibreGLAdapter<MapLibreMap>({ map }),
    modes: [
      new TerraDrawPolygonMode({
        editable: true,
        showCoordinatePoints: true,
        cursors: {
          dragStart: 'grabbing',
          dragEnd: 'grab',
        },
        styles: {
          fillColor: '#7c3aed',
          fillOpacity: 0.3,
          outlineColor: '#7c3aed',
          outlineWidth: 2,
          // The draggable vertices.
          coordinatePointWidth: 5,
          coordinatePointColor: '#ffffff',
          coordinatePointOutlineWidth: 2,
          coordinatePointOutlineColor: '#7c3aed',
          // The vertex currently under the cursor or being dragged.
          editedPointWidth: 7,
          editedPointColor: '#7c3aed',
          editedPointOutlineWidth: 2,
          editedPointOutlineColor: '#ffffff',
          // The point that closes the ring while drawing.
          closingPointWidth: 6,
          closingPointColor: '#ffffff',
          closingPointOutlineWidth: 2,
          closingPointOutlineColor: '#7c3aed',
        },
      }),
    ],
  })

  draw.start()
  draw.setMode('static')

  return draw
}
