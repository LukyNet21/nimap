-- +goose Up

ALTER TABLE rooms
  ADD CONSTRAINT room_id_floor_id_unique UNIQUE (id, floor_id);

CREATE TABLE device_placements (
  id UUID PRIMARY KEY DEFAULT uuidv7(),

  device_id UUID NOT NULL
    CONSTRAINT device_placement_device_fk
    REFERENCES devices(id) ON DELETE CASCADE,
  floor_id UUID NOT NULL
    CONSTRAINT device_placement_floor_fk
    REFERENCES floors(id) ON DELETE CASCADE,
  room_id UUID,

  position geometry(Point, 4326),

  placed_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,

  CONSTRAINT device_placement_room_fk
    FOREIGN KEY (room_id, floor_id)
    REFERENCES rooms(id, floor_id) ON DELETE SET NULL (room_id),
  CONSTRAINT device_placement_position_valid
    CHECK (position IS NULL OR ST_IsValid(position)),
  CONSTRAINT device_placement_removed_after_placed
    CHECK (removed_at IS NULL OR removed_at >= placed_at)
);

CREATE UNIQUE INDEX device_placement_one_current
  ON device_placements (device_id)
  WHERE removed_at IS NULL;
CREATE INDEX device_placement_device_id_idx
  ON device_placements (device_id, placed_at);
CREATE INDEX device_placement_floor_id_idx
  ON device_placements (floor_id)
  WHERE removed_at IS NULL;
CREATE INDEX device_placement_room_id_idx
  ON device_placements (room_id);
CREATE INDEX device_placement_position_gix
  ON device_placements USING GIST (position);

-- +goose Down

DROP TABLE IF EXISTS device_placements;

ALTER TABLE rooms
  DROP CONSTRAINT IF EXISTS room_id_floor_id_unique;
