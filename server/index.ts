import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { Pool } from 'pg'
import { createSeedWorkspace, seedUsers } from './seed.js'
import type {
  AuthUser,
  IssueType,
  Priority,
  Role,
  SprintStatus,
  Status,
  WorkspaceBatch,
  WorkspaceData,
  WorkspaceProject,
  WorkspaceSprint,
  WorkspaceTask,
} from './types.js'

interface AuthRequest extends Request {
  user?: AuthUser
}

const VALID_ROLES: Role[] = ['admin', 'manager', 'member']
const VALID_STATUSES: Status[] = ['To Do', 'In Progress', 'In Review', 'Done']
const VALID_PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Critical']
const VALID_ISSUE_TYPES: IssueType[] = ['Epic', 'Story', 'Task', 'Bug', 'Spike']
const VALID_SPRINT_STATUSES: SprintStatus[] = ['planned', 'active', 'completed']

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use(helmet())
app.use(cors({
  origin: (origin, callback) => {
    const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null
    const allowed = [
      ...(process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
        .split(',')
        .map(value => value.trim())
        .filter(Boolean),
      ...(vercelOrigin ? [vercelOrigin] : []),
    ]
    callback(null, !origin || allowed.includes(origin))
  },
  credentials: true,
}))
app.use(express.json({ limit: '5mb' }))

const jwtSecret = process.env.JWT_SECRET
if (!jwtSecret && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET wajib diset pada production.')
}
const resolvedJwtSecret = jwtSecret || 'planora-dev-secret-change-in-production'

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Terjadi terlalu banyak percobaan login. Coba lagi nanti.' },
})

const jsonStore = resolve('server/data/users.json')
const workspaceStore = resolve('server/data/workspace.json')

const dbPool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
    })
  : null

async function ensurePgTables() {
  if (!dbPool) return
  await dbPool.query(`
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
  `)
}

const mapPgTask = (row: Record<string, unknown>): WorkspaceTask => ({
  id: String(row.id),
  task_key: String(row.task_key),
  title: String(row.title),
  description: String(row.description || ''),
  project_id: String(row.project_id),
  sprint_id: row.sprint_id ? String(row.sprint_id) : null,
  owner_id: row.owner_id ? String(row.owner_id) : undefined,
  issue_type: (VALID_ISSUE_TYPES.includes(row.issue_type as IssueType) ? row.issue_type : 'Task') as IssueType,
  story_points: typeof row.story_points === 'number' ? row.story_points : undefined,
  rank: typeof row.rank === 'number' ? row.rank : 0,
  priority: (VALID_PRIORITIES.includes(row.priority as Priority) ? row.priority : 'Medium') as Priority,
  status: (VALID_STATUSES.includes(row.status as Status) ? row.status : 'To Do') as Status,
  due_date: String(row.due_date || ''),
  created_at: String(row.created_at),
  started_at: row.started_at ? String(row.started_at) : undefined,
  completed_at: row.completed_at ? String(row.completed_at) : undefined,
  estimate_hours: typeof row.estimate_hours === 'number' ? row.estimate_hours : undefined,
  labels: Array.isArray(row.labels) ? row.labels as string[] : [],
  watchers: Array.isArray(row.watchers) ? row.watchers as string[] : [],
  dependencies: Array.isArray(row.dependencies) ? row.dependencies as string[] : [],
  status_history: Array.isArray(row.status_history) ? row.status_history as WorkspaceTask['status_history'] : [],
  activity_log: Array.isArray(row.activity_log) ? row.activity_log as WorkspaceTask['activity_log'] : [],
  comments: Array.isArray(row.comments) ? row.comments as WorkspaceTask['comments'] : [],
  attachments: Array.isArray(row.attachments) ? row.attachments as WorkspaceTask['attachments'] : [],
  checklist: Array.isArray(row.checklist) ? row.checklist as WorkspaceTask['checklist'] : [],
  import_batch_id: row.import_batch_id ? String(row.import_batch_id) : undefined,
})

const mapPgProject = (row: Record<string, unknown>): WorkspaceProject => ({
  id: String(row.id),
  name: String(row.name),
  key_prefix: String(row.key_prefix),
  description: String(row.description || ''),
  color: String(row.color || '#6c5ce7'),
  wip_limits: (row.wip_limits && typeof row.wip_limits === 'object') ? row.wip_limits as WorkspaceProject['wip_limits'] : { 'In Progress': 3, 'In Review': 2 },
  created_at: String(row.created_at),
})

const mapPgSprint = (row: Record<string, unknown>): WorkspaceSprint => ({
  id: String(row.id),
  project_id: String(row.project_id),
  name: String(row.name),
  goal: String(row.goal || ''),
  status: (VALID_SPRINT_STATUSES.includes(row.status as SprintStatus) ? row.status : 'planned') as SprintStatus,
  start_date: String(row.start_date || ''),
  end_date: String(row.end_date || ''),
  retrospective_notes: String(row.retrospective_notes || ''),
  completed_at: row.completed_at ? String(row.completed_at) : undefined,
  created_at: String(row.created_at),
})

const mapPgBatch = (row: Record<string, unknown>): WorkspaceBatch => ({
  id: String(row.id),
  filename: String(row.filename),
  uploader: String(row.uploader),
  created_at: String(row.created_at),
  success: Number(row.success || 0),
  failed: Number(row.failed || 0),
  task_ids: Array.isArray(row.task_ids) ? row.task_ids as string[] : [],
  rolled_back_by: row.rolled_back_by ? String(row.rolled_back_by) : undefined,
  rolled_back_at: row.rolled_back_at ? String(row.rolled_back_at) : undefined,
})

