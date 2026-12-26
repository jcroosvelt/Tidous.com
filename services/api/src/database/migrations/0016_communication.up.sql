-- Appels vidéo payants et directs. Aucun son ni image n'est enregistré ; les jetons ne sont jamais stockés.
CREATE TABLE communication_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('video','live')),
  status text NOT NULL CHECK (status IN ('ringing','active','ended','declined','missed')),
  created_by uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  peer_id uuid REFERENCES users ON DELETE CASCADE,
  title text,
  access text NOT NULL DEFAULT 'free' CHECK (access IN ('free','subscribers')),
  -- L'achat qui paie cet appel.
  entitlement_id uuid REFERENCES entitlements ON DELETE SET NULL,
  performer_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  ended_at timestamptz,
  CHECK ((type = 'live') = (peer_id IS NULL)),
  CHECK ((type = 'live') = (title IS NOT NULL))
);
CREATE UNIQUE INDEX communication_one_live_idx ON communication_sessions (created_by) WHERE type = 'live' AND status = 'active';
CREATE INDEX communication_open_idx ON communication_sessions (status, type) WHERE status IN ('ringing','active');
CREATE INDEX communication_peer_idx ON communication_sessions (peer_id, created_at DESC);
CREATE INDEX communication_author_idx ON communication_sessions (created_by, created_at DESC);

-- Spectateurs exclus d'un direct par son auteur ou l'équipe.
CREATE TABLE live_bans (
  session_id uuid NOT NULL REFERENCES communication_sessions ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (session_id, user_id)
);

CREATE TABLE live_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES communication_sessions ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('minor','no_consent','violence','spam','copyright','other')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  handled_by uuid REFERENCES users ON DELETE RESTRICT,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, reporter_user_id)
);

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story','live'));

-- Appel vidéo à deux : payant, au profit du créateur. Un droit « call » = un appel.
ALTER TABLE creator_accounts ADD COLUMN call_price_htg int CHECK (call_price_htg > 0);
ALTER TABLE creator_accounts ADD COLUMN call_price_usd int CHECK (call_price_usd > 0);
ALTER TABLE entitlements ADD COLUMN used_at timestamptz;
ALTER TABLE entitlements DROP CONSTRAINT entitlements_kind_check;
ALTER TABLE entitlements ADD CONSTRAINT entitlements_kind_check CHECK (kind IN ('platform','creator','post','call'));
ALTER TABLE entitlements DROP CONSTRAINT entitlements_check;
ALTER TABLE entitlements ADD CONSTRAINT entitlements_check CHECK ((kind IN ('creator','call')) = (creator_id IS NOT NULL));
