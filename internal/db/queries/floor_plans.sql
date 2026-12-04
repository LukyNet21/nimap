-- name: GetFloorPlanVersion :one
SELECT
  v.id,
  v.floor_id,
  v.source_asset_id,
  v.source_page,
  v.raster_asset_id,
  ST_X(v.anchor)::float8 AS anchor_lon,
  ST_Y(v.anchor)::float8 AS anchor_lat,
  v.rotation,
  v.pixel_size,
  v.description,
  v.status,
  v.created_at,
  v.updated_at,
  v.activated_at,
  s.original_filename AS source_filename,
  s.content_type AS source_content_type,
  r.width AS raster_width,
  r.height AS raster_height
FROM floor_plan_versions v
JOIN assets s ON s.id = v.source_asset_id
JOIN assets r ON r.id = v.raster_asset_id
WHERE v.id = sqlc.arg(id);

-- name: ListFloorPlanVersions :many
SELECT
  v.id,
  v.floor_id,
  v.source_asset_id,
  v.source_page,
  v.raster_asset_id,
  ST_X(v.anchor)::float8 AS anchor_lon,
  ST_Y(v.anchor)::float8 AS anchor_lat,
  v.rotation,
  v.pixel_size,
  v.description,
  v.status,
  v.created_at,
  v.updated_at,
  v.activated_at,
  s.original_filename AS source_filename,
  s.content_type AS source_content_type,
  r.width AS raster_width,
  r.height AS raster_height
FROM floor_plan_versions v
JOIN assets s ON s.id = v.source_asset_id
JOIN assets r ON r.id = v.raster_asset_id
WHERE v.floor_id = sqlc.arg(floor_id)
ORDER BY v.created_at DESC;

-- name: GetActiveFloorPlanVersion :one
SELECT
  v.id,
  v.floor_id,
  v.source_asset_id,
  v.source_page,
  v.raster_asset_id,
  ST_X(v.anchor)::float8 AS anchor_lon,
  ST_Y(v.anchor)::float8 AS anchor_lat,
  v.rotation,
  v.pixel_size,
  v.description,
  v.status,
  v.created_at,
  v.updated_at,
  v.activated_at,
  s.original_filename AS source_filename,
  s.content_type AS source_content_type,
  r.width AS raster_width,
  r.height AS raster_height
FROM floor_plan_versions v
JOIN assets s ON s.id = v.source_asset_id
JOIN assets r ON r.id = v.raster_asset_id
WHERE v.floor_id = sqlc.arg(floor_id)
  AND v.status = 'active';

-- name: CreateFloorPlanVersion :one
INSERT INTO floor_plan_versions (
  floor_id,
  source_asset_id,
  source_page,
  raster_asset_id,
  anchor,
  rotation,
  pixel_size,
  description
)
VALUES (
  sqlc.arg(floor_id),
  sqlc.arg(source_asset_id),
  sqlc.narg(source_page),
  sqlc.arg(raster_asset_id),
  ST_SetSRID(ST_MakePoint(sqlc.arg(anchor_lon)::float8, sqlc.arg(anchor_lat)::float8), 4326),
  sqlc.arg(rotation),
  sqlc.arg(pixel_size),
  sqlc.narg(description)
)
RETURNING id;

-- name: UpdateFloorPlanGeoreference :one
UPDATE floor_plan_versions
SET
  anchor = ST_SetSRID(ST_MakePoint(sqlc.arg(anchor_lon)::float8, sqlc.arg(anchor_lat)::float8), 4326),
  rotation = sqlc.arg(rotation),
  pixel_size = sqlc.arg(pixel_size),
  updated_at = now()
WHERE id = sqlc.arg(id)
  AND status <> 'archived'
RETURNING id;

-- name: ArchiveActiveFloorPlanVersion :execrows
UPDATE floor_plan_versions
SET
  status = 'archived',
  updated_at = now()
WHERE floor_id = sqlc.arg(floor_id)
  AND status = 'active';

-- name: ActivateFloorPlanVersion :one
UPDATE floor_plan_versions
SET
  status = 'active',
  activated_at = now(),
  updated_at = now()
WHERE id = sqlc.arg(id)
  AND status = 'draft'
RETURNING id;

-- name: DeleteDraftFloorPlanVersion :one
DELETE FROM floor_plan_versions
WHERE id = sqlc.arg(id)
  AND status = 'draft'
RETURNING source_asset_id, raster_asset_id;

-- name: CountFloorPlanVersionsOnFloor :one
SELECT count(*)
FROM floor_plan_versions
WHERE floor_id = sqlc.arg(floor_id);

-- name: MoveRoomsOnFloor :execrows
UPDATE rooms
SET
  outline = ST_Transform(
    ST_Affine(
      ST_Transform(outline, 3857),
      sqlc.arg(a)::float8, sqlc.arg(b)::float8,
      sqlc.arg(d)::float8, sqlc.arg(e)::float8,
      sqlc.arg(x_offset)::float8, sqlc.arg(y_offset)::float8
    ),
    4326
  ),
  updated_at = now()
WHERE floor_id = sqlc.arg(floor_id)
  AND outline IS NOT NULL;

-- name: GetFloorBuildingExtent :one
SELECT
  ST_X(ST_Transform(ST_Centroid(ST_Envelope(m.footprint)), 4326))::float8 AS center_lon,
  ST_Y(ST_Transform(ST_Centroid(ST_Envelope(m.footprint)), 4326))::float8 AS center_lat,
  (ST_XMax(m.footprint) - ST_XMin(m.footprint))::float8 AS width,
  (ST_YMax(m.footprint) - ST_YMin(m.footprint))::float8 AS height
FROM floors f
JOIN buildings b ON b.id = f.building_id
CROSS JOIN LATERAL (SELECT ST_Transform(b.footprint, 3857) AS footprint) m
WHERE f.id = sqlc.arg(floor_id);