const userRepository = {
  async init() {
    if (dbPool) {
      await ensurePgTables()
      for (const seed of seedUsers) {
        await dbPool.query(
          `INSERT INTO planora_users (id, name, email, password_hash, role, is_active, must_change_password)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (email) DO NOTHING`,
          [seed.id, seed.name, seed.email, seed.password_hash, seed.role, seed.is_active, seed.must_change_password],
        )
      }
      return
    }
    try {
      await readFile(jsonStore, 'utf8')
    } catch {
      await mkdir(dirname(jsonStore), { recursive: true })
      await writeFile(jsonStore, JSON.stringify(seedUsers, null, 2))
    }
  },
  async findMany(): Promise<AuthUser[]> {
    if (dbPool) {
      const { rows } = await dbPool.query('SELECT * FROM planora_users ORDER BY created_at ASC')
      return rows.map(row => ({
        id: String(row.id),
        name: String(row.name),
        email: String(row.email),
        role: row.role as Role,
        password_hash: String(row.password_hash),
        is_active: Boolean(row.is_active),
        must_change_password: Boolean(row.must_change_password),
      }))
    }
    return JSON.parse(await readFile(jsonStore, 'utf8')) as AuthUser[]
  },
  async findById(id: string): Promise<AuthUser | undefined> {
    if (dbPool) {
      const { rows } = await dbPool.query('SELECT * FROM planora_users WHERE id = $1', [id])
      if (!rows[0]) return undefined
      const row = rows[0]
      return {
        id: String(row.id),
        name: String(row.name),
        email: String(row.email),
        role: row.role as Role,
        password_hash: String(row.password_hash),
        is_active: Boolean(row.is_active),
        must_change_password: Boolean(row.must_change_password),
      }
    }
    return (await this.findMany()).find(user => user.id === id)
  },
  async findByEmail(email: string): Promise<AuthUser | undefined> {
    if (dbPool) {
      const { rows } = await dbPool.query('SELECT * FROM planora_users WHERE LOWER(email) = LOWER($1)', [email])
      if (!rows[0]) return undefined
      const row = rows[0]
      return {
        id: String(row.id),
        name: String(row.name),
        email: String(row.email),
        role: row.role as Role,
        password_hash: String(row.password_hash),
        is_active: Boolean(row.is_active),
        must_change_password: Boolean(row.must_change_password),
      }
    }
    return (await this.findMany()).find(user => user.email.toLowerCase() === email.toLowerCase())
  },
  async create(user: AuthUser): Promise<AuthUser> {
    if (dbPool) {
      await dbPool.query(
        `INSERT INTO planora_users (id, name, email, password_hash, role, is_active, must_change_password)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [user.id, user.name, user.email, user.password_hash, user.role, user.is_active, user.must_change_password],
      )
      return user
    }
    const users = await this.findMany()
    users.push(user)
    await writeFile(jsonStore, JSON.stringify(users, null, 2))
    return user
  },
  async update(id: string, patch: Partial<AuthUser>): Promise<AuthUser | undefined> {
    if (dbPool) {
      const current = await this.findById(id)
      if (!current) return undefined
      const next = { ...current, ...patch }
      await dbPool.query(
        `UPDATE planora_users
         SET name = $2, role = $3, is_active = $4, password_hash = $5, must_change_password = $6
         WHERE id = $1`,
        [id, next.name, next.role, next.is_active, next.password_hash, next.must_change_password],
      )
      return next
    }
    const users = await this.findMany()
    const index = users.findIndex(user => user.id === id)
    if (index < 0) return undefined
    users[index] = { ...users[index], ...patch }
    await writeFile(jsonStore, JSON.stringify(users, null, 2))
    return users[index]
  },
}

const workspaceRepository = {
  async init() {
    if (dbPool) {
      await ensurePgTables()
      const { rows } = await dbPool.query('SELECT COUNT(*)::int AS count FROM planora_projects')
      if (Number(rows[0]?.count || 0) === 0) {
        const seed = createSeedWorkspace()
        for (const project of seed.projects) await this.createProject(project)
        for (const sprint of seed.sprints) await this.createSprint(sprint)
        for (const task of seed.tasks) await this.createTask(task)
      }
      return
    }
    try {
      const raw = JSON.parse(await readFile(workspaceStore, 'utf8')) as Partial<WorkspaceData>
      if (!Array.isArray(raw.projects) || !Array.isArray(raw.sprints) || !Array.isArray(raw.tasks)) {
        throw new Error('Upgrade workspace format')
      }
    } catch {
      await mkdir(dirname(workspaceStore), { recursive: true })
      await writeFile(workspaceStore, JSON.stringify(createSeedWorkspace(), null, 2))
    }
  },
  async readJson(): Promise<WorkspaceData> {
    const data = JSON.parse(await readFile(workspaceStore, 'utf8')) as Partial<WorkspaceData>
    return {
      projects: data.projects || [],
      sprints: data.sprints || [],
      tasks: data.tasks || [],
      batches: data.batches || [],
    }
  },
  async writeJson(data: WorkspaceData) {
    await writeFile(workspaceStore, JSON.stringify(data, null, 2))
  },

  // Projects
  async projects(): Promise<WorkspaceProject[]> {
    if (dbPool) {
      const { rows } = await dbPool.query('SELECT * FROM planora_projects ORDER BY created_at ASC')
      return rows.map(mapPgProject)
    }
    return (await this.readJson()).projects
  },
  async createProject(project: WorkspaceProject): Promise<WorkspaceProject> {
    if (dbPool) {
      await dbPool.query(
        `INSERT INTO planora_projects (id, name, key_prefix, description, color, wip_limits, created_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
        [project.id, project.name, project.key_prefix, project.description, project.color, JSON.stringify(project.wip_limits || { 'In Progress': 3, 'In Review': 2 }), project.created_at],
      )
      return project
    }
    const data = await this.readJson()
    data.projects.push(project)
    await this.writeJson(data)
    return project
  },
  async updateProject(id: string, patch: Partial<WorkspaceProject>): Promise<WorkspaceProject | undefined> {
    if (dbPool) {
      const current = (await this.projects()).find(p => p.id === id)
      if (!current) return undefined
      const next = { ...current, ...patch }
      await dbPool.query(
        `UPDATE planora_projects
         SET name = $2, key_prefix = $3, description = $4, color = $5, wip_limits = $6::jsonb
         WHERE id = $1`,
        [id, next.name, next.key_prefix, next.description, next.color, JSON.stringify(next.wip_limits || {})],
      )
      if (patch.key_prefix && patch.key_prefix !== current.key_prefix) {
        const tasks = (await this.tasks()).filter(t => t.project_id === id)
        for (const t of tasks) {
          const num = t.task_key.split('-').pop() || '100'
          await dbPool.query('UPDATE planora_tasks SET task_key = $2 WHERE id = $1', [t.id, `${patch.key_prefix}-${num}`])
        }
      }
      return next
    }
    const data = await this.readJson()
    const index = data.projects.findIndex(p => p.id === id)
    if (index < 0) return undefined
    const prevPrefix = data.projects[index].key_prefix
    data.projects[index] = { ...data.projects[index], ...patch }
    if (patch.key_prefix && patch.key_prefix !== prevPrefix) {
      data.tasks = data.tasks.map(t => t.project_id === id ? { ...t, task_key: `${patch.key_prefix}-${t.task_key.split('-').pop()}` } : t)
    }
    await this.writeJson(data)
    return data.projects[index]
  },
  async deleteProject(id: string) {
    if (dbPool) {
      await dbPool.query('DELETE FROM planora_projects WHERE id = $1', [id])
      return
    }
    const data = await this.readJson()
    data.projects = data.projects.filter(p => p.id !== id)
    data.sprints = data.sprints.filter(s => s.project_id !== id)
    data.tasks = data.tasks.filter(t => t.project_id !== id)
    await this.writeJson(data)
  },

  // Sprints
  async sprints(): Promise<WorkspaceSprint[]> {
    if (dbPool) {
      const { rows } = await dbPool.query('SELECT * FROM planora_sprints ORDER BY created_at ASC')
      return rows.map(mapPgSprint)
    }
    return (await this.readJson()).sprints
  },
  async createSprint(sprint: WorkspaceSprint): Promise<WorkspaceSprint> {
    if (dbPool) {
      await dbPool.query(
        `INSERT INTO planora_sprints (id, project_id, name, goal, status, start_date, end_date, retrospective_notes, completed_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [sprint.id, sprint.project_id, sprint.name, sprint.goal, sprint.status, sprint.start_date, sprint.end_date, sprint.retrospective_notes, sprint.completed_at || null, sprint.created_at],
      )
      return sprint
    }
    const data = await this.readJson()
    data.sprints.push(sprint)
    await this.writeJson(data)
    return sprint
  },
  async updateSprint(id: string, patch: Partial<WorkspaceSprint>): Promise<WorkspaceSprint | undefined> {
    if (dbPool) {
      const current = (await this.sprints()).find(s => s.id === id)
      if (!current) return undefined
      const next = { ...current, ...patch }
      await dbPool.query(
        `UPDATE planora_sprints
         SET name = $2, goal = $3, status = $4, start_date = $5, end_date = $6, retrospective_notes = $7, completed_at = $8
         WHERE id = $1`,
        [id, next.name, next.goal, next.status, next.start_date, next.end_date, next.retrospective_notes, next.completed_at || null],
      )
      return next
    }
    const data = await this.readJson()
    const index = data.sprints.findIndex(s => s.id === id)
    if (index < 0) return undefined
    data.sprints[index] = { ...data.sprints[index], ...patch }
    await this.writeJson(data)
    return data.sprints[index]
  },
  async deleteSprint(id: string) {
    if (dbPool) {
      await dbPool.query('UPDATE planora_tasks SET sprint_id = NULL WHERE sprint_id = $1', [id])
      await dbPool.query('DELETE FROM planora_sprints WHERE id = $1', [id])
      return
    }
    const data = await this.readJson()
    data.sprints = data.sprints.filter(s => s.id !== id)
    data.tasks = data.tasks.map(t => t.sprint_id === id ? { ...t, sprint_id: null } : t)
    await this.writeJson(data)
  },

  // Tasks
  async tasks(): Promise<WorkspaceTask[]> {
    if (dbPool) {
      const { rows } = await dbPool.query('SELECT * FROM planora_tasks ORDER BY rank ASC, created_at ASC')
      return rows.map(mapPgTask)
    }
    return (await this.readJson()).tasks.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
  },
  async createTask(task: WorkspaceTask): Promise<WorkspaceTask> {
    if (dbPool) {
      await dbPool.query(
        `INSERT INTO planora_tasks (
          id, task_key, title, description, project_id, sprint_id, owner_id,
          issue_type, story_points, rank, priority, status, due_date, created_at,
          started_at, completed_at, estimate_hours, labels, watchers, dependencies,
          status_history, activity_log, comments, attachments, checklist, import_batch_id
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,
          $18::jsonb,$19::jsonb,$20::jsonb,$21::jsonb,$22::jsonb,$23::jsonb,$24::jsonb,$25::jsonb,$26
        )`,
        [
          task.id, task.task_key, task.title, task.description, task.project_id,
          task.sprint_id ?? null, task.owner_id ?? null, task.issue_type, task.story_points ?? null,
          task.rank ?? 0, task.priority, task.status, task.due_date || '', task.created_at,
          task.started_at ?? null, task.completed_at ?? null, task.estimate_hours ?? null,
          JSON.stringify(task.labels || []), JSON.stringify(task.watchers || []),
          JSON.stringify(task.dependencies || []), JSON.stringify(task.status_history || []),
          JSON.stringify(task.activity_log || []), JSON.stringify(task.comments || []),
          JSON.stringify(task.attachments || []), JSON.stringify(task.checklist || []),
          task.import_batch_id ?? null,
        ],
      )
      return task
    }
    const data = await this.readJson()
    data.tasks.push(task)
    await this.writeJson(data)
    return task
  },
  async updateTask(id: string, patch: Partial<WorkspaceTask>): Promise<WorkspaceTask | undefined> {
    if (dbPool) {
      const current = (await this.tasks()).find(t => t.id === id)
      if (!current) return undefined
      const next: WorkspaceTask = { ...current, ...patch }
      await dbPool.query(
        `UPDATE planora_tasks SET
          title = $2, description = $3, project_id = $4, sprint_id = $5, owner_id = $6,
          issue_type = $7, story_points = $8, rank = $9, priority = $10, status = $11,
          due_date = $12, started_at = $13, completed_at = $14, estimate_hours = $15,
          labels = $16::jsonb, watchers = $17::jsonb, dependencies = $18::jsonb,
          status_history = $19::jsonb, activity_log = $20::jsonb, comments = $21::jsonb,
          attachments = $22::jsonb, checklist = $23::jsonb
         WHERE id = $1`,
        [
          id, next.title, next.description, next.project_id, next.sprint_id ?? null,
          next.owner_id ?? null, next.issue_type, next.story_points ?? null, next.rank ?? 0,
          next.priority, next.status, next.due_date || '', next.started_at ?? null,
          next.completed_at ?? null, next.estimate_hours ?? null,
          JSON.stringify(next.labels || []), JSON.stringify(next.watchers || []),
          JSON.stringify(next.dependencies || []), JSON.stringify(next.status_history || []),
          JSON.stringify(next.activity_log || []), JSON.stringify(next.comments || []),
          JSON.stringify(next.attachments || []), JSON.stringify(next.checklist || []),
        ],
      )
      return next
    }
    const data = await this.readJson()
    const index = data.tasks.findIndex(t => t.id === id)
    if (index < 0) return undefined
    data.tasks[index] = { ...data.tasks[index], ...patch }
    await this.writeJson(data)
    return data.tasks[index]
  },
  async deleteTask(id: string) {
    if (dbPool) {
      await dbPool.query('DELETE FROM planora_tasks WHERE id = $1', [id])
      return
    }
    const data = await this.readJson()
    data.tasks = data.tasks.filter(t => t.id !== id)
    await this.writeJson(data)
  },

  // Import Batches
  async batches(): Promise<WorkspaceBatch[]> {
    if (dbPool) {
      const { rows } = await dbPool.query('SELECT * FROM planora_batches ORDER BY created_at DESC')
      return rows.map(mapPgBatch)
    }
    return (await this.readJson()).batches
  },
  async createBatch(batch: WorkspaceBatch): Promise<WorkspaceBatch> {
    if (dbPool) {
      await dbPool.query(
        `INSERT INTO planora_batches (id, filename, uploader, created_at, success, failed, task_ids, rolled_back_by, rolled_back_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
        [batch.id, batch.filename, batch.uploader, batch.created_at, batch.success, batch.failed, JSON.stringify(batch.task_ids), batch.rolled_back_by || null, batch.rolled_back_at || null],
      )
      return batch
    }
    const data = await this.readJson()
    data.batches.unshift(batch)
    await this.writeJson(data)
    return batch
  },
  async rollbackBatch(id: string, actor: string): Promise<WorkspaceBatch | undefined> {
    const rolledBackAt = new Date().toISOString()
    if (dbPool) {
      const current = (await this.batches()).find(b => b.id === id)
      if (!current) return undefined
      await dbPool.query('DELETE FROM planora_tasks WHERE import_batch_id = $1', [id])
      await dbPool.query(
        'UPDATE planora_batches SET rolled_back_by = $2, rolled_back_at = $3 WHERE id = $1',
        [id, actor, rolledBackAt],
      )
      return { ...current, rolled_back_by: actor, rolled_back_at: rolledBackAt }
    }
    const data = await this.readJson()
    const index = data.batches.findIndex(b => b.id === id)
    if (index < 0) return undefined
    const batch = data.batches[index]
    data.tasks = data.tasks.filter(t => !batch.task_ids.includes(t.id) && t.import_batch_id !== id)
    data.batches[index] = { ...batch, rolled_back_by: actor, rolled_back_at: rolledBackAt }
    await this.writeJson(data)
    return data.batches[index]
  },
}

let initPromise: Promise<unknown> | null = null
const ensureInitialized = () => {
  if (!initPromise) {
    initPromise = Promise.all([userRepository.init(), workspaceRepository.init()]).catch(err => {
      initPromise = null
      throw err
    })
  }
  return initPromise
}

app.use(async (_req, _res, next) => {
  try {
    await ensureInitialized()
    next()
  } catch (err) {
    next(err)
  }
})

const publicUser = (user: AuthUser) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  password: '',
  is_active: user.is_active,
  must_change_password: user.must_change_password,
})

