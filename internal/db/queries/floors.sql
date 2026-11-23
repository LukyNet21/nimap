-- name: GetFloor :one
SELECT
  sqlc.embed(f),
  b.name AS building_name,
  (SELECT count(*) FROM rooms r WHERE r.floor_id = f.id) AS room_count
FROM floors f
JOIN buildings b ON b.id = f.building_id
WHERE f.id = sqlc.arg(id);

-- name: ListFloors :many
SELECT
  sqlc.embed(f),
  b.name AS building_name,
  (SELECT count(*) FROM rooms r WHERE r.floor_id = f.id) AS room_count
FROM floors f
JOIN buildings b ON b.id = f.building_id
WHERE f.status::text = ANY(sqlc.arg(statuses)::text[])
  AND (
    sqlc.narg(building_id)::uuid IS NULL
    OR f.building_id = sqlc.narg(building_id)::uuid
  )
ORDER BY lower(b.name), b.id, f.number DESC;

-- name: CreateFloor :one
INSERT INTO floors (
  building_id,
  name,
  number,
  elevation,
  status
)
VALUES (
  sqlc.arg(building_id),
  sqlc.arg(name),
  sqlc.arg(number),
  sqlc.narg(elevation),
  sqlc.arg(status)
)
RETURNING id;

-- name: UpdateFloor :one
UPDATE floors
SET
  name = sqlc.arg(name),
  number = sqlc.arg(number),
  elevation = sqlc.narg(elevation),
  updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id;

-- name: UpdateFloorStatus :one
UPDATE floors
SET
  status = sqlc.arg(status),
  updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING id;

-- name: DeleteFloor :execrows
DELETE FROM floors
WHERE id = sqlc.arg(id);

-- name: CountFloorsInBuilding :one
SELECT count(*)
FROM floors
WHERE building_id = sqlc.arg(building_id);
