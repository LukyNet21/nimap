-- +goose Up

CREATE TABLE floors (
  id UUID PRIMARY KEY DEFAULT uuidv7(),

  building_id UUID NOT NULL
    CONSTRAINT floor_building_fk
    REFERENCES buildings(id) ON DELETE RESTRICT,

  name text NOT NULL,
  number smallint NOT NULL,
  elevation double precision,

  status lifecycle_status NOT NULL DEFAULT 'active',

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT floor_name_not_blank
    CHECK (length(trim(name)) > 0)
);

CREATE UNIQUE INDEX floor_number_unique
  ON floors (building_id, number);
CREATE INDEX floor_status_idx
  ON floors (status);

CREATE TABLE room_types (
  id UUID PRIMARY KEY DEFAULT uuidv7(),

  code text NOT NULL,
  name text NOT NULL,
  icon text NOT NULL,
  sort_order smallint NOT NULL DEFAULT 0,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT room_type_code_shape
    CHECK (code ~ '^[a-z][a-z0-9_]*$'),
  CONSTRAINT room_type_name_not_blank
    CHECK (length(trim(name)) > 0),
  CONSTRAINT room_type_icon_shape
    CHECK (icon ~ '^[a-z][a-z0-9-]*$')
);

CREATE UNIQUE INDEX room_type_code_unique
  ON room_types (code);

INSERT INTO room_types (code, name, icon, sort_order) VALUES
  ('office',          'Office',          'briefcase',        10),
  ('open_office',     'Open office',     'users',            20),
  ('meeting_room',    'Meeting room',    'presentation',     30),
  ('corridor',        'Corridor',        'move-horizontal',  40),
  ('staircase',       'Staircase',       'footprints',       50),
  ('toilet',          'Toilet',          'toilet',           60),
  ('kitchen',         'Kitchen',         'utensils-crossed', 70),
  ('reception',       'Reception',       'concierge-bell',   80),
  ('storage',         'Storage',         'package',          90),
  ('server_room',     'Server room',     'server',           100),
  ('technical_room',  'Technical room',  'wrench',           110),
  ('electrical_room', 'Electrical room', 'zap',              120),
  ('cloakroom',       'Cloakroom',       'shirt',            130),
  ('production',      'Production area', 'factory',          140),
  ('laboratory',      'Laboratory',      'flask-conical',    150),
  ('garage',          'Garage',          'car',              160),
  ('elevator',        'Elevator',        'arrow-up-down',    170),
  ('elevator_shaft',  'Elevator shaft',  'chevrons-up-down', 180),
  ('outdoor',         'Outdoor area',    'trees',            190);

CREATE TABLE rooms (
  id UUID PRIMARY KEY DEFAULT uuidv7(),

  floor_id UUID NOT NULL
    CONSTRAINT room_floor_fk
    REFERENCES floors(id) ON DELETE RESTRICT,
  room_type_id UUID
    CONSTRAINT room_room_type_fk
    REFERENCES room_types(id) ON DELETE RESTRICT,

  name text NOT NULL,
  number text,
  description text,
  department text,
  notes text,

  outline geometry(MultiPolygon, 4326),

  status lifecycle_status NOT NULL DEFAULT 'active',

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT room_name_not_blank
    CHECK (length(trim(name)) > 0),
  CONSTRAINT room_number_not_blank
    CHECK (number IS NULL OR length(trim(number)) > 0),
  CONSTRAINT room_department_not_blank
    CHECK (department IS NULL OR length(trim(department)) > 0),
  CONSTRAINT room_outline_valid
    CHECK (outline IS NULL OR ST_IsValid(outline)),
  CONSTRAINT room_outline_size
    CHECK (outline IS NULL OR ST_NPoints(outline) BETWEEN 4 AND 5000)
);

CREATE INDEX room_floor_id_idx
  ON rooms (floor_id);
CREATE INDEX room_room_type_id_idx
  ON rooms (room_type_id);
CREATE INDEX room_status_idx
  ON rooms (status);
CREATE INDEX room_outline_gix
  ON rooms USING GIST (outline);

ALTER TABLE asset_attachments
  ADD COLUMN floor_id UUID
    CONSTRAINT asset_attachment_floor_fk
    REFERENCES floors(id) ON DELETE CASCADE,
  ADD COLUMN room_id UUID
    CONSTRAINT asset_attachment_room_fk
    REFERENCES rooms(id) ON DELETE CASCADE,
  DROP CONSTRAINT asset_attachment_one_owner,
  ADD CONSTRAINT asset_attachment_one_owner CHECK (
    num_nonnulls(location_id, building_id, device_model_id, floor_id, room_id) = 1
  );

CREATE INDEX asset_attachment_floor_id_idx
  ON asset_attachments (floor_id, position)
  WHERE floor_id IS NOT NULL;
CREATE INDEX asset_attachment_room_id_idx
  ON asset_attachments (room_id, position)
  WHERE room_id IS NOT NULL;

CREATE UNIQUE INDEX asset_attachment_floor_asset_unique
  ON asset_attachments (floor_id, asset_id)
  WHERE floor_id IS NOT NULL;
CREATE UNIQUE INDEX asset_attachment_room_asset_unique
  ON asset_attachments (room_id, asset_id)
  WHERE room_id IS NOT NULL;

-- +goose Down

DELETE FROM asset_attachments
WHERE floor_id IS NOT NULL OR room_id IS NOT NULL;

ALTER TABLE asset_attachments
  DROP CONSTRAINT asset_attachment_one_owner,
  DROP COLUMN room_id,
  DROP COLUMN floor_id,
  ADD CONSTRAINT asset_attachment_one_owner
    CHECK (num_nonnulls(location_id, building_id, device_model_id) = 1);

DROP TABLE IF EXISTS rooms;
DROP TABLE IF EXISTS room_types;
DROP TABLE IF EXISTS floors;