const strongPassword = (password: string) =>
  password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /\d/.test(password)

const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Token diperlukan.' })
  try {
    const payload = jwt.verify(token, resolvedJwtSecret) as { sub: string }
    const user = await userRepository.findById(payload.sub)
    if (!user || !user.is_active) return res.status(401).json({ error: 'Sesi tidak valid.' })
    req.user = user
    next()
  } catch {
    res.status(401).json({ error: 'Token tidak valid.' })
  }
}

const requireRole = (...roles: Role[]) => (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'Akses ditolak.' })
  next()
}

// Health & Auth
app.get('/api/health', (_req, res) => res.json({ ok: true, version: '2.0.0-scrum', storage: dbPool ? 'postgresql' : 'json' }))

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string }
  const user = email ? await userRepository.findByEmail(email.trim()) : undefined
  if (!user || !user.is_active || !password || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Email atau password salah, atau akun dinonaktifkan.' })
  }
  const token = jwt.sign({ role: user.role }, resolvedJwtSecret, { subject: user.id, expiresIn: '12h' })
  res.json({ token, user: publicUser(user) })
})

app.get('/api/auth/me', authenticate, (req: AuthRequest, res) => res.json({ user: publicUser(req.user!) }))

app.post('/api/auth/change-password', authenticate, async (req: AuthRequest, res) => {
  const password = String(req.body.password || '')
  if (!strongPassword(password)) return res.status(400).json({ error: 'Password minimal 8 karakter dengan huruf besar, kecil, dan angka.' })
  const updated = await userRepository.update(req.user!.id, {
    password_hash: await bcrypt.hash(password, 10),
    must_change_password: false,
  })
  res.json({ user: publicUser(updated!) })
})

