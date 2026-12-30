ALTER TABLE tools ADD COLUMN daily_fee integer NOT NULL DEFAULT 0;

CREATE TABLE loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tool_id uuid NOT NULL REFERENCES tools (id),
  member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  due_at timestamptz NOT NULL,
  returned_at timestamptz,
  late_fee integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A tool is lent once at a time.
CREATE UNIQUE INDEX loans_open_idx ON loans (tool_id) WHERE returned_at IS NULL;

CREATE FUNCTION loans_end_once() RETURNS trigger AS $$
BEGIN
  IF OLD.returned_at IS NOT NULL AND NEW.returned_at IS DISTINCT FROM OLD.returned_at THEN
    RAISE EXCEPTION 'this loan has ended';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER loans_end_once BEFORE UPDATE ON loans FOR EACH ROW EXECUTE FUNCTION loans_end_once();
