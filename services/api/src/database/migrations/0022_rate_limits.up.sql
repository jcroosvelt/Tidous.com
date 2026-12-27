-- Compteurs contre les robots, partagés par toutes les instances du serveur.
CREATE TABLE rate_limits (
  key text PRIMARY KEY CHECK (length(key) <= 200),
  hits int NOT NULL CHECK (hits > 0),
  expires_at timestamptz NOT NULL
);
CREATE INDEX rate_limits_expiry_idx ON rate_limits (expires_at);
