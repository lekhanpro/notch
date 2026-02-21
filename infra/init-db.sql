-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- Enable RLS helper: set tenant context per transaction
-- Usage: SET LOCAL app.workspace_id = '<uuid>';
-- RLS policies will reference: current_setting('app.workspace_id')::uuid
