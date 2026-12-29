-- Messages écrits à l'équipe depuis Tidous, avec ou sans compte.
CREATE TABLE support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users ON DELETE CASCADE,
  -- Demandée seulement à qui écrit sans compte : c'est là que l'équipe répond.
  email text CHECK (char_length(email) <= 254),
  subject text NOT NULL CHECK (subject IN ('account','payment','content','privacy','other')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 10 AND 2000),
  reply text CHECK (char_length(reply) BETWEEN 1 AND 2000),
  replied_at timestamptz,
  handled_by uuid REFERENCES users ON DELETE SET NULL,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX support_messages_open_idx ON support_messages (created_at) WHERE closed_at IS NULL;
CREATE INDEX support_messages_user_idx ON support_messages (user_id, created_at DESC);

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story','live','renewed','renewal_failed','request','quote','request_paid','request_declined','delivered','support_reply'));
