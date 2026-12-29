-- Planora v2 PostgreSQL schema (Agile & Scrum Edition)
-- Tables are also auto-bootstrapped idempotently by server/index.ts on first run.

CREATE TABLE IF NOT EXISTS planora_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS planora_projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix VARCHAR(5) UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#6c5ce7',
  wip_limits JSONB NOT NULL DEFAULT '{"In Progress": 3, "In Review": 2}'::jsonb,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS planora_sprints (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES planora_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  goal TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planned',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  retrospective_notes TEXT NOT NULL DEFAULT '',
  completed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS planora_batches (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  uploader TEXT NOT NULL,
  created_at TEXT NOT NULL,
  success INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  task_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  rolled_back_by TEXT,
  rolled_back_at TEXT
);

CREATE TABLE IF NOT EXISTS planora_tasks (
  id TEXT PRIMARY KEY,
  task_key TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL REFERENCES planora_projects(id) ON DELETE CASCADE,
  sprint_id TEXT REFERENCES planora_sprints(id) ON DELETE SET NULL,
  owner_id TEXT,
  issue_type TEXT NOT NULL DEFAULT 'Task',
  story_points INTEGER,
  rank INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'To Do',
  due_date TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  estimate_hours DOUBLE PRECISION,
  labels JSONB NOT NULL DEFAULT '[]'::jsonb,
  watchers JSONB NOT NULL DEFAULT '[]'::jsonb,
  dependencies JSONB NOT NULL DEFAULT '[]'::jsonb,
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  activity_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  comments JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  import_batch_id TEXT REFERENCES planora_batches(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_planora_sprints_project ON planora_sprints(project_id);
CREATE INDEX IF NOT EXISTS idx_planora_tasks_project ON planora_tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_planora_tasks_sprint ON planora_tasks(sprint_id);
CREATE INDEX IF NOT EXISTS idx_planora_tasks_owner ON planora_tasks(owner_id);
CREATE INDEX IF NOT EXISTS idx_planora_tasks_batch ON planora_tasks(import_batch_id);
