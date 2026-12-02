-- +goose Up

CREATE TYPE tag_kind AS ENUM (
  'device',
  'device_model',
  'manufacturer'
);

CREATE TYPE tag_color AS ENUM (
  'gray',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink'
);

CREATE TABLE tags (
  id UUID PRIMARY KEY DEFAULT uuidv7(),

  kind tag_kind NOT NULL,
  name text NOT NULL,
  color tag_color NOT NULL,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT tag_name_not_blank
    CHECK (length(trim(name)) > 0),
  CONSTRAINT tag_id_kind_unique
    UNIQUE (id, kind)
);

CREATE UNIQUE INDEX tag_kind_name_unique_ci
  ON tags (kind, lower(name));

CREATE TABLE device_tags (
  device_id UUID NOT NULL
    CONSTRAINT device_tag_device_fk
    REFERENCES devices(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL,
  tag_kind tag_kind NOT NULL DEFAULT 'device',

  PRIMARY KEY (device_id, tag_id),
  CONSTRAINT device_tag_kind
    CHECK (tag_kind = 'device'),
  CONSTRAINT device_tag_tag_fk
    FOREIGN KEY (tag_id, tag_kind)
    REFERENCES tags(id, kind) ON DELETE CASCADE
);

CREATE INDEX device_tag_tag_id_idx
  ON device_tags (tag_id);

CREATE TABLE device_model_tags (
  device_model_id UUID NOT NULL
    CONSTRAINT device_model_tag_device_model_fk
    REFERENCES device_models(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL,
  tag_kind tag_kind NOT NULL DEFAULT 'device_model',

  PRIMARY KEY (device_model_id, tag_id),
  CONSTRAINT device_model_tag_kind
    CHECK (tag_kind = 'device_model'),
  CONSTRAINT device_model_tag_tag_fk
    FOREIGN KEY (tag_id, tag_kind)
    REFERENCES tags(id, kind) ON DELETE CASCADE
);

CREATE INDEX device_model_tag_tag_id_idx
  ON device_model_tags (tag_id);

CREATE TABLE manufacturer_tags (
  manufacturer_id UUID NOT NULL
    CONSTRAINT manufacturer_tag_manufacturer_fk
    REFERENCES manufacturers(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL,
  tag_kind tag_kind NOT NULL DEFAULT 'manufacturer',

  PRIMARY KEY (manufacturer_id, tag_id),
  CONSTRAINT manufacturer_tag_kind
    CHECK (tag_kind = 'manufacturer'),
  CONSTRAINT manufacturer_tag_tag_fk
    FOREIGN KEY (tag_id, tag_kind)
    REFERENCES tags(id, kind) ON DELETE CASCADE
);

CREATE INDEX manufacturer_tag_tag_id_idx
  ON manufacturer_tags (tag_id);

-- +goose Down

DROP TABLE IF EXISTS manufacturer_tags;
DROP TABLE IF EXISTS device_model_tags;
DROP TABLE IF EXISTS device_tags;
DROP TABLE IF EXISTS tags;
DROP TYPE IF EXISTS tag_color;
DROP TYPE IF EXISTS tag_kind;
