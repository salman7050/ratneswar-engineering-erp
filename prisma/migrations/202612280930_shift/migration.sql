ALTER TABLE field_ops.events ADD COLUMN shift text NOT NULL DEFAULT 'Day' CHECK (shift IN ('Day','Night'));
