-- Photo de profil et bannière, reprise de lecture, publication programmée.
ALTER TABLE user_profiles ADD COLUMN avatar_key text, ADD COLUMN banner_key text;
ALTER TABLE watch_history ADD COLUMN position_s integer NOT NULL DEFAULT 0 CHECK (position_s >= 0);
ALTER TABLE videos ADD COLUMN publish_at timestamptz;
CREATE INDEX videos_scheduled_idx ON videos (publish_at) WHERE status = 'in_review' AND publish_at IS NOT NULL;
CREATE TABLE picture_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('minor','no_consent','violence','spam','other')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  handled_by uuid REFERENCES users,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX picture_reports_once_idx ON picture_reports (user_id, reporter_user_id) WHERE status = 'open';
