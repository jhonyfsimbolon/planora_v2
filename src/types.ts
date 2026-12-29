export type Role = 'admin' | 'manager' | 'member'
export type Status = 'To Do' | 'In Progress' | 'In Review' | 'Done'
export type Priority = 'Low' | 'Medium' | 'High' | 'Critical'
export type IssueType = 'Epic' | 'Story' | 'Task' | 'Bug' | 'Spike'
export type SprintStatus = 'planned' | 'active' | 'completed'
export type Page = 'dashboard' | 'projects' | 'import' | 'reports' | 'users'

export interface WipLimits {
  'In Progress'?: number
  'In Review'?: number
}

export interface User {
  id: string
  name: string
  email: string
  role: Role
  password: string
  is_active: boolean
  must_change_password: boolean
}

export interface Project {
  id: string
  name: string
  key_prefix: string
  description: string
  color: string
  wip_limits?: WipLimits
  created_at: string
}

export interface Sprint {
  id: string
  project_id: string
  name: string
  goal: string
  status: SprintStatus
  start_date: string
  end_date: string
  retrospective_notes: string
  completed_at?: string
  created_at: string
}

export interface StatusEvent {
  status: Status
  at: string
}

export interface TaskComment {
  id: string
  author_id: string
  author_name: string
  text: string
  created_at: string
}

export interface TaskAttachment {
  id: string
  name: string
  type: string
  size: number
  data_url: string
  uploaded_by: string
  created_at: string
}

export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface ActivityEvent {
  id: string
  field: string
  from: string
  to: string
  actor: string
  at: string
}

export interface Task {
  id: string
  task_key: string
  title: string
  description: string
  project_id: string
  sprint_id?: string | null
  owner_id?: string
  issue_type: IssueType
  story_points?: number
  rank: number
  priority: Priority
  status: Status
  due_date: string
  created_at: string
  started_at?: string
  completed_at?: string
  estimate_hours?: number
  labels?: string[]
  watchers?: string[]
  dependencies?: string[]
  status_history?: StatusEvent[]
  activity_log?: ActivityEvent[]
  comments?: TaskComment[]
  attachments?: TaskAttachment[]
  checklist?: ChecklistItem[]
  import_batch_id?: string
}

export interface ImportBatch {
  id: string
  filename: string
  uploader: string
  created_at: string
  success: number
  failed: number
  task_ids: string[]
  rolled_back_by?: string
  rolled_back_at?: string
}

export interface SavedView {
  id: string
  name: string
  page: 'projects' | 'reports'
  projectId?: string
  sprintId?: string
  query?: string
  boardView?: 'dashboard' | 'board' | 'backlog' | 'list' | 'manage'
  owner?: string
  priority?: string
  status?: string
  fromDate?: string
  toDate?: string
  batch?: string
}

export interface Toast {
  id: number
  text: string
  kind: 'success' | 'error'
}
