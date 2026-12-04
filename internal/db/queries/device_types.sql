-- name: ListDeviceTypes :many
SELECT
  sqlc.embed(device_types),
  device_code_format(code_prefix, device_code_first_free(code_prefix, code_next))::text AS next_code
FROM device_types
ORDER BY sort_order, name;
