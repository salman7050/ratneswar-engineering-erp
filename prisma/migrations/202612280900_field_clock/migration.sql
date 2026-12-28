CREATE SCHEMA IF NOT EXISTS field_ops;
REVOKE ALL ON SCHEMA field_ops FROM PUBLIC, anon, authenticated;
CREATE TABLE field_ops.zones (
 site text PRIMARY KEY REFERENCES public.sites(id) ON DELETE CASCADE,
 lat float8 NOT NULL CHECK(lat BETWEEN -90 AND 90),
 lng float8 NOT NULL CHECK(lng BETWEEN -180 AND 180),
 radius int NOT NULL CHECK(radius BETWEEN 30 AND 2000)
);
CREATE TABLE field_ops.passes (
 employee text PRIMARY KEY REFERENCES public.employees(id),
 site text NOT NULL REFERENCES field_ops.zones(site),
 digest text UNIQUE NOT NULL
);
CREATE TABLE field_ops.events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record text NOT NULL REFERENCES public.attendance(id) ON DELETE RESTRICT,
 employee text NOT NULL REFERENCES public.employees(id),
 kind text NOT NULL CHECK(kind IN ('IN','OUT')),
 stamp timestamptz NOT NULL DEFAULT now(), lat float8 NOT NULL,lng float8 NOT NULL,
 accuracy float8 NOT NULL, distance float8 NOT NULL, radius int NOT NULL,
 photo bytea, UNIQUE(record,kind)
);
CREATE INDEX field_events_stamp ON field_ops.events(stamp);
CREATE TABLE field_ops.journal (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), site text NOT NULL REFERENCES public.sites(id),
 author text NOT NULL REFERENCES public.users(id), category text NOT NULL, detail text NOT NULL,
 due date, stamp timestamptz NOT NULL DEFAULT now(), closed timestamptz, archived timestamptz
);