// Bootstrap Workspace (single fast call for Agile collaboration)
app.get('/api/workspace', authenticate, async (_req, res) => {
  const [users, projects, sprints, tasks, batches] = await Promise.all([
    userRepository.findMany(),
    workspaceRepository.projects(),
    workspaceRepository.sprints(),
    workspaceRepository.tasks(),
    workspaceRepository.batches(),
  ])
  res.json({
    users: users.map(publicUser),
    projects,
    sprints,
    tasks,
    batches,
  })
})

app.get('/api/team', authenticate, async (_req, res) => {
  res.json({ users: (await userRepository.findMany()).map(publicUser) })
})

// User Management (Admin only)
app.get('/api/users', authenticate, requireRole('admin'), async (_req, res) => {
  res.json({ users: (await userRepository.findMany()).map(publicUser) })
})

app.post('/api/users', authenticate, requireRole('admin'), async (req: AuthRequest, res) => {
  const name = String(req.body.name || '').trim()
  const email = String(req.body.email || '').trim().toLowerCase()
  const role = req.body.role as Role
  const password = String(req.body.password || '')
  if (!name || !email || !role || !password || !VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Data pengguna tidak lengkap.' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Format email tidak valid.' })
  if (!strongPassword(password)) return res.status(400).json({ error: 'Password minimal 8 karakter dengan huruf besar, kecil, dan angka.' })
  if (await userRepository.findByEmail(email)) return res.status(409).json({ error: 'Email sudah digunakan.' })
  const user = await userRepository.create({
    id: `u${Date.now()}`,
    name,
    email,
    role,
    password_hash: await bcrypt.hash(password, 10),
    is_active: true,
    must_change_password: true,
  })
  res.status(201).json({ user: publicUser(user) })
})

