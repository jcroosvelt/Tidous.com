CREATE TABLE video_reactions (
  video_id uuid NOT NULL REFERENCES videos ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  value smallint NOT NULL CHECK (value IN (-1, 1)),
  PRIMARY KEY (video_id, user_id)
);

CREATE TABLE video_views (
  video_id uuid NOT NULL REFERENCES videos ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, user_id)
);

CREATE TABLE video_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES videos ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX video_comments_idx ON video_comments (video_id, created_at DESC) WHERE deleted_at IS NULL;

-- « Suivre » est gratuit ; l'abonnement payant à un créateur est un droit (entitlements).
CREATE TABLE follows (
  follower_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  creator_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_user_id, creator_user_id),
  CHECK (follower_user_id <> creator_user_id)
);
CREATE INDEX follows_creator_idx ON follows (creator_user_id);
