-- name: ListTags :many
SELECT
  t.id,
  t.kind,
  t.name,
  t.color,
  t.created_at,
  t.updated_at,
  CASE t.kind
    WHEN 'device' THEN (SELECT count(*) FROM device_tags dt WHERE dt.tag_id = t.id)
    WHEN 'device_model' THEN (SELECT count(*) FROM device_model_tags dmt WHERE dmt.tag_id = t.id)
    ELSE (SELECT count(*) FROM manufacturer_tags mt WHERE mt.tag_id = t.id)
  END::bigint AS usage_count
FROM tags t
WHERE t.kind = sqlc.arg(kind)
ORDER BY lower(t.name);

-- name: GetTag :one
SELECT
  id,
  kind,
  name,
  color,
  created_at,
  updated_at
FROM tags
WHERE id = sqlc.arg(id);

-- name: FindTagByName :one
SELECT id
FROM tags
WHERE kind = sqlc.arg(kind)
  AND lower(name) = lower(sqlc.arg(name));

-- name: CreateTag :one
INSERT INTO tags (
  kind,
  name,
  color
)
VALUES (
  sqlc.arg(kind),
  sqlc.arg(name),
  COALESCE(
    sqlc.narg(color)::tag_color,
    (enum_range(NULL::tag_color))[
      2 + (SELECT count(*) FROM tags WHERE kind = sqlc.arg(kind))::int % 16
    ]
  )
)
RETURNING
  id,
  kind,
  name,
  color,
  created_at,
  updated_at;

-- name: UpdateTag :one
UPDATE tags
SET
  name = sqlc.arg(name),
  color = sqlc.arg(color),
  updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING
  id,
  kind,
  name,
  color,
  created_at,
  updated_at;

-- name: DeleteTag :execrows
DELETE FROM tags
WHERE id = sqlc.arg(id);

-- name: CountTagsOfKind :one
SELECT count(*)
FROM tags
WHERE kind = sqlc.arg(kind)
  AND id = ANY(sqlc.arg(ids)::uuid[]);

-- name: ListDeviceTags :many
SELECT
  dt.device_id AS owner_id,
  t.id,
  t.name,
  t.color
FROM device_tags dt
JOIN tags t ON t.id = dt.tag_id
WHERE dt.device_id = ANY(sqlc.arg(owner_ids)::uuid[])
ORDER BY lower(t.name);

-- name: DeleteDeviceTags :exec
DELETE FROM device_tags
WHERE device_id = sqlc.arg(owner_id);

-- name: InsertDeviceTags :exec
INSERT INTO device_tags (device_id, tag_id)
SELECT sqlc.arg(owner_id), unnest(sqlc.arg(tag_ids)::uuid[]);

-- name: ListDeviceModelTags :many
SELECT
  dmt.device_model_id AS owner_id,
  t.id,
  t.name,
  t.color
FROM device_model_tags dmt
JOIN tags t ON t.id = dmt.tag_id
WHERE dmt.device_model_id = ANY(sqlc.arg(owner_ids)::uuid[])
ORDER BY lower(t.name);

-- name: DeleteDeviceModelTags :exec
DELETE FROM device_model_tags
WHERE device_model_id = sqlc.arg(owner_id);

-- name: InsertDeviceModelTags :exec
INSERT INTO device_model_tags (device_model_id, tag_id)
SELECT sqlc.arg(owner_id), unnest(sqlc.arg(tag_ids)::uuid[]);

-- name: ListManufacturerTags :many
SELECT
  mt.manufacturer_id AS owner_id,
  t.id,
  t.name,
  t.color
FROM manufacturer_tags mt
JOIN tags t ON t.id = mt.tag_id
WHERE mt.manufacturer_id = ANY(sqlc.arg(owner_ids)::uuid[])
ORDER BY lower(t.name);

-- name: DeleteManufacturerTags :exec
DELETE FROM manufacturer_tags
WHERE manufacturer_id = sqlc.arg(owner_id);

-- name: InsertManufacturerTags :exec
INSERT INTO manufacturer_tags (manufacturer_id, tag_id)
SELECT sqlc.arg(owner_id), unnest(sqlc.arg(tag_ids)::uuid[]);

-- name: CountTagUsage :one
SELECT
  CASE t.kind
    WHEN 'device' THEN (SELECT count(*) FROM device_tags dt WHERE dt.tag_id = t.id)
    WHEN 'device_model' THEN (SELECT count(*) FROM device_model_tags dmt WHERE dmt.tag_id = t.id)
    ELSE (SELECT count(*) FROM manufacturer_tags mt WHERE mt.tag_id = t.id)
  END::bigint AS usage_count
FROM tags t
WHERE t.id = sqlc.arg(id);