app.patch('/api/users/:id', authenticate, requireRole('admin'), async (req: AuthRequest, res) => {
  const userId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const user = await userRepository.findById(userId)
  if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
  const role = req.body.role as Role | undefined
  const is_active = req.body.is_active as boolean | undefined
  const password = req.body.password ? String(req.body.password) : undefined
  if (role && !VALID_ROLES.includes(role)) return res.status(400).json({ error: 'Role tidak valid.' })
  if (is_active !== undefined && typeof is_active !== 'boolean') return res.status(400).json({ error: 'Status aktif tidak valid.' })
  if (password && !strongPassword(password)) return res.status(400).json({ error: 'Password minimal 8 karakter dengan huruf besar, kecil, dan angka.' })
  const removingOwnAdmin = req.user!.id === user.id && ((role !== undefined && role !== 'admin') || is_active === false)
  if (removingOwnAdmin) return res.status(400).json({ error: 'Admin tidak dapat menonaktifkan atau menurunkan akun sendiri.' })
  if (user.role === 'admin' && ((role !== undefined && role !== 'admin') || is_active === false)) {
    const activeAdmins = (await userRepository.findMany()).filter(u => u.role === 'admin' && u.is_active)
    if (activeAdmins.length <= 1) return res.status(400).json({ error: 'Minimal satu admin aktif harus tetap tersedia.' })
  }
  const updated = await userRepository.update(user.id, {
    ...(role ? { role } : {}),
    ...(is_active !== undefined ? { is_active } : {}),
    ...(password ? { password_hash: await bcrypt.hash(password, 10), must_change_password: true } : {}),
  })
  res.json({ user: publicUser(updated!) })
})

// Projects
app.get('/api/projects', authenticate, async (_req, res) => {
  res.json({ projects: await workspaceRepository.projects() })
})

app.post('/api/projects', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const name = String(req.body.name || '').trim()
  const key_prefix = String(req.body.key_prefix || '').trim().toUpperCase()
  if (!name || !key_prefix || key_prefix.length > 5) return res.status(400).json({ error: 'Nama dan key prefix proyek (maks 5 huruf) wajib diisi.' })
  const existing = (await workspaceRepository.projects()).find(p => p.key_prefix === key_prefix)
  if (existing) return res.status(409).json({ error: `Key prefix ${key_prefix} sudah digunakan.` })
  const project = await workspaceRepository.createProject({
    id: `p${Date.now()}`,
    name,
    key_prefix,
    description: String(req.body.description || '').trim(),
    color: String(req.body.color || '#6c5ce7'),
    wip_limits: req.body.wip_limits || { 'In Progress': 3, 'In Review': 2 },
    created_at: new Date().toISOString().slice(0, 10),
  })
  res.status(201).json({ project })
})

app.patch('/api/projects/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const key_prefix = req.body.key_prefix !== undefined ? String(req.body.key_prefix).trim().toUpperCase() : undefined
  if (key_prefix) {
    const conflict = (await workspaceRepository.projects()).find(p => p.id !== id && p.key_prefix === key_prefix)
    if (conflict) return res.status(409).json({ error: `Key prefix ${key_prefix} sudah digunakan.` })
  }
  const project = await workspaceRepository.updateProject(id, {
    ...(req.body.name !== undefined ? { name: String(req.body.name).trim() } : {}),
    ...(key_prefix !== undefined ? { key_prefix } : {}),
    ...(req.body.description !== undefined ? { description: String(req.body.description) } : {}),
    ...(req.body.color !== undefined ? { color: String(req.body.color) } : {}),
    ...(req.body.wip_limits !== undefined ? { wip_limits: req.body.wip_limits } : {}),
  })
  if (!project) return res.status(404).json({ error: 'Proyek tidak ditemukan.' })
  res.json({ project })
})

