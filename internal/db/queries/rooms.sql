-- name: GetRoom :one
SELECT
  r.id,
  r.floor_id,
  r.room_type_id,
  r.name,
  r.number,
  r.description,
  r.department,
  r.notes,
  COALESCE(ST_AsGeoJSON(r.outline)::text, '')::text AS outline,
  r.status,
  r.created_at,
  r.updated_at,
  rt.code AS room_type_code,
  rt.name AS room_type_name,
  rt.icon AS room_type_icon,
  f.name AS floor_name,
  f.number AS floor_number,
  f.building_id,
  b.name AS building_name
FROM rooms r
JOIN floors f ON f.id = r.floor_id
JOIN buildings b ON b.id = f.building_id
LEFT JOIN room_types rt ON rt.id = r.room_type_id
WHERE r.id = sqlc.arg(id);

-- name: ListRooms :many
SELECT
  r.id,
  r.floor_id,
  r.room_type_id,
  r.name,
  r.number,
  r.description,
  r.department,
  r.notes,
  COALESCE(ST_AsGeoJSON(r.outline)::text, '')::text AS outline,
  r.status,
  r.created_at,
  r.updated_at,
  rt.code AS room_type_code,
  rt.name AS room_type_name,
  rt.icon AS room_type_icon,
  f.name AS floor_name,
  f.number AS floor_number,
  f.building_id,
  b.name AS building_name
FROM rooms r
JOIN floors f ON f.id = r.floor_id
JOIN buildings b ON b.id = f.building_id
LEFT JOIN room_types rt ON rt.id = r.room_type_id
WHERE r.status::text = ANY(sqlc.arg(statuses)::text[])
  AND (
    sqlc.narg(floor_id)::uuid IS NULL
    OR r.floor_id = sqlc.narg(floor_id)::uuid
  )
  AND (
    sqlc.narg(building_id)::uuid IS NULL
    OR f.building_id = sqlc.narg(building_id)::uuid
  )
  AND (
    sqlc.narg(room_type_id)::uuid IS NULL
    OR r.room_type_id = sqlc.narg(room_type_id)::uuid
  )
ORDER BY f.number, lower(coalesce(r.number, '')), lower(r.name);

-- name: CreateRoom :one
INSERT INTO rooms (
  floor_id,
  room_type_id,
  name,
  number,
  description,
  department,
  notes,
  outline,
  status
)
VALUES (
  sqlc.arg(floor_id),
  sqlc.narg(room_type_id),
  sqlc.arg(name),
  sqlc.narg(number),
  sqlc.narg(description),
  sqlc.narg(department),
  sqlc.narg(notes),
  ST_GeomFromGeoJSON(sqlc.narg(outline)::text),
  sqlc.arg(status)
)
RETURNING id;

-- name: UpdateRoom :one
UPDATE rooms
SET
  room_type_id = sqlc.narg(room_type_id),
  name = sqlc.arg(name),
  number = sqlc.narg(number),
  description = sqlc.narg(description),
  department = sqlc.narg(department),
  notes = sqlc.narg(notes),
  outline = ST_GeomFromGeoJSON(sqlc.narg(outline)::text),
  updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id;

-- name: UpdateRoomStatus :one
UPDATE rooms
SET
  status = sqlc.arg(status),
  updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id;

-- name: DeleteRoom :execrows
DELETE FROM rooms
WHERE id = sqlc.arg(id);

-- name: CountRoomsOnFloor :one
SELECT count(*)
FROM rooms
WHERE floor_id = sqlc.arg(floor_id);
