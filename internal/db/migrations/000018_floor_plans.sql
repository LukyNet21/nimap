-- +goose Up

CREATE TYPE floor_plan_status AS ENUM (
  'draft',
  'active',
  'archived'
);

CREATE TABLE floor_plan_versions (
  id UUID PRIMARY KEY DEFAULT uuidv7(),

  floor_id UUID NOT NULL
    CONSTRAINT floor_plan_version_floor_fk
    REFERENCES floors(id) ON DELETE RESTRICT,

  source_asset_id UUID NOT NULL
    CONSTRAINT floor_plan_version_source_asset_fk
    REFERENCES assets(id) ON DELETE RESTRICT,
  source_page smallint,

  raster_asset_id UUID NOT NULL
    CONSTRAINT floor_plan_version_raster_asset_fk
    REFERENCES assets(id) ON DELETE RESTRICT,

  anchor geometry(Point, 4326) NOT NULL,
  rotation double precision NOT NULL DEFAULT 0,
  pixel_size double precision NOT NULL,

  description text,
  status floor_plan_status NOT NULL DEFAULT 'draft',

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,

  CONSTRAINT floor_plan_version_source_page_positive
    CHECK (source_page IS NULL OR source_page > 0),
  CONSTRAINT floor_plan_version_rotation_range
    CHECK (rotation >= 0 AND rotation < 360),
  CONSTRAINT floor_plan_version_pixel_size_positive
    CHECK (pixel_size > 0),
  CONSTRAINT floor_plan_version_description_not_blank
    CHECK (description IS NULL OR length(trim(description)) > 0),
  CONSTRAINT floor_plan_version_activated_unless_draft
    CHECK ((status = 'draft') = (activated_at IS NULL))
);

CREATE UNIQUE INDEX floor_plan_version_one_active
  ON floor_plan_versions (floor_id)
  WHERE status = 'active';
CREATE INDEX floor_plan_version_floor_id_idx
  ON floor_plan_versions (floor_id, created_at);
CREATE INDEX floor_plan_version_source_asset_id_idx
  ON floor_plan_versions (source_asset_id);
CREATE INDEX floor_plan_version_raster_asset_id_idx
  ON floor_plan_versions (raster_asset_id);

-- +goose Down

DROP TABLE IF EXISTS floor_plan_versions;
DROP TYPE IF EXISTS floor_plan_status;
