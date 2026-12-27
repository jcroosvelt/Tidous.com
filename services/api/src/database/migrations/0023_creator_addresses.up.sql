-- Adresse propre d'un créateur : « pseudo.tidous.com » et, s'il le veut, son nom de domaine.
CREATE TABLE creator_addresses (
  creator_id uuid PRIMARY KEY REFERENCES creator_accounts(id) ON DELETE CASCADE,
  handle text UNIQUE CHECK (handle ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'),
  domain text CHECK (length(domain) <= 253),
  domain_token text,
  -- pending : à prouver ; verified : preuve faite, à ajouter chez l'hébergeur ; active : le domaine répond.
  domain_status text NOT NULL DEFAULT 'none' CHECK (domain_status IN ('none', 'pending', 'verified', 'active')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((domain IS NULL) = (domain_status = 'none'))
);
-- Seul un domaine prouvé est réservé : demander le domaine d'un autre ne le bloque pas.
CREATE UNIQUE INDEX creator_addresses_domain ON creator_addresses (domain) WHERE domain_status IN ('verified', 'active');
