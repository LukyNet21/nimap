-- name: ListRoomTypes :many
SELECT
  id,
  code,
  name,
  icon,
  sort_order,
  created_at,
  updated_at
FROM room_types
ORDER BY sort_order, name;