app.post('/api/projects/:id/duplicate', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const projects = await workspaceRepository.projects()
  const source = projects.find(p => p.id === id)
  if (!source) return res.status(404).json({ error: 'Proyek sumber tidak ditemukan.' })
  const name = String(req.body.name || `${source.name} (Copy)`).trim()
  const key_prefix = String(req.body.key_prefix || '').trim().toUpperCase()
  const resetStatuses = Boolean(req.body.reset_statuses ?? true)
  if (!name || !key_prefix || key_prefix.length > 5) return res.status(400).json({ error: 'Nama dan key prefix wajib diisi.' })
  if (projects.some(p => p.key_prefix === key_prefix)) return res.status(409).json({ error: `Key prefix ${key_prefix} sudah digunakan.` })

  const newProject = await workspaceRepository.createProject({
    id: `p${Date.now()}`,
    name,
    key_prefix,
    description: source.description,
    color: source.color,
    wip_limits: source.wip_limits,
    created_at: new Date().toISOString().slice(0, 10),
  })
  const sourceTasks = (await workspaceRepository.tasks()).filter(t => t.project_id === source.id)
  const duplicatedTasks: WorkspaceTask[] = []
  const now = new Date().toISOString()
  for (let i = 0; i < sourceTasks.length; i++) {
    const task = sourceTasks[i]
    const created = await workspaceRepository.createTask({
      ...task,
      id: `t${Date.now()}-${i}`,
      task_key: `${key_prefix}-${task.task_key.split('-').pop() || 101 + i}`,
      project_id: newProject.id,
      sprint_id: null,
      status: resetStatuses ? 'To Do' : task.status,
      status_history: resetStatuses ? [{ status: 'To Do', at: now }] : task.status_history,
      started_at: resetStatuses ? undefined : task.started_at,
      completed_at: resetStatuses ? undefined : task.completed_at,
      import_batch_id: undefined,
      created_at: now.slice(0, 10),
    })
    duplicatedTasks.push(created)
  }
  res.status(201).json({ project: newProject, tasks: duplicatedTasks })
})

app.delete('/api/projects/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const project = (await workspaceRepository.projects()).find(item => item.id === id)
  if (!project) return res.status(404).json({ error: 'Proyek tidak ditemukan.' })
  await workspaceRepository.deleteProject(id)
  res.status(204).send()
})

// Sprints (Scrum Lifecycle)
app.get('/api/sprints', authenticate, async (_req, res) => {
  res.json({ sprints: await workspaceRepository.sprints() })
})

app.post('/api/sprints', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const project_id = String(req.body.project_id || '')
  const name = String(req.body.name || '').trim()
  if (!project_id || !name) return res.status(400).json({ error: 'Proyek dan nama sprint wajib diisi.' })
  const sprint = await workspaceRepository.createSprint({
    id: `s${Date.now()}`,
    project_id,
    name,
    goal: String(req.body.goal || '').trim(),
    status: 'planned',
    start_date: String(req.body.start_date || ''),
    end_date: String(req.body.end_date || ''),
    retrospective_notes: '',
    created_at: new Date().toISOString().slice(0, 10),
  })
  res.status(201).json({ sprint })
})

app.patch('/api/sprints/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const updated = await workspaceRepository.updateSprint(id, {
    ...(req.body.name !== undefined ? { name: String(req.body.name).trim() } : {}),
    ...(req.body.goal !== undefined ? { goal: String(req.body.goal).trim() } : {}),
    ...(req.body.start_date !== undefined ? { start_date: String(req.body.start_date) } : {}),
    ...(req.body.end_date !== undefined ? { end_date: String(req.body.end_date) } : {}),
    ...(req.body.retrospective_notes !== undefined ? { retrospective_notes: String(req.body.retrospective_notes) } : {}),
  })
  if (!updated) return res.status(404).json({ error: 'Sprint tidak ditemukan.' })
  res.json({ sprint: updated })
})

app.post('/api/sprints/:id/start', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const sprints = await workspaceRepository.sprints()
  const sprint = sprints.find(s => s.id === id)
  if (!sprint) return res.status(404).json({ error: 'Sprint tidak ditemukan.' })
  if (sprint.status !== 'planned') return res.status(400).json({ error: 'Hanya sprint berstatus planned yang dapat dimulai.' })
  const activeInProject = sprints.find(s => s.project_id === sprint.project_id && s.status === 'active')
  if (activeInProject) {
    return res.status(400).json({ error: `Proyek ini masih memiliki sprint aktif (${activeInProject.name}). Selesaikan sprint tersebut terlebih dahulu.` })
  }
  const today = new Date().toISOString().slice(0, 10)
  const twoWeeks = new Date(Date.now() + 13 * 86400000).toISOString().slice(0, 10)
  const updated = await workspaceRepository.updateSprint(id, {
    status: 'active',
    start_date: req.body.start_date ? String(req.body.start_date) : (sprint.start_date || today),
    end_date: req.body.end_date ? String(req.body.end_date) : (sprint.end_date || twoWeeks),
    ...(req.body.goal !== undefined ? { goal: String(req.body.goal).trim() } : {}),
  })
  res.json({ sprint: updated })
})

