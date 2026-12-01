CREATE TABLE mcp_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  redirect_uri text NOT NULL,
  auth_method text NOT NULL CHECK (auth_method IN ('none','client_secret_basic','client_secret_post')),
  secret_hash bytea,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mcp_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES mcp_clients(id) ON DELETE CASCADE,
  resource text NOT NULL,
  scopes text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  code_hash bytea UNIQUE,
  code_challenge text,
  code_expires_at timestamptz NOT NULL DEFAULT now() + interval '2 minutes',
  access_hash bytea UNIQUE,
  access_expires_at timestamptz,
  refresh_hash bytea UNIQUE
);

CREATE INDEX mcp_grants_user ON mcp_grants(user_id);

CREATE TABLE mcp_spent_refresh (
  token_hash bytea PRIMARY KEY,
  grant_id uuid NOT NULL REFERENCES mcp_grants(id) ON DELETE CASCADE
);

CREATE INDEX mcp_spent_refresh_grant ON mcp_spent_refresh(grant_id);
