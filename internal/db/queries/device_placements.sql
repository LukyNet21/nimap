-- name: LockCurrentDevicePlacement :one
SELECT id, floor_id, room_id
FROM device_placements
WHERE device_id = sqlc.arg(device_id)
  AND removed_at IS NULL
FOR UPDATE;

-- name: CreateDevicePlacement :one
INSERT INTO device_placements (
  device_id,
  floor_id,
  room_id,
  position
)
VALUES (
  sqlc.arg(device_id),
  sqlc.arg(floor_id),
  sqlc.narg(room_id),
  ST_GeomFromGeoJSON(sqlc.narg(position)::text)
)
RETURNING id;

-- name: UpdateDevicePlacementPosition :one
UPDATE device_placements
SET position = ST_GeomFromGeoJSON(sqlc.narg(position)::text)
WHERE id = sqlc.arg(id)
RETURNING id;

-- name: EndDevicePlacement :execrows
UPDATE device_placements
SET removed_at = now()
WHERE device_id = sqlc.arg(device_id)
  AND removed_at IS NULL;

-- name: FindRoomAtPoint :one
SELECT id
FROM rooms
WHERE floor_id = sqlc.arg(floor_id)
  AND status = 'active'
  AND outline IS NOT NULL
  AND ST_Covers(outline, ST_GeomFromGeoJSON(sqlc.arg(position)::text))
ORDER BY ST_Area(outline)
LIMIT 1;

-- name: CountCurrentPlacementsOnFloor :one
SELECT count(*)
FROM device_placements
WHERE floor_id = sqlc.arg(floor_id)
  AND removed_at IS NULL;

-- name: CountCurrentPlacementsInRoom :one
SELECT count(*)
FROM device_placements
WHERE room_id = sqlc.arg(room_id)
  AND removed_at IS NULL;

-- name: MoveDevicesOnFloor :execrows
UPDATE device_placements
SET
  position = ST_Transform(
    ST_Affine(
      ST_Transform(position, 3857),
      sqlc.arg(a)::float8, sqlc.arg(b)::float8,
      sqlc.arg(d)::float8, sqlc.arg(e)::float8,
      sqlc.arg(x_offset)::float8, sqlc.arg(y_offset)::float8
    ),
    4326
  )
WHERE floor_id = sqlc.arg(floor_id)
  AND position IS NOT NULL;

-- name: ListDevicePlacements :many
SELECT
  p.id,
  p.floor_id,
  f.name AS floor_name,
  f.number AS floor_number,
  f.building_id,
  b.name AS building_name,
  p.room_id,
  r.name AS room_name,
  r.number AS room_number,
  COALESCE(ST_AsGeoJSON(p.position)::text, '')::text AS position,
  p.placed_at,
  p.removed_at
FROM device_placements p
JOIN floors f ON f.id = p.floor_id
JOIN buildings b ON b.id = f.building_id
LEFT JOIN rooms r ON r.id = p.room_id
WHERE p.device_id = sqlc.arg(device_id)
ORDER BY p.placed_at DESC;