app.post('/api/sprints/:id/complete', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const sprints = await workspaceRepository.sprints()
  const sprint = sprints.find(s => s.id === id)
  if (!sprint) return res.status(404).json({ error: 'Sprint tidak ditemukan.' })
  if (sprint.status !== 'active') return res.status(400).json({ error: 'Hanya sprint aktif yang dapat diselesaikan.' })

  const targetSprintId = req.body.target_sprint_id ? String(req.body.target_sprint_id) : null
  if (targetSprintId) {
    const target = sprints.find(s => s.id === targetSprintId && s.project_id === sprint.project_id && s.status === 'planned')
    if (!target) return res.status(400).json({ error: 'Sprint tujuan carry-over tidak valid.' })
  }

  const tasks = (await workspaceRepository.tasks()).filter(t => t.sprint_id === id && t.status !== 'Done')
  const movedTaskIds: string[] = []
  for (const task of tasks) {
    await workspaceRepository.updateTask(task.id, { sprint_id: targetSprintId })
    movedTaskIds.push(task.id)
  }

  const updated = await workspaceRepository.updateSprint(id, {
    status: 'completed',
    completed_at: new Date().toISOString().slice(0, 10),
    retrospective_notes: req.body.retrospective_notes !== undefined ? String(req.body.retrospective_notes) : sprint.retrospective_notes,
  })
  res.json({ sprint: updated, movedTaskIds, targetSprintId })
})

app.delete('/api/sprints/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const sprint = (await workspaceRepository.sprints()).find(s => s.id === id)
  if (!sprint) return res.status(404).json({ error: 'Sprint tidak ditemukan.' })
  await workspaceRepository.deleteSprint(id)
  res.status(204).send()
})

// Tasks (Agile RBAC: all team members can create tasks/bugs & self-assign)
app.get('/api/tasks', authenticate, async (_req, res) => {
  res.json({ tasks: await workspaceRepository.tasks() })
})

app.post('/api/tasks', authenticate, async (req: AuthRequest, res) => {
  const title = String(req.body.title || '').trim()
  const project_id = String(req.body.project_id || '')
  if (!title || !project_id) return res.status(400).json({ error: 'Judul dan project task wajib diisi.' })
  const project = (await workspaceRepository.projects()).find(p => p.id === project_id)
  if (!project) return res.status(404).json({ error: 'Proyek tidak ditemukan.' })

  const allTasks = await workspaceRepository.tasks()
  const projectTasks = allTasks.filter(t => t.project_id === project_id)
  const nextNumber = projectTasks.reduce((max, t) => Math.max(max, Number(t.task_key.split('-').pop()) || 0), 100) + 1
  const status: Status = VALID_STATUSES.includes(req.body.status) ? req.body.status : 'To Do'
  const createdAt = new Date().toISOString()
  const statusIndex = VALID_STATUSES.indexOf(status)
  const statusHistory = VALID_STATUSES.slice(0, statusIndex + 1).map(s => ({ status: s, at: createdAt }))

  const task = await workspaceRepository.createTask({
    id: `t${Date.now()}`,
    task_key: req.body.task_key ? String(req.body.task_key) : `${project.key_prefix}-${nextNumber}`,
    title,
    description: String(req.body.description || ''),
    project_id,
    sprint_id: req.body.sprint_id !== undefined ? (req.body.sprint_id || null) : null,
    owner_id: req.body.owner_id ? String(req.body.owner_id) : undefined,
    issue_type: VALID_ISSUE_TYPES.includes(req.body.issue_type) ? req.body.issue_type : 'Task',
    story_points: typeof req.body.story_points === 'number' ? req.body.story_points : undefined,
    rank: projectTasks.length,
    priority: VALID_PRIORITIES.includes(req.body.priority) ? req.body.priority : 'Medium',
    status,
    due_date: req.body.due_date ? String(req.body.due_date) : '',
    created_at: createdAt,
    started_at: statusIndex >= 1 ? createdAt : undefined,
    completed_at: status === 'Done' ? createdAt : undefined,
    estimate_hours: typeof req.body.estimate_hours === 'number' ? req.body.estimate_hours : undefined,
    labels: Array.isArray(req.body.labels) ? req.body.labels : [],
    watchers: Array.isArray(req.body.watchers) ? req.body.watchers : [],
    dependencies: Array.isArray(req.body.dependencies) ? req.body.dependencies : [],
    status_history: statusHistory,
    activity_log: [{
      id: `a${Date.now()}`,
      field: 'Task',
      from: 'Baru',
      to: status,
      actor: req.user!.name,
      at: createdAt,
    }],
    comments: [],
    attachments: [],
    checklist: [],
  })
  res.status(201).json({ task })
})

app.patch('/api/tasks/:id', authenticate, async (req: AuthRequest, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const task = (await workspaceRepository.tasks()).find(item => item.id === id)
  if (!task) return res.status(404).json({ error: 'Task tidak ditemukan.' })

  const isMember = req.user!.role === 'member'
  if (isMember) {
    // Agile member permissions: status, self-assign/unassign, checklist, comments, attachments, estimates, story points, rank, or editing own task details
    if (req.body.project_id !== undefined && req.body.project_id !== task.project_id) {
      return res.status(403).json({ error: 'Hanya admin/manager yang dapat memindahkan proyek task.' })
    }
    if (req.body.owner_id !== undefined && req.body.owner_id !== (task.owner_id || '')) {
      const targetOwner = req.body.owner_id || ''
      const canSelfAssign = targetOwner === req.user!.id && (!task.owner_id || task.owner_id === req.user!.id)
      const canUnassignSelf = targetOwner === '' && task.owner_id === req.user!.id
      if (!canSelfAssign && !canUnassignSelf) {
        return res.status(403).json({ error: 'Member hanya dapat mengambil (self-assign) atau melepas task miliknya sendiri.' })
      }
    }
  }

  const patch: Partial<WorkspaceTask> = {}
  if (req.body.title !== undefined) patch.title = String(req.body.title)
  if (req.body.description !== undefined) patch.description = String(req.body.description)
  if (req.body.project_id !== undefined) patch.project_id = String(req.body.project_id)
  if (req.body.sprint_id !== undefined) patch.sprint_id = req.body.sprint_id ? String(req.body.sprint_id) : null
  if (req.body.owner_id !== undefined) patch.owner_id = req.body.owner_id ? String(req.body.owner_id) : undefined
  if (req.body.issue_type !== undefined && VALID_ISSUE_TYPES.includes(req.body.issue_type)) patch.issue_type = req.body.issue_type
  if (req.body.story_points !== undefined) patch.story_points = req.body.story_points === null || req.body.story_points === '' ? undefined : Number(req.body.story_points)
  if (req.body.rank !== undefined) patch.rank = Number(req.body.rank)
  if (req.body.priority !== undefined && VALID_PRIORITIES.includes(req.body.priority)) patch.priority = req.body.priority
  if (req.body.status !== undefined && VALID_STATUSES.includes(req.body.status)) patch.status = req.body.status
  if (req.body.due_date !== undefined) patch.due_date = String(req.body.due_date)
  if (req.body.started_at !== undefined) patch.started_at = req.body.started_at || undefined
  if (req.body.completed_at !== undefined) patch.completed_at = req.body.completed_at || undefined
  if (req.body.estimate_hours !== undefined) patch.estimate_hours = req.body.estimate_hours === null || req.body.estimate_hours === '' ? undefined : Number(req.body.estimate_hours)
  if (Array.isArray(req.body.labels)) patch.labels = req.body.labels
  if (Array.isArray(req.body.watchers)) patch.watchers = req.body.watchers
  if (Array.isArray(req.body.dependencies)) patch.dependencies = req.body.dependencies
  if (Array.isArray(req.body.status_history)) patch.status_history = req.body.status_history
  if (Array.isArray(req.body.activity_log)) patch.activity_log = req.body.activity_log
  if (Array.isArray(req.body.comments)) patch.comments = req.body.comments
  if (Array.isArray(req.body.attachments)) patch.attachments = req.body.attachments
  if (Array.isArray(req.body.checklist)) patch.checklist = req.body.checklist

  const updated = await workspaceRepository.updateTask(id, patch)
  res.json({ task: updated })
})

app.post('/api/tasks/bulk', authenticate, requireRole('admin', 'manager'), async (req: AuthRequest, res) => {
  const { task_ids, updates } = req.body as { task_ids?: string[]; updates?: Record<string, Partial<WorkspaceTask>> }
  if (!Array.isArray(task_ids) || !updates) return res.status(400).json({ error: 'Payload bulk update tidak valid.' })
  const updatedTasks: WorkspaceTask[] = []
  for (const id of task_ids) {
    const patch = updates[id]
    if (!patch) continue
    const updated = await workspaceRepository.updateTask(id, patch)
    if (updated) updatedTasks.push(updated)
  }
  res.json({ tasks: updatedTasks })
})

app.post('/api/tasks/reorder', authenticate, async (req, res) => {
  const { items } = req.body as { items?: Array<{ id: string; rank: number; sprint_id?: string | null; status?: Status }> }
  if (!Array.isArray(items)) return res.status(400).json({ error: 'Daftar reorder tidak valid.' })
  const updatedTasks: WorkspaceTask[] = []
  for (const item of items) {
    const patch: Partial<WorkspaceTask> = { rank: Number(item.rank) }
    if (item.sprint_id !== undefined) patch.sprint_id = item.sprint_id
    if (item.status !== undefined && VALID_STATUSES.includes(item.status)) patch.status = item.status
    const updated = await workspaceRepository.updateTask(item.id, patch)
    if (updated) updatedTasks.push(updated)
  }
  res.json({ tasks: updatedTasks })
})

app.delete('/api/tasks/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const task = (await workspaceRepository.tasks()).find(item => item.id === id)
  if (!task) return res.status(404).json({ error: 'Task tidak ditemukan.' })
  await workspaceRepository.deleteTask(id)
  res.status(204).send()
})

// Bulk Import & Rollback
app.get('/api/batches', authenticate, async (_req, res) => {
  res.json({ batches: await workspaceRepository.batches() })
})

app.post('/api/batches/import', authenticate, requireRole('admin', 'manager'), async (req: AuthRequest, res) => {
  const { projects: newProjects = [], tasks: newTasks = [], batch } = req.body as {
    projects?: WorkspaceProject[]
    tasks?: WorkspaceTask[]
    batch?: WorkspaceBatch
  }
  if (!batch) return res.status(400).json({ error: 'Metadata batch wajib diisi.' })
  const createdProjects: WorkspaceProject[] = []
  const existingProjects = await workspaceRepository.projects()
  for (const project of newProjects) {
    if (!existingProjects.some(p => p.id === project.id || p.key_prefix === project.key_prefix)) {
      createdProjects.push(await workspaceRepository.createProject(project))
    }
  }
  const createdBatch = await workspaceRepository.createBatch({
    ...batch,
    uploader: req.user!.name,
  })
  const createdTasks: WorkspaceTask[] = []
  for (const task of newTasks) {
    createdTasks.push(await workspaceRepository.createTask({
      ...task,
      issue_type: VALID_ISSUE_TYPES.includes(task.issue_type) ? task.issue_type : 'Task',
      rank: task.rank ?? 0,
      import_batch_id: createdBatch.id,
    }))
  }
  res.status(201).json({ projects: createdProjects, tasks: createdTasks, batch: createdBatch })
})

app.post('/api/batches/:id/rollback', authenticate, requireRole('admin', 'manager'), async (req: AuthRequest, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
  const batch = await workspaceRepository.rollbackBatch(id, req.user!.name)
  if (!batch) return res.status(404).json({ error: 'Batch tidak ditemukan.' })
  res.json({ batch })
})

app.use((_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }))

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Planora API error:', err)
  res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' })
})

if (!process.env.VERCEL) {
  ensureInitialized().then(() => {
    const port = Number(process.env.PORT || 4000)
    app.listen(port, () => console.log(`Planora v2 Scrum API running on http://localhost:${port} (${dbPool ? 'postgresql' : 'json'})`))
  }).catch(error => {
    console.error('Gagal menginisialisasi database:', error)
    process.exit(1)
  })
}

export default app
