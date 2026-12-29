import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AreaChart, Area, BarChart, Bar, CartesianGrid, Cell, Legend, PieChart, Pie,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  AlertCircle, AlertTriangle, BarChart3, Bell, CalendarDays, CheckCircle2, ChevronDown,
  ClipboardList, Cloud, CloudOff, Copy, Download, FileSpreadsheet, Flag, FolderKanban,
  Layers, LayoutDashboard, List, LogOut, Menu, Moon, Plus, Printer, RefreshCw, RotateCcw,
  Search, Settings, ShieldCheck, Sparkles, Sun, Upload, UserPlus, UserRound, Users, X,
} from 'lucide-react'
import {
  DndContext, PointerSensor, closestCorners, useSensor, useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import * as XLSX from '@e965/xlsx'
import Papa from 'papaparse'
import { normalizeDate, normalizePriority, normalizeStatus, validDate } from './import-utils'
import { localDateKey } from './date-utils'
import {
  STORY_POINT_OPTIONS,
  buildVelocityData,
  checkWipExceeded,
  computeFlowMetrics,
  getTaskBlockers,
  isTaskBlocked,
  sprintDaysRemaining,
  taskPoints,
} from './scrum-utils'
import { apiRequest, getApiBaseUrl, hasApiToken } from './api'
import { AgileMetricsPanel } from './components/AgileMetricsPanel'
import { BacklogView } from './components/BacklogView'
import { CompleteSprintModal, ProjectModal, SprintModal, TaskModal } from './components/ScrumModals'
import type {
  ActivityEvent,
  ImportBatch,
  IssueType,
  Page,
  Priority,
  Project,
  Role,
  SavedView,
  Sprint,
  Status,
  Task,
  TaskAttachment,
  Toast,
  User,
  WipLimits,
} from './types'
import './App.css'

const seedUsers: User[] = [
  { id: 'u1', name: 'Nadia Admin', email: 'admin@planora.local', role: 'admin', password: 'Admin123!', is_active: true, must_change_password: false },
  { id: 'u2', name: 'Rafi Manager', email: 'manager@planora.local', role: 'manager', password: 'Manager123!', is_active: true, must_change_password: false },
  { id: 'u3', name: 'Dina Member', email: 'member@planora.local', role: 'member', password: 'Member123!', is_active: true, must_change_password: false },
]
const seedProjects: Project[] = [
  { id: 'p1', name: 'Website Redesign', key_prefix: 'WEB', description: 'Pembaruan pengalaman website dan sistem desain utama.', color: '#6c5ce7', wip_limits: { 'In Progress': 3, 'In Review': 2 }, created_at: '2026-12-01' },
  { id: 'p2', name: 'Mobile App', key_prefix: 'APP', description: 'Pengembangan aplikasi mobile lintas platform.', color: '#00b894', wip_limits: { 'In Progress': 3, 'In Review': 2 }, created_at: '2026-12-05' },
]
const seedSprints: Sprint[] = [
  { id: 's1', project_id: 'p1', name: 'Sprint 1 — Foundation', goal: 'Menyelesaikan pondasi sistem desain.', status: 'completed', start_date: '2026-12-08', end_date: '2026-12-21', retrospective_notes: 'Velocity stabil, pisahkan story besar sebelum planning.', completed_at: '2026-12-21', created_at: '2026-12-07' },
  { id: 's2', project_id: 'p1', name: 'Sprint 2 — Onboarding & Nav', goal: 'Rilis alur onboarding baru dan navigasi utama.', status: 'active', start_date: '2026-12-22', end_date: '2027-01-04', retrospective_notes: '', created_at: '2026-12-21' },
  { id: 's3', project_id: 'p1', name: 'Sprint 3 — Performance', goal: 'Optimasi Core Web Vitals.', status: 'planned', start_date: '2027-01-05', end_date: '2027-01-18', retrospective_notes: '', created_at: '2026-12-24' },
]
const seedTasks: Task[] = [
  { id: 't1', task_key: 'WEB-101', title: 'Audit pengalaman onboarding', description: 'Tinjau alur pertama pengguna dan catat friction utama.', project_id: 'p1', sprint_id: 's2', owner_id: 'u2', issue_type: 'Story', story_points: 5, rank: 0, priority: 'High', status: 'In Progress', due_date: '2026-12-31', created_at: '2026-12-20', started_at: '2026-12-21', status_history: [{ status: 'To Do', at: '2026-12-20' }, { status: 'In Progress', at: '2026-12-21' }] },
  { id: 't2', task_key: 'WEB-102', title: 'Siapkan sistem desain', description: 'Konsolidasi warna, spacing, dan komponen inti.', project_id: 'p1', sprint_id: 's2', owner_id: 'u3', issue_type: 'Story', story_points: 3, rank: 1, priority: 'Medium', status: 'In Review', due_date: '2027-01-04', created_at: '2026-12-21', started_at: '2026-12-22', status_history: [{ status: 'To Do', at: '2026-12-21' }, { status: 'In Progress', at: '2026-12-22' }, { status: 'In Review', at: '2026-12-24' }] },
  { id: 't3', task_key: 'WEB-103', title: 'Fix menu mobile di iOS Safari', description: 'Tangani bug drawer terpotong.', project_id: 'p1', sprint_id: 's2', owner_id: undefined, issue_type: 'Bug', story_points: 2, rank: 2, priority: 'Critical', status: 'To Do', due_date: '2026-12-29', created_at: '2026-12-22', dependencies: ['t2'], status_history: [{ status: 'To Do', at: '2026-12-22' }] },
  { id: 't4', task_key: 'WEB-104', title: 'Riset dukungan multi-bahasa', description: 'Evaluasi library i18n ringan.', project_id: 'p1', sprint_id: null, owner_id: undefined, issue_type: 'Spike', story_points: 3, rank: 0, priority: 'Low', status: 'To Do', due_date: '2027-01-15', created_at: '2026-12-23', status_history: [{ status: 'To Do', at: '2026-12-23' }] },
]

const statusList: Status[] = ['To Do', 'In Progress', 'In Review', 'Done']
const priorityList: Priority[] = ['Low', 'Medium', 'High', 'Critical']
const issueTypes: IssueType[] = ['Epic', 'Story', 'Task', 'Bug', 'Spike']
const colorMap: Record<Status, string> = { 'To Do': '#64748b', 'In Progress': '#5b5bd6', 'In Review': '#f59e0b', Done: '#10b981' }
const priorityColor: Record<Priority, string> = { Low: '#64748b', Medium: '#3b82f6', High: '#f59e0b', Critical: '#ef4444' }
const todayAtLoad = new Date()
todayAtLoad.setHours(0, 0, 0, 0)
const todayISO = localDateKey(todayAtLoad)

function buildCompletionTrend(tasks: Task[]) {
  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(todayAtLoad)
    date.setDate(date.getDate() - (13 - index))
    const day = localDateKey(date)
    const completedOnDay = (task: Task) => {
      if (task.completed_at && localDateKey(task.completed_at) === day) return true
      return (task.status_history || []).some(event => event.status === 'Done' && localDateKey(event.at) === day)
    }
    return {
      day: date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
      created: tasks.filter(task => localDateKey(task.created_at) === day).length,
      completed: tasks.filter(completedOnDay).length,
    }
  })
}

function changeTaskStatus(task: Task, status: Status, at = new Date().toISOString(), actor = 'System'): Task {
  if (task.status === status) return task
  const history = task.status_history || [{ status: 'To Do', at: task.created_at }]
  const targetIndex = statusList.indexOf(status)
  const truncated = history.filter(event => statusList.indexOf(event.status) <= targetIndex)
  const existing = truncated.find(event => event.status === status)
  const nextHistory = existing
    ? truncated.map(event => event.status === status ? { status, at } : event)
    : [...truncated, { status, at }]
  const activity: ActivityEvent = {
    id: `a${Date.now()}`,
    field: 'status',
    from: task.status,
    to: status,
    actor,
    at,
  }
  return {
    ...task,
    status,
    status_history: nextHistory,
    started_at: targetIndex >= 1 ? (task.started_at || at) : undefined,
    completed_at: status === 'Done' ? at : undefined,
    activity_log: [...(task.activity_log || []), activity],
  }
}

function buildTaskActivityLog(task: Task, draft: Task, actor: string, projects: Project[], sprints: Sprint[], users: User[]) {
  const projectName = (id: string) => projects.find(p => p.id === id)?.name || '—'
  const sprintName = (id?: string | null) => id ? (sprints.find(s => s.id === id)?.name || 'Sprint') : 'Backlog'
  const ownerName = (id?: string) => users.find(u => u.id === id)?.name || 'Unassigned'
  const fields: Array<{ field: string; from: string; to: string }> = [
    { field: 'Judul', from: task.title, to: draft.title },
    { field: 'Deskripsi', from: task.description, to: draft.description },
    { field: 'Tipe', from: task.issue_type, to: draft.issue_type },
    { field: 'Story Points', from: String(task.story_points ?? '—'), to: String(draft.story_points ?? '—') },
    { field: 'Sprint', from: sprintName(task.sprint_id), to: sprintName(draft.sprint_id) },
    { field: 'Project', from: projectName(task.project_id), to: projectName(draft.project_id) },
    { field: 'Owner', from: ownerName(task.owner_id), to: ownerName(draft.owner_id) },
    { field: 'Priority', from: task.priority, to: draft.priority },
    { field: 'Due date', from: task.due_date, to: draft.due_date },
  ]
  const at = new Date().toISOString()
  return fields.filter(item => item.from !== item.to).map(item => ({
    id: `a${Date.now()}-${item.field}`,
    field: item.field,
    from: item.from,
    to: item.to,
    actor,
    at,
  }))
}

function readStore<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || '') as T } catch { return fallback }
}

function canAccessPage(role: Role, page: Page) {
  if (role === 'admin') return true
  if (role === 'manager') return page !== 'users'
  return page === 'dashboard' || page === 'projects'
}

function App() {
  const [users, setUsers] = useState<User[]>(() => readStore('planora-v2-users', seedUsers))
  const [projects, setProjects] = useState<Project[]>(() => readStore('planora-v2-projects', seedProjects))
  const [sprints, setSprints] = useState<Sprint[]>(() => readStore('planora-v2-sprints', seedSprints))
  const [tasks, setTasks] = useState<Task[]>(() => readStore('planora-v2-tasks', seedTasks))
  const [batches, setBatches] = useState<ImportBatch[]>(() => readStore('planora-v2-batches', []))
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => readStore('planora-v2-saved-views', []))
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    if (!import.meta.env.DEV && !localStorage.getItem('planora-token')) return null
    return readStore<User | null>('planora-current', null)
  })
  const [syncState, setSyncState] = useState<'synced' | 'syncing' | 'offline'>('offline')
  const [page, setPage] = useState<Page>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [drawerTask, setDrawerTask] = useState<Task | null>(null)
  const [passwordModal, setPasswordModal] = useState(false)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [dismissedNotifications, setDismissedNotifications] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [targetProjectId, setTargetProjectId] = useState('')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('planora-theme') === 'dark' ? 'dark' : 'light')

  const activePage = currentUser && canAccessPage(currentUser.role, page) ? page : 'dashboard'
  const activeTasks = useMemo(() => tasks.filter(t => projects.some(p => p.id === t.project_id)), [tasks, projects])
  const activeBatches = useMemo(() => batches.map(batch => {
    const task_ids = batch.task_ids.filter(id => activeTasks.some(t => t.id === id))
    return task_ids.length === batch.task_ids.length && task_ids.length === batch.success
      ? batch
      : { ...batch, task_ids, success: task_ids.length }
  }), [batches, activeTasks])

  const notify = useCallback((text: string, kind: 'success' | 'error' = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    setToasts(v => [...v, { id, text, kind }])
    setTimeout(() => setToasts(v => v.filter(t => t.id !== id)), 3400)
  }, [])

  const syncWorkspaceFromApi = useCallback(async (silent = false) => {
    if (!hasApiToken()) {
      setSyncState('offline')
      return
    }
    setSyncState('syncing')
    try {
      const data = await apiRequest<{
        users: User[]
        projects: Project[]
        sprints: Sprint[]
        tasks: Task[]
        batches: ImportBatch[]
      }>('/api/workspace')
      setUsers(data.users)
      setProjects(data.projects)
      setSprints(data.sprints)
      setTasks(data.tasks)
      setBatches(data.batches)
      setSyncState('synced')
      if (!silent) notify('Workspace tersinkron dengan server')
    } catch (error) {
      setSyncState('offline')
      if (!silent && error instanceof Error) notify(error.message, 'error')
    }
  }, [notify])

  useEffect(() => {
    if (!currentUser || !hasApiToken()) return
    let active = true
    void apiRequest<{
      users: User[]
      projects: Project[]
      sprints: Sprint[]
      tasks: Task[]
      batches: ImportBatch[]
    }>('/api/workspace')
      .then(data => {
        if (!active) return
        setUsers(data.users)
        setProjects(data.projects)
        setSprints(data.sprints)
        setTasks(data.tasks)
        setBatches(data.batches)
        setSyncState('synced')
      })
      .catch(() => {
        if (active) setSyncState('offline')
      })
    return () => { active = false }
  }, [currentUser])

  const reminderItems = useMemo(() => {
    if (!currentUser) return []
    const today = todayAtLoad
    return activeTasks
      .filter(task => task.status !== 'Done' && (currentUser.role !== 'member' || task.owner_id === currentUser.id))
      .map(task => {
        if (!task.due_date) return null
        const due = new Date(`${task.due_date}T00:00:00`)
        const days = Math.ceil((due.getTime() - today.getTime()) / 86400000)
        if (days > 3) return null
        return {
          id: task.id,
          task,
          kind: days < 0 ? 'overdue' : 'soon',
          text: days < 0 ? `${Math.abs(days)} hari lewat jatuh tempo` : days === 0 ? 'Jatuh tempo hari ini' : `Jatuh tempo ${days} hari lagi`,
        }
      })
      .filter((item): item is NonNullable<typeof item> => !!item && !dismissedNotifications.includes(item.id))
  }, [activeTasks, currentUser, dismissedNotifications])

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return []
    const projectResults = projects
      .filter(p => `${p.name} ${p.key_prefix} ${p.description}`.toLowerCase().includes(query))
      .map(p => ({ kind: 'project' as const, id: p.id, label: p.name, detail: `${p.key_prefix} · Project` }))
    const taskResults = activeTasks
      .filter(t => `${t.task_key} ${t.title} ${t.description} ${t.issue_type}`.toLowerCase().includes(query))
      .map(t => ({ kind: 'task' as const, id: t.id, label: t.title, detail: `${t.task_key} · ${t.issue_type}` }))
    const userResults = currentUser?.role === 'admin'
      ? users.filter(u => `${u.name} ${u.email}`.toLowerCase().includes(query)).map(u => ({ kind: 'user' as const, id: u.id, label: u.name, detail: `${u.email} · ${u.role}` }))
      : []
    return [...projectResults, ...taskResults, ...userResults].slice(0, 10)
  }, [searchQuery, projects, activeTasks, users, currentUser])

  useEffect(() => { localStorage.setItem('planora-v2-users', JSON.stringify(users)) }, [users])
  useEffect(() => { localStorage.setItem('planora-v2-projects', JSON.stringify(projects)) }, [projects])
  useEffect(() => { localStorage.setItem('planora-v2-sprints', JSON.stringify(sprints)) }, [sprints])
  useEffect(() => { localStorage.setItem('planora-v2-tasks', JSON.stringify(activeTasks)) }, [activeTasks])
  useEffect(() => { localStorage.setItem('planora-v2-batches', JSON.stringify(activeBatches)) }, [activeBatches])
  useEffect(() => { localStorage.setItem('planora-v2-saved-views', JSON.stringify(savedViews)) }, [savedViews])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('planora-theme', theme)
  }, [theme])
  useEffect(() => { localStorage.setItem('planora-current', JSON.stringify(currentUser)) }, [currentUser])

  useEffect(() => {
    const handleSessionExpired = () => {
      setCurrentUser(null)
      setSyncState('offline')
      notify('Sesi login berakhir. Silakan login ulang.', 'error')
    }
    window.addEventListener('planora-session-expired', handleSessionExpired)
    return () => window.removeEventListener('planora-session-expired', handleSessionExpired)
  }, [notify])

  const logout = () => {
    setCurrentUser(null)
    localStorage.removeItem('planora-token')
    setSyncState('offline')
    setPage('dashboard')
    notify('Anda telah keluar')
  }

  const login = async (email: string, password: string) => {
    try {
      const apiUrl = getApiBaseUrl()
      const response = await fetch(`${apiUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      if (response.ok) {
        const data = await response.json() as { token: string; user: User }
        localStorage.setItem('planora-token', data.token)
        setCurrentUser(data.user)
        if (data.user.must_change_password) setPasswordModal(true)
        else notify(`Selamat datang, ${data.user.name}`)
        return
      }
      const error = await response.json() as { error?: string }
      notify(error.error || 'Login API gagal.', 'error')
      return
    } catch {
      if (!import.meta.env.DEV) {
        notify('API tidak tersedia. Pastikan server Planora berjalan.', 'error')
        return
      }
      const user = users.find(u => u.email.toLowerCase() === email.toLowerCase())
      if (!user || user.password !== password || !user.is_active) {
        notify('Email atau password salah, atau akun dinonaktifkan.', 'error')
        return
      }
      setCurrentUser(user)
      setSyncState('offline')
      if (user.must_change_password) setPasswordModal(true)
      else notify(`Selamat datang, ${user.name} (mode lokal)`)
    }
  }

  if (!currentUser) return <LoginPage login={login} />

  const nav: { id: Page; label: string; icon: typeof LayoutDashboard; admin?: boolean }[] = [
    { id: 'dashboard', label: 'Dashboard Agile', icon: LayoutDashboard },
    { id: 'projects', label: 'Scrum & Board', icon: FolderKanban },
    { id: 'import', label: 'Bulk Import', icon: Upload },
    { id: 'reports', label: 'Reports & Velocity', icon: BarChart3 },
    { id: 'users', label: 'Manajemen Pengguna', icon: Users, admin: true },
  ]

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="mobile-overlay" aria-label="Tutup menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Sparkles size={19} /></div>
          <div>
            <span>Planora</span>
            <small className="brand-tag">v2 Scrum</small>
          </div>
        </div>
        <nav>
          <span className="nav-label">AGILE WORKSPACE</span>
          {nav.filter(n => canAccessPage(currentUser.role, n.id)).map(item => (
            <button key={item.id} className={activePage === item.id ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(item.id); setSidebarOpen(false) }}>
              <item.icon size={18} /><span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="workspace-card">
            <div className="avatar">{currentUser.name.slice(0, 1)}</div>
            <div><b>{currentUser.name}</b><small>{currentUser.role}</small></div>
          </div>
          <button className="nav-item logout" onClick={logout}><LogOut size={18} />Logout</button>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <div className="topbar-search">
            <Search size={17} />
            <input value={searchQuery} onFocus={() => setSearchOpen(true)} onChange={e => { setSearchQuery(e.target.value); setSearchOpen(true) }} placeholder="Cari story, bug, proyek, atau anggota..." />
            {searchOpen && searchQuery && (
              <div className="global-search-results">
                {searchResults.length ? searchResults.map(result => (
                  <button key={`${result.kind}-${result.id}`} onMouseDown={e => e.preventDefault()} onClick={() => {
                    if (result.kind === 'task') {
                      const task = activeTasks.find(t => t.id === result.id)
                      if (task) setDrawerTask(task)
                      setPage('projects')
                    } else if (result.kind === 'project') {
                      setTargetProjectId(result.id)
                      setPage('projects')
                    } else if (result.kind === 'user') {
                      setPage('users')
                    }
                    setSearchOpen(false)
                    setSearchQuery('')
                  }}>
                    <span className={`search-kind ${result.kind}`}>{result.kind === 'task' ? <ClipboardList size={14} /> : result.kind === 'project' ? <FolderKanban size={14} /> : <UserRound size={14} />}</span>
                    <span><b>{result.label}</b><small>{result.detail}</small></span>
                  </button>
                )) : <div className="search-empty">Tidak ada hasil untuk &ldquo;{searchQuery}&rdquo;.</div>}
              </div>
            )}
          </div>
          <div className="topbar-actions">
            <button
              className={`sync-pill ${syncState}`}
              title="Klik untuk sinkron ulang data dari server"
              onClick={() => void syncWorkspaceFromApi(false)}
            >
              {syncState === 'offline' ? <CloudOff size={14} /> : syncState === 'syncing' ? <RefreshCw size={14} className="spin" /> : <Cloud size={14} />}
              <span>{syncState === 'synced' ? 'API Synced' : syncState === 'syncing' ? 'Syncing…' : 'Local Mode'}</span>
            </button>
            <button className="icon-button notification-button" onClick={() => setNotificationOpen(v => !v)}><Bell size={19} />{reminderItems.length > 0 && <span>{reminderItems.length}</span>}</button>
            <button className="icon-button" aria-label={theme === 'light' ? 'Aktifkan dark mode' : 'Aktifkan light mode'} onClick={() => setTheme(v => v === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}</button>
            <button className="icon-button" title="Ubah Password" onClick={() => setPasswordModal(true)}><Settings size={19} /></button>
            <div className="avatar small">{currentUser.name.slice(0, 1)}</div>
            {notificationOpen && (
              <div className="notification-panel">
                <div className="notification-head"><b>Reminder Task</b><span>{reminderItems.length} aktif</span></div>
                {reminderItems.length ? reminderItems.map(item => (
                  <div className={`notification-item ${item.kind}`} key={item.id}>
                    <div><b>{item.task.task_key}</b><span>{item.task.title}</span><small>{item.text}</small></div>
                    <button onClick={() => setDismissedNotifications(v => [...v, item.id])}><X size={14} /></button>
                  </div>
                )) : <div className="notification-empty"><CheckCircle2 size={28} /><p>Tidak ada reminder aktif.</p></div>}
              </div>
            )}
          </div>
        </header>
        <div className="content">
          {activePage === 'dashboard' && <Dashboard tasks={activeTasks} projects={projects} sprints={sprints} users={users} />}
          {activePage === 'projects' && (
            <ProjectsPage
              key={targetProjectId}
              initialProjectId={targetProjectId}
              tasks={activeTasks}
              setTasks={setTasks}
              projects={projects}
              setProjects={setProjects}
              sprints={sprints}
              setSprints={setSprints}
              setBatches={setBatches}
              users={users}
              savedViews={savedViews}
              setSavedViews={setSavedViews}
              onTaskClick={setDrawerTask}
              notify={notify}
              currentUser={currentUser}
            />
          )}
          {activePage === 'import' && (
            <ImportPage
              tasks={activeTasks}
              setTasks={setTasks}
              projects={projects}
              setProjects={setProjects}
              users={users}
              batches={activeBatches}
              setBatches={setBatches}
              currentUser={currentUser}
              notify={notify}
            />
          )}
          {activePage === 'reports' && (
            <ReportsPage
              tasks={activeTasks}
              projects={projects}
              sprints={sprints}
              users={users}
              batches={activeBatches}
              savedViews={savedViews}
              setSavedViews={setSavedViews}
            />
          )}
          {activePage === 'users' && currentUser.role === 'admin' && (
            <UsersPage users={users} setUsers={setUsers} currentUser={currentUser} notify={notify} />
          )}
        </div>
      </main>
      {drawerTask && (
        <TaskDrawer
          task={drawerTask}
          tasks={activeTasks}
          setTasks={setTasks}
          projects={projects}
          sprints={sprints}
          users={users}
          currentUser={currentUser}
          onClose={() => setDrawerTask(null)}
          notify={notify}
        />
      )}
      {passwordModal && (
        <PasswordModal
          user={currentUser}
          setUsers={setUsers}
          setCurrentUser={setCurrentUser}
          onClose={() => setPasswordModal(false)}
          notify={notify}
        />
      )}
      <div className="toast-stack">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}

function LoginPage({ login }: { login: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState('admin@planora.local')
  const [password, setPassword] = useState('Admin123!')
  return (
    <div className="login-page">
      <div className="login-art">
        <div className="login-orb one" /><div className="login-orb two" />
        <div className="login-copy">
          <div className="brand light"><div className="brand-mark"><Sparkles size={19} /></div><span>Planora v2</span></div>
          <h1>Delivery tim Agile jadi lebih <em>terukur.</em></h1>
          <p>Sprint Planning, Product Backlog, Active Sprint Board, Burndown, dan Velocity dalam satu workspace kolaboratif.</p>
        </div>
      </div>
      <div className="login-form-wrap">
        <form className="login-form" onSubmit={e => { e.preventDefault(); void login(email, password) }}>
          <div className="login-mobile-brand brand"><div className="brand-mark"><Sparkles size={19} /></div><span>Planora v2</span></div>
          <h2>Masuk ke Planora v2</h2>
          <p>Gunakan akun yang telah disediakan administrator.</p>
          <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
          <button className="primary wide" type="submit">Masuk ke workspace</button>
          <div className="demo-accounts">
            <b>Akun demo</b>
            <span>Admin: admin@planora.local / Admin123!</span>
            <span>Manager (PO/SM): manager@planora.local / Manager123!</span>
            <span>Member (Dev/QA): member@planora.local / Member123!</span>
          </div>
        </form>
      </div>
    </div>
  )
}

function PageHead({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function Dashboard({ tasks, projects, sprints, users }: { tasks: Task[]; projects: Project[]; sprints: Sprint[]; users: User[] }) {
  const [projectFilter, setProjectFilter] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  const filtered = tasks.filter(t =>
    (projectFilter === 'all' || t.project_id === projectFilter) &&
    (!fromDate || (t.due_date && t.due_date >= fromDate)) &&
    (!toDate || (t.due_date && t.due_date <= toDate)),
  )
  const filteredSprints = sprints.filter(s => projectFilter === 'all' || s.project_id === projectFilter)

  const done = filtered.filter(t => t.status === 'Done').length
  const overdue = filtered.filter(t => t.status !== 'Done' && t.due_date && t.due_date < todayISO).length
  const critical = filtered.filter(t => t.priority === 'Critical' && t.status !== 'Done').length
  const statusData = statusList.map(s => ({ name: s, value: filtered.filter(t => t.status === s).length }))
  const priorityData = priorityList.map(p => ({ name: p, value: filtered.filter(t => t.priority === p).length }))
  const workload = users.filter(u => u.role !== 'admin' && u.is_active).map(u => {
    const own = filtered.filter(t => t.owner_id === u.id)
    return { name: u.name.split(' ')[0], ...Object.fromEntries(statusList.map(s => [s, own.filter(t => t.status === s).length])) }
  }).filter(user => statusList.some(status => Number((user as Record<string, unknown>)[status]) > 0))
  const trend = buildCompletionTrend(filtered)

  return (
    <>
      <PageHead
        title="Dashboard Agile"
        subtitle="Ringkasan Sprint Burndown, Velocity, Cycle Time, dan beban kerja tim."
        action={(
          <div className="dashboard-filters">
            <div className="filter-inline">
              <CalendarDays size={17} />
              <select value={projectFilter} onChange={e => setProjectFilter(e.target.value)}>
                <option value="all">Semua proyek</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <label>Dari<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} /></label>
            <label>Sampai<input type="date" value={toDate} onChange={e => setToDate(e.target.value)} /></label>
            {(fromDate || toDate) && <button className="secondary" onClick={() => { setFromDate(''); setToDate('') }}><RotateCcw size={14} />Reset</button>}
          </div>
        )}
      />

      <AgileMetricsPanel sprints={filteredSprints} tasks={filtered} allTasks={tasks} />

      <div className="kpi-grid">
        <Kpi title="Total Items" value={filtered.length} detail="Story, Bug, Task & Spike" icon={<ClipboardList />} color="#6c5ce7" />
        <Kpi title="Completion Rate" value={`${filtered.length ? Math.round(done / filtered.length * 100) : 0}%`} detail={`${done} item selesai`} icon={<CheckCircle2 />} color="#10b981" />
        <Kpi title="Overdue Items" value={overdue} detail="Perlu tindak lanjut" icon={<AlertCircle />} color="#ef4444" />
        <Kpi title="Critical Aktif" value={critical} detail="Prioritas tertinggi" icon={<ShieldCheck />} color="#f59e0b" />
      </div>

      <div className="chart-grid">
        <ChartCard title="Distribusi Status" subtitle="Item berdasarkan tahapan board">
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie data={statusData} dataKey="value" innerRadius={55} outerRadius={82} paddingAngle={3}>
                {statusData.map(x => <Cell key={x.name} fill={colorMap[x.name as Status]} />)}
              </Pie>
              <Tooltip /><Legend />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Beban Kerja Tim" subtitle="Status per anggota aktif">
          <ResponsiveContainer width="100%" height={250}>
            <BarChart layout="vertical" data={workload} margin={{ left: 18 }}>
              <CartesianGrid strokeDasharray="3 3" /><XAxis type="number" hide /><YAxis type="category" dataKey="name" width={55} /><Tooltip /><Legend />
              {statusList.map(s => <Bar key={s} dataKey={s} stackId="a" fill={colorMap[s]} radius={[0, 3, 3, 0]} />)}
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Prioritas" subtitle="Sebaran tingkat urgensi">
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={priorityData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>{priorityData.map(x => <Cell key={x.name} fill={priorityColor[x.name as Priority]} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Tren Penyelesaian" subtitle="14 hari terakhir">
          <ResponsiveContainer width="100%" height={250}>
            <AreaChart data={trend}>
              <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#6c5ce7" stopOpacity={0.3} /><stop offset="95%" stopColor="#6c5ce7" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" /><YAxis /><Tooltip />
              <Area type="monotone" dataKey="created" name="Dibuat" stroke="#6c5ce7" fill="url(#g1)" />
              <Area type="monotone" dataKey="completed" name="Selesai" stroke="#10b981" fill="#10b981" fillOpacity={0.08} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </>
  )
}

function Kpi({ title, value, detail, icon, color }: { title: string; value: string | number; detail: string; icon: React.ReactNode; color: string }) {
  return <div className="kpi-card"><div className="kpi-icon" style={{ background: `${color}16`, color }}>{icon}</div><div><span>{title}</span><strong>{value}</strong><small>{detail}</small></div></div>
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="chart-card"><div className="card-head"><div><h3>{title}</h3><p>{subtitle}</p></div></div>{children}</section>
}

function ProjectsPage({
  initialProjectId, tasks, setTasks, projects, setProjects, sprints, setSprints, setBatches,
  users, savedViews, setSavedViews, onTaskClick, notify, currentUser,
}: {
  initialProjectId?: string
  tasks: Task[]; setTasks: React.Dispatch<React.SetStateAction<Task[]>>
  projects: Project[]; setProjects: React.Dispatch<React.SetStateAction<Project[]>>
  sprints: Sprint[]; setSprints: React.Dispatch<React.SetStateAction<Sprint[]>>
  setBatches: React.Dispatch<React.SetStateAction<ImportBatch[]>>
  users: User[]; savedViews: SavedView[]; setSavedViews: React.Dispatch<React.SetStateAction<SavedView[]>>
  onTaskClick: (t: Task) => void; notify: (s: string, k?: 'success' | 'error') => void; currentUser: User
}) {
  const [projectId, setProjectId] = useState(initialProjectId || projects[0]?.id || '')
  const [view, setView] = useState<'dashboard' | 'board' | 'backlog' | 'list' | 'manage'>('board')
  const [boardScope, setBoardScope] = useState<'active_sprint' | 'all'>('active_sprint')
  const [projectModal, setProjectModal] = useState<Project | 'new' | null>(null)
  const [duplicateProject, setDuplicateProject] = useState<Project | null>(null)
  const [taskModal, setTaskModal] = useState<{ open: boolean; status?: Status; sprintId?: string | null }>({ open: false })
  const [sprintModal, setSprintModal] = useState<Sprint | 'new' | null>(null)
  const [completingSprint, setCompletingSprint] = useState<Sprint | null>(null)
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
  const [bulkAction, setBulkAction] = useState<'status' | 'owner' | 'priority' | 'sprint'>('status')
  const [bulkValue, setBulkValue] = useState('To Do')
  const [query, setQuery] = useState('')

  const currentProject = projects.find(p => p.id === projectId) || projects[0]
  const effectiveProjectId = currentProject?.id || ''
  const projectSprints = sprints.filter(s => s.project_id === effectiveProjectId)
  const activeSprint = projectSprints.find(s => s.status === 'active')
  const plannedSprints = projectSprints.filter(s => s.status === 'planned')

  const selectedProjectTasks = useMemo(
    () => tasks.filter(t => t.project_id === effectiveProjectId).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)),
    [tasks, effectiveProjectId],
  )
  const searchedProjectTasks = useMemo(
    () => selectedProjectTasks.filter(t => `${t.task_key} ${t.title} ${t.issue_type}`.toLowerCase().includes(query.toLowerCase())),
    [selectedProjectTasks, query],
  )
  const activeSprintId = activeSprint?.id
  const boardTasks = boardScope === 'active_sprint' && activeSprintId
    ? searchedProjectTasks.filter(t => t.sprint_id === activeSprintId)
    : searchedProjectTasks

  const saveProjectView = () => {
    const name = window.prompt('Nama Saved View')
    if (!name?.trim()) return
    setSavedViews(v => [...v, { id: `v${Date.now()}`, name: name.trim(), page: 'projects', projectId: effectiveProjectId, query, boardView: view }])
    notify(`Saved view "${name.trim()}" disimpan`)
  }
  const loadProjectView = (id: string) => {
    const saved = savedViews.find(v => v.id === id)
    if (!saved) return
    setProjectId(saved.projectId || projects[0]?.id || '')
    setQuery(saved.query || '')
    setView(saved.boardView || 'board')
    notify(`Saved view "${saved.name}" dimuat`)
  }

  const persistTaskPatch = async (task: Task, updated: Task) => {
    setTasks(v => v.map(t => t.id === updated.id ? updated : t))
    if (!hasApiToken()) return
    try {
      const res = await apiRequest<{ task: Task }>(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify(updated),
      })
      setTasks(v => v.map(t => t.id === res.task.id ? res.task : t))
    } catch (error) {
      setTasks(v => v.map(t => t.id === task.id ? task : t))
      notify((error as Error).message, 'error')
    }
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const onDragEnd = (e: DragEndEvent) => {
    const overId = String(e.over?.id || '')
    if (!overId) return
    const dragged = tasks.find(t => t.id === e.active.id)
    if (!dragged) return
    let targetStatus: Status | undefined = statusList.includes(overId as Status) ? (overId as Status) : undefined
    if (!targetStatus) {
      const overTask = tasks.find(t => t.id === overId)
      if (overTask) targetStatus = overTask.status
    }
    if (!targetStatus || targetStatus === dragged.status) return
    const updated = changeTaskStatus(dragged, targetStatus, new Date().toISOString(), currentUser.name)
    void persistTaskPatch(dragged, updated)
    notify(`Status ${dragged.task_key} → ${targetStatus}`)
  }

  const handleSelfAssign = (task: Task) => {
    const isMine = task.owner_id === currentUser.id
    const nextOwner = isMine ? undefined : currentUser.id
    const updated: Task = {
      ...task,
      owner_id: nextOwner,
      activity_log: [
        ...(task.activity_log || []),
        {
          id: `a${Date.now()}`,
          field: 'Owner',
          from: users.find(u => u.id === task.owner_id)?.name || 'Unassigned',
          to: nextOwner ? currentUser.name : 'Unassigned',
          actor: currentUser.name,
          at: new Date().toISOString(),
        },
      ],
    }
    void persistTaskPatch(task, updated)
    notify(nextOwner ? `${task.task_key} diambil oleh Anda` : `Anda melepas ${task.task_key}`)
  }

  const saveProject = async (name: string, prefix: string, description: string, wipLimits: WipLimits) => {
    const normalizedPrefix = prefix.toUpperCase()
    const existing = projectModal !== 'new' && projectModal ? projectModal : null
    if (projects.some(p => p.id !== existing?.id && p.key_prefix === normalizedPrefix)) {
      notify(`Key prefix ${normalizedPrefix} sudah digunakan.`, 'error')
      return
    }
    if (existing) {
      const optimistic = { ...existing, name, key_prefix: normalizedPrefix, description, wip_limits: wipLimits }
      setProjects(v => v.map(p => p.id === existing.id ? optimistic : p))
      if (normalizedPrefix !== existing.key_prefix) {
        setTasks(v => v.map(t => t.project_id === existing.id ? { ...t, task_key: `${normalizedPrefix}-${t.task_key.split('-').pop()}` } : t))
      }
      if (hasApiToken()) {
        try {
          const res = await apiRequest<{ project: Project }>(`/api/projects/${existing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ name, key_prefix: normalizedPrefix, description, wip_limits: wipLimits }),
          })
          setProjects(v => v.map(p => p.id === existing.id ? res.project : p))
        } catch (error) {
          notify((error as Error).message, 'error')
          return
        }
      }
      notify('Proyek berhasil diperbarui')
    } else {
      const localProj: Project = {
        id: `p${Date.now()}`,
        name,
        key_prefix: normalizedPrefix,
        description,
        color: '#6c5ce7',
        wip_limits: wipLimits,
        created_at: new Date().toISOString().slice(0, 10),
      }
      if (hasApiToken()) {
        try {
          const res = await apiRequest<{ project: Project }>('/api/projects', {
            method: 'POST',
            body: JSON.stringify({ name, key_prefix: normalizedPrefix, description, wip_limits: wipLimits }),
          })
          setProjects(v => [...v, res.project])
          setProjectId(res.project.id)
        } catch (error) {
          notify((error as Error).message, 'error')
          return
        }
      } else {
        setProjects(v => [...v, localProj])
        setProjectId(localProj.id)
      }
      notify('Proyek berhasil dibuat')
    }
    setProjectModal(null)
  }

  const deleteProject = async (project: Project) => {
    const taskCount = tasks.filter(t => t.project_id === project.id).length
    if (!window.confirm(`Hapus proyek ${project.name}?${taskCount ? ` ${taskCount} item & sprint terkait juga akan dihapus.` : ''}`)) return
    if (hasApiToken()) {
      try {
        await apiRequest(`/api/projects/${project.id}`, { method: 'DELETE' })
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    }
    const remainingProjects = projects.filter(p => p.id !== project.id)
    const deletedTaskIds = tasks.filter(t => t.project_id === project.id).map(t => t.id)
    setProjects(remainingProjects)
    setSprints(v => v.filter(s => s.project_id !== project.id))
    setTasks(v => v.filter(t => t.project_id !== project.id))
    setBatches(v => v.map(batch => {
      const task_ids = batch.task_ids.filter(id => !deletedTaskIds.includes(id))
      return task_ids.length === batch.task_ids.length ? batch : { ...batch, task_ids, success: task_ids.length }
    }))
    if (effectiveProjectId === project.id) setProjectId(remainingProjects[0]?.id || '')
    notify(`Proyek ${project.name} berhasil dihapus`)
  }

  const duplicateProjectWithTasks = async (source: Project, name: string, prefix: string, resetStatuses: boolean) => {
    const normalizedPrefix = prefix.toUpperCase()
    if (projects.some(p => p.key_prefix === normalizedPrefix)) {
      notify(`Key prefix ${normalizedPrefix} sudah digunakan.`, 'error')
      return
    }
    if (hasApiToken()) {
      try {
        const res = await apiRequest<{ project: Project; tasks: Task[] }>(`/api/projects/${source.id}/duplicate`, {
          method: 'POST',
          body: JSON.stringify({ name, key_prefix: normalizedPrefix, reset_statuses: resetStatuses }),
        })
        setProjects(v => [...v, res.project])
        setTasks(v => [...v, ...res.tasks])
        setProjectId(res.project.id)
        setDuplicateProject(null)
        notify(`Proyek ${name} berhasil diduplikasi (${res.tasks.length} item)`)
        return
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    }
    const newProject: Project = {
      id: `p${Date.now()}`, name, key_prefix: normalizedPrefix, description: source.description,
      color: source.color, wip_limits: source.wip_limits, created_at: new Date().toISOString().slice(0, 10),
    }
    const sourceTasks = tasks.filter(t => t.project_id === source.id)
    const duplicatedTasks = sourceTasks.map((task, index) => ({
      ...task,
      id: `t${Date.now()}-${index}`,
      task_key: `${normalizedPrefix}-${task.task_key.split('-').pop()}`,
      project_id: newProject.id,
      sprint_id: null,
      status: resetStatuses ? 'To Do' as Status : task.status,
      status_history: resetStatuses ? [{ status: 'To Do' as Status, at: new Date().toISOString() }] : task.status_history,
      started_at: resetStatuses ? undefined : task.started_at,
      completed_at: resetStatuses ? undefined : task.completed_at,
      import_batch_id: undefined,
      created_at: new Date().toISOString().slice(0, 10),
    }))
    setProjects(v => [...v, newProject])
    setTasks(v => [...v, ...duplicatedTasks])
    setProjectId(newProject.id)
    setDuplicateProject(null)
    notify(`Proyek ${name} berhasil diduplikasi dengan ${duplicatedTasks.length} item`)
  }

  const createTask = async (draft: {
    title: string; description: string; project_id: string; sprint_id: string | null
    owner_id?: string; issue_type: IssueType; story_points?: number; priority: Priority; due_date: string; status: Status
  }) => {
    const project = projects.find(p => p.id === draft.project_id)
    if (!project) {
      notify('Proyek task tidak ditemukan.', 'error')
      return
    }
    if (hasApiToken()) {
      try {
        const res = await apiRequest<{ task: Task }>('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(draft),
        })
        setTasks(v => [...v, res.task])
        setProjectId(project.id)
        setTaskModal({ open: false })
        notify(`${res.task.task_key} berhasil dibuat`)
        return
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    }
    const createdAt = new Date().toISOString()
    const targetIndex = statusList.indexOf(draft.status)
    const statusHistory = statusList.slice(0, targetIndex + 1).map(status => ({ status, at: createdAt }))
    const nextNumber = tasks
      .filter(t => t.project_id === project.id)
      .reduce((max, task) => Math.max(max, Number(task.task_key.split('-').pop()) || 0), 100) + 1
    const task: Task = {
      ...draft,
      id: `t${Date.now()}`,
      task_key: `${project.key_prefix}-${nextNumber}`,
      rank: selectedProjectTasks.length,
      created_at: createdAt,
      started_at: targetIndex >= 1 ? createdAt : undefined,
      completed_at: draft.status === 'Done' ? createdAt : undefined,
      status_history: statusHistory,
    }
    setTasks(v => [...v, task])
    setProjectId(project.id)
    setTaskModal({ open: false })
    notify(`${task.task_key} berhasil dibuat`)
  }

  // Sprint operations
  const saveSprint = async (payload: { name: string; goal: string; start_date: string; end_date: string }) => {
    const existing = sprintModal !== 'new' && sprintModal ? sprintModal : null
    if (existing) {
      if (hasApiToken()) {
        try {
          const res = await apiRequest<{ sprint: Sprint }>(`/api/sprints/${existing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
          setSprints(v => v.map(s => s.id === existing.id ? res.sprint : s))
        } catch (error) {
          notify((error as Error).message, 'error')
          return
        }
      } else {
        setSprints(v => v.map(s => s.id === existing.id ? { ...s, ...payload } : s))
      }
      notify('Sprint berhasil diperbarui')
    } else {
      if (hasApiToken()) {
        try {
          const res = await apiRequest<{ sprint: Sprint }>('/api/sprints', {
            method: 'POST',
            body: JSON.stringify({ ...payload, project_id: effectiveProjectId }),
          })
          setSprints(v => [...v, res.sprint])
        } catch (error) {
          notify((error as Error).message, 'error')
          return
        }
      } else {
        const localSprint: Sprint = {
          id: `s${Date.now()}`, project_id: effectiveProjectId, ...payload,
          status: 'planned', retrospective_notes: '', created_at: new Date().toISOString().slice(0, 10),
        }
        setSprints(v => [...v, localSprint])
      }
      notify('Sprint baru berhasil dibuat')
    }
    setSprintModal(null)
  }

  const startSprint = async (sprint: Sprint) => {
    if (hasApiToken()) {
      try {
        const res = await apiRequest<{ sprint: Sprint }>(`/api/sprints/${sprint.id}/start`, {
          method: 'POST',
          body: JSON.stringify({}),
        })
        setSprints(v => v.map(s => s.id === sprint.id ? res.sprint : s))
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    } else {
      if (projectSprints.some(s => s.status === 'active')) {
        notify('Masih ada sprint aktif pada proyek ini.', 'error')
        return
      }
      setSprints(v => v.map(s => s.id === sprint.id ? { ...s, status: 'active' } : s))
    }
    notify(`${sprint.name} resmi dimulai!`)
    setView('board')
    setBoardScope('active_sprint')
  }

  const completeSprint = async (sprint: Sprint, targetSprintId: string | null, retroNotes: string) => {
    if (hasApiToken()) {
      try {
        const res = await apiRequest<{ sprint: Sprint; movedTaskIds: string[] }>(`/api/sprints/${sprint.id}/complete`, {
          method: 'POST',
          body: JSON.stringify({ target_sprint_id: targetSprintId, retrospective_notes: retroNotes }),
        })
        setSprints(v => v.map(s => s.id === sprint.id ? res.sprint : s))
        setTasks(v => v.map(t => res.movedTaskIds.includes(t.id) ? { ...t, sprint_id: targetSprintId } : t))
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    } else {
      setSprints(v => v.map(s => s.id === sprint.id ? { ...s, status: 'completed', completed_at: todayISO, retrospective_notes: retroNotes } : s))
      setTasks(v => v.map(t => (t.sprint_id === sprint.id && t.status !== 'Done') ? { ...t, sprint_id: targetSprintId } : t))
    }
    setCompletingSprint(null)
    notify(`${sprint.name} selesai! Item belum tuntas dipindahkan.`)
  }

  const deleteSprint = async (sprint: Sprint) => {
    if (!window.confirm(`Hapus ${sprint.name}? Semua item di dalamnya akan dikembalikan ke Product Backlog.`)) return
    if (hasApiToken()) {
      try {
        await apiRequest(`/api/sprints/${sprint.id}`, { method: 'DELETE' })
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    }
    setSprints(v => v.filter(s => s.id !== sprint.id))
    setTasks(v => v.map(t => t.sprint_id === sprint.id ? { ...t, sprint_id: null } : t))
    notify(`${sprint.name} dihapus`)
  }

  const updateRetroNotes = async (sprint: Sprint, notes: string) => {
    if (hasApiToken()) {
      try {
        const res = await apiRequest<{ sprint: Sprint }>(`/api/sprints/${sprint.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ retrospective_notes: notes }),
        })
        setSprints(v => v.map(s => s.id === sprint.id ? res.sprint : s))
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    } else {
      setSprints(v => v.map(s => s.id === sprint.id ? { ...s, retrospective_notes: notes } : s))
    }
    notify('Catatan Retrospective disimpan')
  }

  const moveTaskSprint = (task: Task, targetSprintId: string | null) => {
    const updated: Task = { ...task, sprint_id: targetSprintId }
    void persistTaskPatch(task, updated)
    const label = targetSprintId ? (sprints.find(s => s.id === targetSprintId)?.name || 'Sprint') : 'Product Backlog'
    notify(`${task.task_key} dipindahkan ke ${label}`)
  }

  const rankTask = async (groupTasks: Task[], index: number, direction: -1 | 1) => {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= groupTasks.length) return
    const reordered = groupTasks.slice()
    const [moved] = reordered.splice(index, 1)
    reordered.splice(targetIndex, 0, moved)
    const rankMap = new Map(reordered.map((t, idx) => [t.id, idx]))
    setTasks(v => v.map(t => rankMap.has(t.id) ? { ...t, rank: rankMap.get(t.id)! } : t))
    if (hasApiToken()) {
      try {
        await apiRequest('/api/tasks/reorder', {
          method: 'POST',
          body: JSON.stringify({ items: reordered.map((t, idx) => ({ id: t.id, rank: idx })) }),
        })
      } catch (error) {
        notify((error as Error).message, 'error')
      }
    }
  }

  const toggleSelectedTask = (id: string) => {
    setSelectedTaskIds(v => v.includes(id) ? v.filter(item => item !== id) : [...v, id])
  }

  const applyBulkAction = async () => {
    if (!selectedTaskIds.length) return
    const updates: Record<string, Partial<Task>> = {}
    const nextTasks = tasks.map(task => {
      if (!selectedTaskIds.includes(task.id)) return task
      let updated: Task
      if (bulkAction === 'status') updated = changeTaskStatus(task, bulkValue as Status, new Date().toISOString(), currentUser.name)
      else if (bulkAction === 'owner') updated = { ...task, owner_id: bulkValue || undefined }
      else if (bulkAction === 'sprint') updated = { ...task, sprint_id: bulkValue || null }
      else updated = { ...task, priority: bulkValue as Priority }
      updates[task.id] = updated
      return updated
    })
    setTasks(nextTasks)
    if (hasApiToken()) {
      try {
        await apiRequest('/api/tasks/bulk', {
          method: 'POST',
          body: JSON.stringify({ task_ids: selectedTaskIds, updates }),
        })
      } catch (error) {
        notify((error as Error).message, 'error')
      }
    }
    notify(`${selectedTaskIds.length} item berhasil diperbarui`)
    setSelectedTaskIds([])
  }

  const activeSprintTasks = activeSprint ? selectedProjectTasks.filter(t => t.sprint_id === activeSprint.id) : []
  const activeSprintTotalPts = activeSprintTasks.reduce((s, t) => s + taskPoints(t), 0)
  const activeSprintDonePts = activeSprintTasks.filter(t => t.status === 'Done').reduce((s, t) => s + taskPoints(t), 0)
  const activeDaysLeft = activeSprint ? sprintDaysRemaining(activeSprint) : null

  return (
    <>
      <PageHead
        title="Scrum & Board"
        subtitle="Kelola Product Backlog, Sprint Planning, Active Sprint Board, dan analitik Agile."
        action={(
          <div className="page-actions">
            <button className="secondary" onClick={() => setTaskModal({ open: true, sprintId: activeSprint?.id ?? null })}>
              <Plus size={17} />Tambah Item
            </button>
            {currentUser.role !== 'member' && (
              <button className="primary" onClick={() => setProjectModal('new')}>
                <Plus size={17} />Proyek Baru
              </button>
            )}
          </div>
        )}
      />

      <div className="project-toolbar">
        <select value={effectiveProjectId} onChange={e => setProjectId(e.target.value)}>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name} · {p.key_prefix}</option>)}
        </select>
        <div className="toolbar-search">
          <Search size={16} />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter item..." />
        </div>
        <select className="saved-view-select" value="" onChange={e => e.target.value && loadProjectView(e.target.value)}>
          <option value="">Saved Views</option>
          {savedViews.filter(v => v.page === 'projects').map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
        <button className="secondary" onClick={saveProjectView}><Settings size={15} />Simpan View</button>
        <div className="segmented">
          <button className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}><FolderKanban size={15} />Board</button>
          <button className={view === 'backlog' ? 'active' : ''} onClick={() => setView('backlog')}><Layers size={15} />Backlog &amp; Sprint</button>
          <button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}><List size={15} />List</button>
          <button className={view === 'dashboard' ? 'active' : ''} onClick={() => setView('dashboard')}><LayoutDashboard size={15} />Metrik</button>
          {currentUser.role !== 'member' && (
            <button className={view === 'manage' ? 'active' : ''} onClick={() => setView('manage')}><Settings size={15} />Kelola</button>
          )}
        </div>
      </div>

      {/* Active Sprint Banner on Board view */}
      {view === 'board' && (
        <div className="active-sprint-banner">
          {activeSprint ? (
            <>
              <div className="banner-left">
                <div className="banner-title-row">
                  <span className="sprint-status-badge active">ACTIVE SPRINT</span>
                  <strong>{activeSprint.name}</strong>
                  <span className="sprint-meta">
                    {activeSprint.start_date} → {activeSprint.end_date}
                    {activeDaysLeft !== null && ` · ${activeDaysLeft < 0 ? `Lewat ${Math.abs(activeDaysLeft)} hr` : `${activeDaysLeft} hr tersisa`}`}
                  </span>
                </div>
                {activeSprint.goal && <p className="sprint-goal"><Flag size={13} />{activeSprint.goal}</p>}
              </div>
              <div className="banner-right">
                <div className="sprint-progress-pill">
                  <span>{activeSprintDonePts}/{activeSprintTotalPts} pts selesai</span>
                  <div className="mini-bar"><i style={{ width: `${activeSprintTotalPts ? Math.round(activeSprintDonePts / activeSprintTotalPts * 100) : 0}%` }} /></div>
                </div>
                <select className="compact-select" value={boardScope} onChange={e => setBoardScope(e.target.value as 'active_sprint' | 'all')}>
                  <option value="active_sprint">Hanya Sprint Aktif</option>
                  <option value="all">Semua Item Proyek</option>
                </select>
                {currentUser.role !== 'member' && (
                  <button className="primary" onClick={() => setCompletingSprint(activeSprint)}>
                    <CheckCircle2 size={14} />Complete Sprint
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="banner-empty">
              <span>Proyek ini belum memiliki Sprint aktif. Buka tab <b>Backlog &amp; Sprint</b> untuk memulai Sprint Planning.</span>
              <button className="secondary" onClick={() => setView('backlog')}><Layers size={14} />Buka Backlog &amp; Sprint</button>
            </div>
          )}
        </div>
      )}

      {/* Bulk Toolbar on List view */}
      {currentUser.role !== 'member' && selectedTaskIds.length > 0 && view === 'list' && (
        <div className="bulk-toolbar">
          <b>{selectedTaskIds.length} item dipilih</b>
          <select value={bulkAction} onChange={e => {
            const action = e.target.value as 'status' | 'owner' | 'priority' | 'sprint'
            setBulkAction(action)
            setBulkValue(action === 'status' ? 'To Do' : action === 'priority' ? 'Medium' : '')
          }}>
            <option value="status">Ubah Status</option>
            <option value="sprint">Pindah Sprint / Backlog</option>
            <option value="owner">Ubah Owner</option>
            <option value="priority">Ubah Priority</option>
          </select>
          {bulkAction === 'status' && <select value={bulkValue} onChange={e => setBulkValue(e.target.value)}>{statusList.map(s => <option key={s}>{s}</option>)}</select>}
          {bulkAction === 'sprint' && (
            <select value={bulkValue} onChange={e => setBulkValue(e.target.value)}>
              <option value="">Product Backlog</option>
              {projectSprints.filter(s => s.status !== 'completed').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {bulkAction === 'owner' && <select value={bulkValue} onChange={e => setBulkValue(e.target.value)}><option value="">Unassigned</option>{users.filter(u => u.is_active).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>}
          {bulkAction === 'priority' && <select value={bulkValue} onChange={e => setBulkValue(e.target.value)}>{priorityList.map(p => <option key={p}>{p}</option>)}</select>}
          <button className="primary" onClick={() => void applyBulkAction()}>Terapkan</button>
          <button className="secondary" onClick={() => setSelectedTaskIds([])}>Batal</button>
        </div>
      )}

      {view === 'dashboard' ? (
        <div className="project-dashboard">
          <Dashboard tasks={selectedProjectTasks} projects={projects.filter(p => p.id === effectiveProjectId)} sprints={projectSprints} users={users} />
        </div>
      ) : view === 'backlog' ? (
        <BacklogView
          projectId={effectiveProjectId}
          sprints={sprints}
          tasks={searchedProjectTasks}
          allTasks={tasks}
          users={users}
          currentUser={currentUser}
          onTaskClick={onTaskClick}
          onQuickAdd={(title, issueType, storyPoints, sprintId) => void createTask({
            title, description: '', project_id: effectiveProjectId, sprint_id: sprintId,
            issue_type: issueType, story_points: storyPoints, priority: 'Medium', due_date: '', status: 'To Do',
          })}
          onMoveTaskSprint={moveTaskSprint}
          onRankTask={(list, idx, dir) => void rankTask(list, idx, dir)}
          onSelfAssign={handleSelfAssign}
          onCreateSprint={() => setSprintModal('new')}
          onEditSprint={sprint => setSprintModal(sprint)}
          onStartSprint={sprint => void startSprint(sprint)}
          onCompleteSprint={sprint => setCompletingSprint(sprint)}
          onDeleteSprint={sprint => void deleteSprint(sprint)}
          onUpdateRetro={(sprint, notes) => void updateRetroNotes(sprint, notes)}
        />
      ) : view === 'manage' ? (
        <div className="table-card">
          <table>
            <thead><tr><th>Proyek</th><th>Description</th><th>Key</th><th>WIP Limits</th><th>Sprints</th><th>Items</th><th>Aksi</th></tr></thead>
            <tbody>
              {projects.map(p => (
                <tr key={p.id}>
                  <td><b>{p.name}</b></td>
                  <td className="description-cell">{p.description || '—'}</td>
                  <td><span className="key-chip">{p.key_prefix}</span></td>
                  <td><small>In Prog: {p.wip_limits?.['In Progress'] ?? '∞'} · Review: {p.wip_limits?.['In Review'] ?? '∞'}</small></td>
                  <td>{sprints.filter(s => s.project_id === p.id).length}</td>
                  <td>{tasks.filter(t => t.project_id === p.id).length}</td>
                  <td>
                    <div className="row-actions">
                      <button className="secondary" onClick={() => setProjectModal(p)}>Edit</button>
                      <button className="secondary" onClick={() => setDuplicateProject(p)}><Copy size={14} />Duplicate</button>
                      <button className="danger-text" onClick={() => void deleteProject(p)}>Hapus</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view === 'board' ? (
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
          <div className="kanban">
            {statusList.map(status => (
              <KanbanColumn
                key={status}
                status={status}
                tasks={boardTasks.filter(t => t.status === status)}
                allTasks={tasks}
                users={users}
                wipLimits={currentProject?.wip_limits}
                onTaskClick={onTaskClick}
                onSelfAssign={handleSelfAssign}
                onQuickCreate={st => setTaskModal({ open: true, status: st, sprintId: activeSprint?.id ?? null })}
              />
            ))}
          </div>
        </DndContext>
      ) : (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                {currentUser.role !== 'member' && (
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Pilih semua task"
                      checked={searchedProjectTasks.length > 0 && searchedProjectTasks.every(t => selectedTaskIds.includes(t.id))}
                      onChange={e => setSelectedTaskIds(e.target.checked ? searchedProjectTasks.map(t => t.id) : [])}
                    />
                  </th>
                )}
                <th>Item</th><th>Tipe</th><th>Pts</th><th>Sprint</th><th>Owner</th><th>Priority</th><th>Status</th><th>Due Date</th>
              </tr>
            </thead>
            <tbody>
              {searchedProjectTasks.map(t => {
                const blocked = isTaskBlocked(t, tasks)
                return (
                  <tr key={t.id} onClick={() => onTaskClick(t)}>
                    {currentUser.role !== 'member' && (
                      <td><input type="checkbox" checked={selectedTaskIds.includes(t.id)} onClick={e => e.stopPropagation()} onChange={() => toggleSelectedTask(t.id)} /></td>
                    )}
                    <td>
                      <b>{t.task_key} {blocked && <span className="blocked-pill inline"><AlertTriangle size={10} />Blocked</span>}</b>
                      <span>{t.title}</span>
                    </td>
                    <td><span className={`type-chip type-${t.issue_type.toLowerCase()}`}>{t.issue_type}</span></td>
                    <td>{t.story_points ?? '—'}</td>
                    <td>{t.sprint_id ? (sprints.find(s => s.id === t.sprint_id)?.name || 'Sprint') : 'Backlog'}</td>
                    <td>{users.find(u => u.id === t.owner_id)?.name || 'Unassigned'}</td>
                    <td><Badge text={t.priority} kind="priority" /></td>
                    <td><Badge text={t.status} kind="status" /></td>
                    <td>{t.due_date || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {projectModal && (
        <ProjectModal
          project={projectModal === 'new' ? undefined : projectModal}
          onClose={() => setProjectModal(null)}
          onSave={(name, prefix, desc, wip) => void saveProject(name, prefix, desc, wip)}
        />
      )}
      {duplicateProject && (
        <DuplicateProjectModal
          project={duplicateProject}
          onClose={() => setDuplicateProject(null)}
          onDuplicate={(src, n, p, r) => void duplicateProjectWithTasks(src, n, p, r)}
        />
      )}
      {taskModal.open && (
        <TaskModal
          projectId={effectiveProjectId}
          defaultSprintId={taskModal.sprintId}
          defaultStatus={taskModal.status}
          projects={projects}
          sprints={sprints}
          users={users}
          currentUser={currentUser}
          onClose={() => setTaskModal({ open: false })}
          onCreate={draft => void createTask(draft)}
        />
      )}
      {sprintModal && (
        <SprintModal
          sprint={sprintModal === 'new' ? undefined : sprintModal}
          defaultName={`Sprint ${projectSprints.length + 1}`}
          onClose={() => setSprintModal(null)}
          onSave={payload => void saveSprint(payload)}
        />
      )}
      {completingSprint && (
        <CompleteSprintModal
          sprint={completingSprint}
          sprintTasks={selectedProjectTasks.filter(t => t.sprint_id === completingSprint.id)}
          plannedSprints={plannedSprints}
          onClose={() => setCompletingSprint(null)}
          onConfirm={(targetId, notes) => void completeSprint(completingSprint, targetId, notes)}
        />
      )}
    </>
  )
}

function KanbanColumn({
  status, tasks, allTasks, users, wipLimits, onTaskClick, onSelfAssign, onQuickCreate,
}: {
  status: Status; tasks: Task[]; allTasks: Task[]; users: User[]; wipLimits?: WipLimits
  onTaskClick: (t: Task) => void; onSelfAssign: (t: Task) => void; onQuickCreate: (status: Status) => void
}) {
  const { setNodeRef } = useSortable({ id: status })
  const wip = checkWipExceeded(status, tasks.length, wipLimits)
  const colPts = tasks.reduce((s, t) => s + taskPoints(t), 0)
  return (
    <section ref={setNodeRef} className={`kanban-column ${wip.exceeded ? 'wip-exceeded' : ''}`}>
      <div className="column-head">
        <span className="status-dot" style={{ background: colorMap[status] }} />
        <b>{status}</b>
        <small className={wip.exceeded ? 'wip-badge over' : 'wip-badge'}>
          {tasks.length}{wip.limit ? `/${wip.limit}` : ''}
        </small>
        {colPts > 0 && <span className="col-pts">{colPts}p</span>}
        <button type="button" title={`Tambah item ke ${status}`} onClick={() => onQuickCreate(status)}>
          <Plus size={15} />
        </button>
      </div>
      {wip.exceeded && (
        <div className="wip-warning">
          <AlertTriangle size={12} />Melebihi WIP Limit ({wip.limit})
        </div>
      )}
      <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
        {tasks.map(t => (
          <TaskCard
            key={t.id}
            task={t}
            owner={users.find(u => u.id === t.owner_id)}
            blocked={isTaskBlocked(t, allTasks)}
            onClick={() => onTaskClick(t)}
            onSelfAssign={() => onSelfAssign(t)}
          />
        ))}
      </SortableContext>
    </section>
  )
}

function TaskCard({ task, owner, blocked, onClick, onSelfAssign }: {
  task: Task; owner?: User; blocked: boolean; onClick: () => void; onSelfAssign: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id })
  const checklist = task.checklist || []
  const checklistDone = checklist.filter(i => i.done).length
  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
      className={`task-card ${blocked ? 'is-blocked' : ''}`}
      onClick={onClick}
      {...attributes}
      {...listeners}
    >
      <div className="task-card-top">
        <div className="task-card-meta">
          <span className={`type-chip type-${task.issue_type.toLowerCase()}`}>{task.issue_type}</span>
          <span className="task-key-text">{task.task_key}</span>
        </div>
        <Badge text={task.priority} kind="priority" />
      </div>
      <h4>{task.title}</h4>
      <div className="task-card-tags">
        {blocked && <span className="blocked-pill"><AlertTriangle size={11} />Blocked</span>}
        {task.story_points !== undefined && <span className="points-badge">{task.story_points} pts</span>}
        {checklist.length > 0 && <span className="check-pill">{checklistDone}/{checklist.length} ✓</span>}
      </div>
      <div className="task-card-bottom">
        {owner ? (
          <div className="avatar tiny" title={owner.name}>{owner.name.slice(0, 1)}</div>
        ) : (
          <button
            type="button"
            className="self-assign-btn"
            onClick={e => { e.stopPropagation(); onSelfAssign() }}
          >
            <UserPlus size={12} />Ambil
          </button>
        )}
        <span>{task.due_date ? <><CalendarDays size={12} />{task.due_date}</> : 'Tanpa deadline'}</span>
      </div>
    </article>
  )
}

function Badge({ text, kind }: { text: string; kind: 'priority' | 'status' }) {
  const c = kind === 'priority' ? priorityColor[text as Priority] : colorMap[text as Status]
  return <span className="badge" style={{ background: `${c}18`, color: c }}>{text}</span>
}

function DuplicateProjectModal({ project, onClose, onDuplicate }: {
  project: Project; onClose: () => void; onDuplicate: (source: Project, name: string, prefix: string, resetStatuses: boolean) => void
}) {
  const [name, setName] = useState(`${project.name} (Copy)`)
  const [prefix, setPrefix] = useState(`${project.key_prefix.slice(0, 3)}CP`)
  const [resetStatuses, setResetStatuses] = useState(true)
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={e => { e.preventDefault(); onDuplicate(project, name, prefix, resetStatuses) }}>
        <div className="modal-head"><h3>Duplicate Proyek</h3><button type="button" onClick={onClose}><X size={18} /></button></div>
        <p className="modal-description">Salin proyek <b>{project.name}</b> beserta seluruh item kerjanya ke Product Backlog proyek baru.</p>
        <label>Nama proyek baru<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>Key prefix baru<input value={prefix} onChange={e => setPrefix(e.target.value.toUpperCase())} maxLength={5} required /></label>
        <fieldset className="status-choice">
          <legend>Status item hasil duplikasi</legend>
          <label><input type="radio" name="status-choice" checked={resetStatuses} onChange={() => setResetStatuses(true)} /><span><b>Set semua item menjadi To Do</b><small>Mulai ulang alur pekerjaan dari awal.</small></span></label>
          <label><input type="radio" name="status-choice" checked={!resetStatuses} onChange={() => setResetStatuses(false)} /><span><b>Pertahankan status seperti as is</b><small>Salin status apa adanya.</small></span></label>
        </fieldset>
        <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary" type="submit"><Copy size={15} />Duplicate Proyek</button></div>
      </form>
    </div>
  )
}

function TaskDrawer({ task, tasks, setTasks, projects, sprints, users, currentUser, onClose, notify }: {
  task: Task; tasks: Task[]; setTasks: React.Dispatch<React.SetStateAction<Task[]>>
  projects: Project[]; sprints: Sprint[]; users: User[]; currentUser: User; onClose: () => void
  notify: (s: string, k?: 'success' | 'error') => void
}) {
  const [draft, setDraft] = useState<Task>(task)
  const [comment, setComment] = useState('')
  const [checklistText, setChecklistText] = useState('')
  const [watchersOpen, setWatchersOpen] = useState(false)
  const [dependenciesOpen, setDependenciesOpen] = useState(false)

  const isManagerOrAdmin = currentUser.role !== 'member'
  const isOwner = draft.owner_id === currentUser.id
  const canEditCore = isManagerOrAdmin || isOwner
  const blockers = getTaskBlockers(draft, tasks)
  const projectSprints = sprints.filter(s => s.project_id === draft.project_id && s.status !== 'completed')

  const save = async () => {
    const changed = task.status === draft.status
      ? draft
      : changeTaskStatus({ ...task, ...draft, status: task.status }, draft.status, new Date().toISOString(), currentUser.name)
    const updated: Task = {
      ...changed,
      activity_log: [...(changed.activity_log || []), ...buildTaskActivityLog(task, draft, currentUser.name, projects, sprints, users)],
    }
    setTasks(v => v.map(t => t.id === updated.id ? updated : t))
    if (hasApiToken()) {
      try {
        const res = await apiRequest<{ task: Task }>(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          body: JSON.stringify(updated),
        })
        setTasks(v => v.map(t => t.id === res.task.id ? res.task : t))
      } catch (error) {
        setTasks(v => v.map(t => t.id === task.id ? task : t))
        notify((error as Error).message, 'error')
        return
      }
    }
    notify('Perubahan item disimpan')
    onClose()
  }

  const deleteTask = async () => {
    if (!window.confirm(`Hapus ${task.task_key} (${task.title})?`)) return
    if (hasApiToken()) {
      try {
        await apiRequest(`/api/tasks/${task.id}`, { method: 'DELETE' })
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    }
    setTasks(v => v.filter(t => t.id !== task.id))
    notify(`${task.task_key} dihapus`)
    onClose()
  }

  const update = (key: keyof Task, value: string) => setDraft(v => ({ ...v, [key]: value }))
  const updateNumber = (key: keyof Task, value: string) => setDraft(v => ({ ...v, [key]: value ? Number(value) : undefined }))
  const toggleArrayValue = (key: 'watchers' | 'dependencies', value: string) => {
    setDraft(v => ({
      ...v,
      [key]: (v[key] || []).includes(value)
        ? (v[key] || []).filter(item => item !== value)
        : [...(v[key] || []), value],
    }))
  }
  const addComment = () => {
    if (!comment.trim()) return
    setDraft(v => ({
      ...v,
      comments: [...(v.comments || []), {
        id: `c${Date.now()}`, author_id: currentUser.id, author_name: currentUser.name,
        text: comment.trim(), created_at: new Date().toISOString(),
      }],
    }))
    setComment('')
  }
  const addAttachment = (file?: File) => {
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      notify('Attachment maksimal 2 MB.', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setDraft(v => ({
        ...v,
        attachments: [...(v.attachments || []), {
          id: `a${Date.now()}`, name: file.name, type: file.type, size: file.size,
          data_url: String(reader.result), uploaded_by: currentUser.name, created_at: new Date().toISOString(),
        }],
      }))
      notify(`${file.name} berhasil dilampirkan`)
    }
    reader.onerror = () => notify('Gagal membaca attachment.', 'error')
    reader.readAsDataURL(file)
  }
  const downloadAttachment = (attachment: TaskAttachment) => {
    const link = document.createElement('a')
    link.href = attachment.data_url
    link.download = attachment.name
    link.click()
  }
  const addChecklistItem = () => {
    if (!checklistText.trim()) return
    setDraft(v => ({ ...v, checklist: [...(v.checklist || []), { id: `c${Date.now()}`, text: checklistText.trim(), done: false }] }))
    setChecklistText('')
  }

  return (
    <div className="drawer-backdrop" onMouseDown={onClose}>
      <aside className="drawer" onMouseDown={e => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <small>{draft.task_key} · {draft.issue_type}</small>
            <h3>Detail Item Kerja</h3>
          </div>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="drawer-body">
          {blockers.length > 0 && (
            <div className="drawer-blocked-alert">
              <AlertTriangle size={16} />
              <div>
                <b>Item ini sedang Blocked</b>
                <small>Menunggu selesai: {blockers.map(b => `${b.task_key} (${b.status})`).join(', ')}</small>
              </div>
            </div>
          )}

          <label>Judul<input value={draft.title} disabled={!canEditCore} onChange={e => update('title', e.target.value)} /></label>
          <label>Deskripsi / Acceptance Criteria<textarea value={draft.description} disabled={!canEditCore} onChange={e => update('description', e.target.value)} /></label>

          <div className="form-grid">
            <label>Tipe Item
              <select value={draft.issue_type} disabled={!canEditCore} onChange={e => update('issue_type', e.target.value)}>
                {issueTypes.map(t => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label>Sprint / Backlog
              <select value={draft.sprint_id || ''} disabled={!isManagerOrAdmin} onChange={e => setDraft(v => ({ ...v, sprint_id: e.target.value || null }))}>
                <option value="">Product Backlog</option>
                {projectSprints.map(s => <option key={s.id} value={s.id}>{s.name} ({s.status})</option>)}
              </select>
            </label>
          </div>

          <div className="form-grid">
            <label>Project
              <select value={draft.project_id} disabled={!isManagerOrAdmin} onChange={e => update('project_id', e.target.value)}>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label>Owner
              <div className="owner-inline">
                <select value={draft.owner_id || ''} disabled={!isManagerOrAdmin} onChange={e => update('owner_id', e.target.value)}>
                  <option value="">Unassigned</option>
                  {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                {!isManagerOrAdmin && (!draft.owner_id || draft.owner_id === currentUser.id) && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setDraft(v => ({ ...v, owner_id: v.owner_id === currentUser.id ? undefined : currentUser.id }))}
                  >
                    {draft.owner_id === currentUser.id ? 'Lepas' : 'Ambil'}
                  </button>
                )}
              </div>
            </label>
          </div>

          <div className="form-grid">
            <label>Priority
              <select value={draft.priority} disabled={!canEditCore} onChange={e => update('priority', e.target.value)}>
                {priorityList.map(p => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label>Status
              <select value={draft.status} onChange={e => update('status', e.target.value)}>
                {statusList.map(s => <option key={s}>{s}</option>)}
              </select>
            </label>
          </div>

          <div className="points-picker">
            <span>Story Points (Fibonacci)</span>
            <div className="points-chips">
              <button type="button" className={draft.story_points === undefined ? 'chip active' : 'chip'} onClick={() => setDraft(v => ({ ...v, story_points: undefined }))}>—</button>
              {STORY_POINT_OPTIONS.map(pt => (
                <button type="button" key={pt} className={draft.story_points === pt ? 'chip active' : 'chip'} onClick={() => setDraft(v => ({ ...v, story_points: pt }))}>{pt}</button>
              ))}
            </div>
          </div>

          <div className="form-grid">
            <label>Estimasi (jam)<input type="number" min="0" step="0.5" value={draft.estimate_hours ?? ''} onChange={e => updateNumber('estimate_hours', e.target.value)} placeholder="Contoh: 8" /></label>
            <label>Due date<input type="date" value={draft.due_date} disabled={!isManagerOrAdmin} onChange={e => update('due_date', e.target.value)} /></label>
          </div>

          <label>Label / Tag<input value={(draft.labels || []).join(', ')} disabled={!canEditCore} onChange={e => setDraft(v => ({ ...v, labels: e.target.value.split(',').map(s => s.trim()).filter(Boolean) }))} placeholder="frontend, sprint-goal" /></label>

          <div className={`task-section collapsible ${watchersOpen ? 'open' : ''}`}>
            <button className="section-toggle" type="button" aria-expanded={watchersOpen} onClick={() => setWatchersOpen(v => !v)}>
              <span><b>Watchers</b><small>{(draft.watchers || []).length} dipilih</small></span><ChevronDown size={18} />
            </button>
            {watchersOpen && (
              <div className="option-grid">
                {users.filter(u => u.is_active).map(user => (
                  <label key={user.id} className="option-check">
                    <input type="checkbox" checked={(draft.watchers || []).includes(user.id)} onChange={() => toggleArrayValue('watchers', user.id)} />
                    <span>{user.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className={`task-section collapsible ${dependenciesOpen ? 'open' : ''}`}>
            <button className="section-toggle" type="button" aria-expanded={dependenciesOpen} onClick={() => setDependenciesOpen(v => !v)}>
              <span><b>Dependencies / Blockers</b><small>{(draft.dependencies || []).length} dipilih</small></span><ChevronDown size={18} />
            </button>
            {dependenciesOpen && (
              <div className="option-grid">
                {tasks.filter(t => t.id !== draft.id).map(t => (
                  <label key={t.id} className="option-check">
                    <input type="checkbox" checked={(draft.dependencies || []).includes(t.id)} disabled={!canEditCore} onChange={() => toggleArrayValue('dependencies', t.id)} />
                    <span><b>{t.task_key}</b> · {t.title}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="history">
            <h4>Riwayat Status</h4>
            <div><span className="timeline-dot" /><p><b>Item dibuat</b><small>{new Date(draft.created_at).toLocaleString('id-ID')}</small></p></div>
            {(draft.status_history || []).map(event => (
              <div key={`${event.status}-${event.at}`}>
                <span className={`timeline-dot ${event.status === 'Done' ? 'done' : ''}`} />
                <p>
                  <b>{event.status === 'In Progress' ? 'Mulai dikerjakan' : event.status === 'Done' ? 'Diselesaikan' : event.status}</b>
                  <small>{new Date(event.at).toLocaleString('id-ID')}</small>
                </p>
              </div>
            ))}
          </div>

          <div className="task-section">
            <h4>Checklist / Definition of Done</h4>
            {(draft.checklist || []).length > 0 && (
              <div className="checklist-progress">
                <span><b>{(draft.checklist || []).filter(i => i.done).length}/{(draft.checklist || []).length}</b> selesai</span>
                <div><i style={{ width: `${(draft.checklist || []).filter(i => i.done).length / (draft.checklist || []).length * 100}%` }} /></div>
              </div>
            )}
            {(draft.checklist || []).map(item => (
              <div className="checklist-item" key={item.id}>
                <input type="checkbox" checked={item.done} onChange={() => setDraft(v => ({ ...v, checklist: (v.checklist || []).map(c => c.id === item.id ? { ...c, done: !c.done } : c) }))} />
                <span className={item.done ? 'done' : ''}>{item.text}</span>
                <button type="button" onClick={() => setDraft(v => ({ ...v, checklist: (v.checklist || []).filter(c => c.id !== item.id) }))}><X size={14} /></button>
              </div>
            ))}
            <div className="checklist-form">
              <input value={checklistText} onChange={e => setChecklistText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addChecklistItem() } }} placeholder="Tambahkan subtask / kriteria selesai..." />
              <button className="secondary" type="button" onClick={addChecklistItem}><Plus size={15} />Tambah</button>
            </div>
          </div>

          <div className="task-section">
            <h4>Komentar</h4>
            {(draft.comments || []).map(item => (
              <div className="comment-item" key={item.id}>
                <div className="avatar tiny">{item.author_name.slice(0, 1)}</div>
                <div><b>{item.author_name}</b><small>{new Date(item.created_at).toLocaleString('id-ID')}</small><p>{item.text}</p></div>
              </div>
            ))}
            <div className="comment-form">
              <textarea value={comment} onChange={e => setComment(e.target.value)} placeholder="Tulis diskusi atau update harian..." />
              <button className="primary" type="button" onClick={addComment}>Tambah Komentar</button>
            </div>
          </div>

          <div className="task-section">
            <h4>Attachment</h4>
            <label className="attachment-upload"><Upload size={16} />Pilih file (maks. 2 MB)<input type="file" onChange={e => addAttachment(e.target.files?.[0])} /></label>
            {(draft.attachments || []).map(item => (
              <button className="attachment-item" key={item.id} type="button" onClick={() => downloadAttachment(item)}>
                <FileSpreadsheet size={17} /><span><b>{item.name}</b><small>{Math.ceil(item.size / 1024)} KB · {item.uploaded_by}</small></span><Download size={15} />
              </button>
            ))}
          </div>

          <div className="task-section activity-log">
            <h4>Activity Log</h4>
            {(draft.activity_log || []).length ? [...(draft.activity_log || [])].reverse().map(item => (
              <div className="activity-item" key={item.id}>
                <span className="activity-dot" />
                <p><b>{item.actor}</b> mengubah <b>{item.field}</b><small>{item.from || 'Kosong'} → {item.to || 'Kosong'}</small><small>{new Date(item.at).toLocaleString('id-ID')}</small></p>
              </div>
            )) : <p className="empty-log">Belum ada perubahan.</p>}
          </div>
        </div>
        <div className="drawer-footer">
          {isManagerOrAdmin && (
            <button type="button" className="secondary danger-text" style={{ marginRight: 'auto' }} onClick={() => void deleteTask()}>Hapus Item</button>
          )}
          <button className="secondary" onClick={onClose}>Batal</button>
          <button className="primary" onClick={() => void save()}>Simpan Perubahan</button>
        </div>
      </aside>
    </div>
  )
}

function ImportPage({ tasks, setTasks, projects, setProjects, users, batches, setBatches, currentUser, notify }: {
  tasks: Task[]; setTasks: React.Dispatch<React.SetStateAction<Task[]>>
  projects: Project[]; setProjects: React.Dispatch<React.SetStateAction<Project[]>>
  users: User[]; batches: ImportBatch[]; setBatches: React.Dispatch<React.SetStateAction<ImportBatch[]>>
  currentUser: User; notify: (s: string, k?: 'success' | 'error') => void
}) {
  const [step, setStep] = useState(1)
  const [rows, setRows] = useState<Record<string, string>[]>([])
  const [headers, setHeaders] = useState<string[]>([])
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [filename, setFilename] = useState('')
  const [autoCreate, setAutoCreate] = useState(true)
  const [rollbackConfirm, setRollbackConfirm] = useState<ImportBatch | null>(null)

  const parseFile = (file: File) => {
    if (file.size > 10 * 1024 * 1024) return notify('Ukuran file melebihi 10 MB.', 'error')
    setFilename(file.name)
    const done = (data: Record<string, string>[]) => {
      const cols = Object.keys(data[0] || {})
      setRows(data); setHeaders(cols)
      setMapping({
        title: cols.find(h => /task|judul|story|name/i.test(h)) || '',
        description: cols.find(h => /description|deskripsi/i.test(h)) || '',
        project_id: cols.find(h => /project/i.test(h)) || '',
        owner_id: cols.find(h => /owner|pic|assignee/i.test(h)) || '',
        priority: cols.find(h => /priority|urgent/i.test(h)) || '',
        due_date: cols.find(h => /due|tanggal/i.test(h)) || '',
        status: cols.find(h => /status/i.test(h)) || '',
      })
      setStep(2)
    }
    if (file.name.toLowerCase().endsWith('.csv')) Papa.parse(file, { header: true, skipEmptyLines: true, complete: r => done(r.data as Record<string, string>[]), error: () => notify('Gagal membaca CSV.', 'error') })
    else { const reader = new FileReader(); reader.onload = e => { const wb = XLSX.read(e.target?.result, { type: 'array' }); done(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]])) }; reader.readAsArrayBuffer(file) }
  }

  const normalizedRows = rows.map(r => ({
    title: r[mapping.title] || '', description: r[mapping.description] || '', project: r[mapping.project_id] || '', owner: r[mapping.owner_id] || '',
    priority: r[mapping.priority] || 'Medium', due: r[mapping.due_date] || '', status: r[mapping.status] || 'To Do',
  }))
  const existingTaskKeys = new Set(tasks.map(t => `${t.title.toLowerCase()}|${projects.find(p => p.id === t.project_id)?.name.toLowerCase() || ''}`))
  const seenTaskKeys = new Set<string>()
  const duplicateIndexes = new Set<number>()
  normalizedRows.forEach((row, index) => {
    const key = `${row.title.trim().toLowerCase()}|${row.project.trim().toLowerCase()}`
    if (existingTaskKeys.has(key) || seenTaskKeys.has(key)) duplicateIndexes.add(index)
    seenTaskKeys.add(key)
  })
  const invalidIndexes = new Set(normalizedRows
    .map((row, index) => !row.title || !row.project || (row.due && !validDate(row.due)) || duplicateIndexes.has(index) ? index : -1)
    .filter(index => index >= 0))
  const invalid = normalizedRows.filter((_row, index) => invalidIndexes.has(index))
  const newProjectNames = [...new Set(normalizedRows.map(row => row.project.trim()).filter(name => name && !projects.some(p => p.name.toLowerCase() === name.toLowerCase())))]

  const updatePreviewRow = (index: number, field: string, value: string) => {
    const header = mapping[field]
    if (!header) return
    setRows(v => v.map((row, rowIndex) => rowIndex === index ? { ...row, [header]: value } : row))
  }
  const downloadFailedRows = () => {
    const failedRows = normalizedRows.filter((_row, index) => invalidIndexes.has(index))
    const ws = XLSX.utils.json_to_sheet(failedRows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Baris Gagal')
    XLSX.writeFile(wb, 'planora-import-gagal.xlsx')
  }

  const execute = async () => {
    const batchId = `batch-${Date.now()}`
    const added: Task[] = []
    const createdProjects: Project[] = []
    const nextProjects = [...projects]
    normalizedRows.forEach((r, i) => {
      if (invalidIndexes.has(i)) return
      let project = nextProjects.find(p => p.name.toLowerCase() === r.project.toLowerCase())
      if (!project && autoCreate) {
        project = {
          id: `p${Date.now()}-${i}`, name: r.project,
          key_prefix: r.project.replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase() || `PRJ${i}`,
          description: '', color: '#6c5ce7', wip_limits: { 'In Progress': 3, 'In Review': 2 },
          created_at: new Date().toISOString().slice(0, 10),
        }
        nextProjects.push(project)
        createdProjects.push(project)
      }
      if (!project) return
      const owner = users.find(u => u.name.toLowerCase() === r.owner.toLowerCase() || u.email.toLowerCase() === r.owner.toLowerCase())
      const priority = normalizePriority(r.priority)
      const status = normalizeStatus(r.status)
      const id = `t${Date.now()}-${i}`
      const createdAt = new Date().toISOString()
      const targetIndex = statusList.indexOf(status)
      const statusHistory = statusList.slice(0, targetIndex + 1).map(s => ({ status: s, at: createdAt }))
      added.push({
        id, task_key: `${project.key_prefix}-${101 + tasks.length + i}`, title: r.title, description: r.description,
        project_id: project.id, sprint_id: null, owner_id: owner?.id, issue_type: 'Task', rank: tasks.length + i,
        priority, status, due_date: r.due ? normalizeDate(r.due) : '', created_at: createdAt,
        started_at: targetIndex >= 1 ? createdAt : undefined, completed_at: status === 'Done' ? createdAt : undefined,
        status_history: statusHistory, import_batch_id: batchId,
      })
    })
    const batchRecord: ImportBatch = {
      id: batchId, filename, uploader: currentUser.name, created_at: new Date().toISOString(),
      success: added.length, failed: rows.length - added.length, task_ids: added.map(t => t.id),
    }
    if (hasApiToken()) {
      try {
        await apiRequest('/api/batches/import', {
          method: 'POST',
          body: JSON.stringify({ projects: createdProjects, tasks: added, batch: batchRecord }),
        })
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    }
    setProjects(nextProjects)
    setTasks(v => [...v, ...added])
    setBatches(v => [batchRecord, ...v])
    notify(`${added.length} item berhasil diimpor ke Product Backlog`)
    setStep(4)
  }

  const rollback = async (b: ImportBatch) => {
    if (hasApiToken()) {
      try {
        const res = await apiRequest<{ batch: ImportBatch }>(`/api/batches/${b.id}/rollback`, { method: 'POST' })
        setBatches(v => v.map(batch => batch.id === b.id ? res.batch : batch))
      } catch (error) {
        notify((error as Error).message, 'error')
        return
      }
    } else {
      setBatches(v => v.map(batch => batch.id === b.id ? { ...batch, rolled_back_by: currentUser.name, rolled_back_at: new Date().toISOString() } : batch))
    }
    setTasks(v => v.filter(t => !b.task_ids.includes(t.id) && t.import_batch_id !== b.id))
    setRollbackConfirm(null)
    notify(`Batch ${b.filename} berhasil di-rollback`)
  }

  return (
    <>
      <PageHead title="Bulk Import Backlog" subtitle="Impor backlog item dari Excel atau CSV dengan validasi dan rollback." />
      <div className="wizard">
        <div className="steps">{['Upload & Template', 'Mapping Kolom', 'Preview', 'Eksekusi'].map((s, i) => <div key={s} className={step >= i + 1 ? 'step active' : 'step'}><span>{i + 1}</span><b>{s}</b></div>)}</div>
        {step === 1 && <div className="wizard-panel"><div className="upload-zone" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) parseFile(f) }}><Upload size={34} /><h3>Unggah file Excel atau CSV</h3><p>Format .xlsx, .xls, .csv · Maks. 10 MB</p><label className="primary">Pilih File<input type="file" accept=".xlsx,.xls,.csv" onChange={e => e.target.files?.[0] && parseFile(e.target.files[0])} /></label></div><div className="template-actions"><button className="secondary" onClick={() => downloadTemplate('xlsx')}><Download size={16} />Download Template Excel</button><button className="secondary" onClick={() => downloadTemplate('csv')}><Download size={16} />Download Template CSV</button></div><div className="format-help"><b>Format:</b> Task name dan Project wajib. Item hasil impor otomatis masuk ke Product Backlog proyek terkait.</div></div>}
        {step === 2 && <div className="wizard-panel"><h3>Pemetaan Kolom</h3><p>Sesuaikan setiap field sistem dengan kolom pada file.</p><div className="mapping-grid">{['title', 'description', 'project_id', 'owner_id', 'priority', 'due_date', 'status'].map(f => <label key={f}>{fieldLabel(f)}<select value={mapping[f] || ''} onChange={e => setMapping(v => ({ ...v, [f]: e.target.value }))}><option value="">— Tidak dipetakan —</option>{headers.map(h => <option key={h}>{h}</option>)}</select></label>)}</div><label className="checkbox"><input type="checkbox" checked={autoCreate} onChange={e => setAutoCreate(e.target.checked)} />Auto-create Project jika belum ada</label><div className="wizard-actions"><button className="secondary" onClick={() => setStep(1)}>Kembali</button><button className="primary" onClick={() => setStep(3)}>Lanjut ke Preview</button></div></div>}
        {step === 3 && (
          <div className="wizard-panel">
            <div className="validation-summary"><span><b>{rows.length - invalid.length}</b> siap impor</span><span className="danger"><b>{invalid.length}</b> perlu perbaikan</span><span><b>{autoCreate ? newProjectNames.length : 0}</b> project baru</span></div>
            {invalid.length > 0 && <button className="secondary failed-download" onClick={downloadFailedRows}><Download size={15} />Download Baris Gagal</button>}
            <div className="table-card import-preview"><table><thead><tr><th>Task</th><th>Description</th><th>Project</th><th>Owner</th><th>Priority</th><th>Due date</th><th>Status</th></tr></thead><tbody>{normalizedRows.slice(0, 10).map((r, i) => {
              const issue = duplicateIndexes.has(i) ? 'Duplikat' : !r.title || !r.project ? 'Wajib' : r.due && !validDate(r.due) ? 'Tanggal' : ''
              return (
                <tr key={i} className={issue === 'Wajib' ? 'row-error' : issue ? 'row-warning' : ''}>
                  <td><input value={r.title} onChange={e => updatePreviewRow(i, 'title', e.target.value)} />{issue && <small className="issue-label">{issue}</small>}</td>
                  <td><input value={r.description} onChange={e => updatePreviewRow(i, 'description', e.target.value)} /></td>
                  <td><input value={r.project} onChange={e => updatePreviewRow(i, 'project_id', e.target.value)} /></td>
                  <td>{r.owner || 'Unassigned'}</td>
                  <td>{normalizePriority(r.priority)}</td>
                  <td><input type="text" value={r.due} onChange={e => updatePreviewRow(i, 'due_date', e.target.value)} /></td>
                  <td>{r.status}</td>
                </tr>
              )
            })}</tbody></table></div>
            {autoCreate && newProjectNames.length > 0 && <div className="project-preview"><b>Project yang akan dibuat:</b>{newProjectNames.join(', ')}</div>}
            <div className="wizard-actions"><button className="secondary" onClick={() => setStep(2)}>Kembali</button><button className="primary" disabled={rows.length - invalid.length === 0} onClick={() => void execute()}>Impor {rows.length - invalid.length} Item</button></div>
          </div>
        )}
        {step === 4 && <div className="wizard-panel success-panel"><CheckCircle2 size={46} /><h3>Impor selesai</h3><p>Item baru telah masuk ke Product Backlog dan siap dimasukkan ke Sprint.</p><button className="primary" onClick={() => { setStep(1); setRows([]) }}>Impor Lagi</button></div>}
      </div>
      <section className="history-card">
        <div className="card-head"><div><h3>Riwayat Import Batch</h3><p>Rollback akan menghapus semua item dalam batch.</p></div></div>
        <div className="table-card"><table><thead><tr><th>File</th><th>Pengunggah</th><th>Waktu</th><th>Sukses</th><th>Gagal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{batches.map(b => <tr key={b.id}><td><FileSpreadsheet size={16} />{b.filename}</td><td>{b.uploader}</td><td>{new Date(b.created_at).toLocaleString('id-ID')}</td><td>{b.success}</td><td>{b.failed}</td><td>{b.rolled_back_at ? <span className="rollback-status">Rolled back oleh {b.rolled_back_by}</span> : <span className="status-active">Aktif</span>}</td><td>{b.rolled_back_at ? <span className="muted-text">{new Date(b.rolled_back_at).toLocaleString('id-ID')}</span> : <button className="danger-text" onClick={() => setRollbackConfirm(b)}><RotateCcw size={15} />Rollback</button>}</td></tr>)}</tbody></table></div>
      </section>
      {rollbackConfirm && <RollbackModal batch={rollbackConfirm} tasks={tasks} onClose={() => setRollbackConfirm(null)} onConfirm={() => void rollback(rollbackConfirm)} />}
    </>
  )
}

function RollbackModal({ batch, tasks, onClose, onConfirm }: { batch: ImportBatch; tasks: Task[]; onClose: () => void; onConfirm: () => void }) {
  const previewTasks = tasks.filter(t => batch.task_ids.includes(t.id) || t.import_batch_id === batch.id)
  return (
    <div className="modal-backdrop">
      <div className="modal rollback-modal">
        <div className="modal-head"><h3>Konfirmasi Rollback Batch</h3><button type="button" onClick={onClose}><X size={18} /></button></div>
        <p className="modal-description">Batch <b>{batch.filename}</b> berisi <b>{previewTasks.length} item aktif</b>. Semua item tersebut akan dihapus.</p>
        <div className="rollback-preview">{previewTasks.slice(0, 8).map(task => <div key={task.id}><b>{task.task_key}</b><span>{task.title}</span></div>)}{previewTasks.length > 8 && <small>+{previewTasks.length - 8} item lainnya</small>}</div>
        <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary danger-button" type="button" onClick={onConfirm}><RotateCcw size={15} />Rollback Batch</button></div>
      </div>
    </div>
  )
}

function fieldLabel(f: string) {
  return ({ title: 'Task name', description: 'Description', project_id: 'Project', owner_id: 'Owner', priority: 'Priority', due_date: 'Due date', status: 'Status' } as Record<string, string>)[f]
}

function downloadTemplate(type: 'xlsx' | 'csv') {
  const template = [{ 'Task name': 'Contoh User Story', Description: 'Deskripsi singkat & acceptance criteria', Project: 'Website Redesign', Owner: 'Dina Member', Priority: 'P1', 'Due date': '31/12/2026', Status: 'To Do' }]
  if (type === 'csv') {
    const blob = new Blob([Papa.unparse(template)], { type: 'text/csv;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'planora-template.csv'
    link.click()
    URL.revokeObjectURL(link.href)
    return
  }
  const ws = XLSX.utils.json_to_sheet(template)
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Template'); XLSX.writeFile(wb, 'planora-template.xlsx')
}

function ReportsPage({ tasks, projects, sprints, users, batches, savedViews, setSavedViews }: {
  tasks: Task[]; projects: Project[]; sprints: Sprint[]; users: User[]; batches: ImportBatch[]
  savedViews: SavedView[]; setSavedViews: React.Dispatch<React.SetStateAction<SavedView[]>>
}) {
  const [tab, setTab] = useState<'velocity' | 'progress' | 'risk' | 'audit'>('velocity')
  const [project, setProject] = useState('all')
  const [sprintId, setSprintId] = useState('all')
  const [owner, setOwner] = useState('all')
  const [priority, setPriority] = useState('all')
  const [status, setStatus] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [batch, setBatch] = useState('all')

  const selectedProject = project !== 'all' && !projects.some(p => p.id === project) ? 'all' : project
  const visibleSprints = sprints.filter(s => selectedProject === 'all' || s.project_id === selectedProject)
  const filtered = tasks.filter(t =>
    (selectedProject === 'all' || t.project_id === selectedProject) &&
    (sprintId === 'all' || (sprintId === 'backlog' ? !t.sprint_id : t.sprint_id === sprintId)) &&
    (owner === 'all' || t.owner_id === owner) &&
    (priority === 'all' || t.priority === priority) &&
    (status === 'all' || t.status === status) &&
    (!fromDate || (t.due_date && t.due_date >= fromDate)) &&
    (!toDate || (t.due_date && t.due_date <= toDate)) &&
    (batch === 'all' || t.import_batch_id === batch),
  )
  const velocityRows = buildVelocityData(visibleSprints, filtered)
  const flowMetrics = computeFlowMetrics(filtered)
  const visibleBatches = batches.filter(b => batch === 'all' || b.id === batch)

  const resetFilters = () => {
    setProject('all'); setSprintId('all'); setOwner('all'); setPriority('all'); setStatus('all')
    setFromDate(''); setToDate(''); setBatch('all')
  }
  const saveReportView = () => {
    const name = window.prompt('Nama Saved View')
    if (!name?.trim()) return
    setSavedViews(v => [...v, { id: `v${Date.now()}`, name: name.trim(), page: 'reports', projectId: selectedProject, sprintId, owner, priority, status, fromDate, toDate, batch }])
  }
  const loadReportView = (id: string) => {
    const saved = savedViews.find(v => v.id === id)
    if (!saved) return
    setProject(saved.projectId || 'all'); setSprintId(saved.sprintId || 'all'); setOwner(saved.owner || 'all')
    setPriority(saved.priority || 'all'); setStatus(saved.status || 'all'); setFromDate(saved.fromDate || '')
    setToDate(saved.toDate || ''); setBatch(saved.batch || 'all')
  }
  const exportRows = (type: 'xlsx' | 'csv') => {
    const rows = filtered.map(t => ({
      Key: t.task_key, Tipe: t.issue_type, Judul: t.title, Points: t.story_points ?? '',
      Project: projects.find(p => p.id === t.project_id)?.name,
      Sprint: t.sprint_id ? (sprints.find(s => s.id === t.sprint_id)?.name || '') : 'Backlog',
      Owner: users.find(u => u.id === t.owner_id)?.name || 'Unassigned',
      Priority: t.priority, Status: t.status, Due: t.due_date,
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    if (type === 'xlsx') { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Scrum Report'); XLSX.writeFile(wb, 'planora-v2-report.xlsx') }
    else { const csv = Papa.unparse(rows); const blob = new Blob([csv], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'planora-v2-report.csv'; a.click(); URL.revokeObjectURL(a.href) }
  }

  return (
    <>
      <PageHead
        title="Reports & Velocity"
        subtitle="Analisis Velocity Sprint, Cycle Time, progres proyek, item berisiko, dan audit impor."
        action={(
          <div className="export-actions">
            <button className="secondary" onClick={() => exportRows('xlsx')}><Download size={16} />Excel</button>
            <button className="secondary" onClick={() => exportRows('csv')}><Download size={16} />CSV</button>
            <button className="secondary" onClick={() => window.print()}><Printer size={16} />Print/PDF</button>
          </div>
        )}
      />
      <div className="report-filter">
        <select value={selectedProject} onChange={e => { setProject(e.target.value); setSprintId('all') }}><option value="all">Semua proyek</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select value={sprintId} onChange={e => setSprintId(e.target.value)}><option value="all">Semua Sprint</option><option value="backlog">Product Backlog saja</option>{visibleSprints.map(s => <option key={s.id} value={s.id}>{s.name} ({s.status})</option>)}</select>
        <select value={owner} onChange={e => setOwner(e.target.value)}><option value="all">Semua Owner</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <select value={priority} onChange={e => setPriority(e.target.value)}><option value="all">Semua Priority</option>{priorityList.map(p => <option key={p}>{p}</option>)}</select>
        <select value={status} onChange={e => setStatus(e.target.value)}><option value="all">Semua Status</option>{statusList.map(s => <option key={s}>{s}</option>)}</select>
        <select value={batch} onChange={e => setBatch(e.target.value)}><option value="all">Semua Import Batch</option>{batches.map(b => <option key={b.id} value={b.id}>{b.filename}</option>)}</select>
        <label className="date-filter">Dari<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} /></label>
        <label className="date-filter">Sampai<input type="date" value={toDate} onChange={e => setToDate(e.target.value)} /></label>
        <button className="secondary reset-filter" onClick={resetFilters}><RotateCcw size={14} />Reset</button>
        <select className="saved-view-select" value="" onChange={e => e.target.value && loadReportView(e.target.value)}><option value="">Saved Views</option>{savedViews.filter(v => v.page === 'reports').map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
        <button className="secondary" onClick={saveReportView}><Settings size={14} />Simpan View</button>
        <span className="filter-count">{filtered.length} item · Cycle {flowMetrics.avgCycleDays ?? '—'} hr · Lead {flowMetrics.avgLeadDays ?? '—'} hr</span>
      </div>

      <div className="tabs">
        <button className={tab === 'velocity' ? 'active' : ''} onClick={() => setTab('velocity')}>Sprint Velocity &amp; Retro</button>
        <button className={tab === 'progress' ? 'active' : ''} onClick={() => setTab('progress')}>Project Progress</button>
        <button className={tab === 'risk' ? 'active' : ''} onClick={() => setTab('risk')}>Blocked &amp; Overdue</button>
        <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>Import Batch Audit</button>
      </div>

      {tab === 'velocity' && (
        <div className="table-card">
          <table>
            <thead><tr><th>Sprint</th><th>Status</th><th>Komitmen (Pts)</th><th>Selesai (Pts)</th><th>Rasio Delivery</th><th>Catatan Retrospective</th></tr></thead>
            <tbody>
              {velocityRows.length ? velocityRows.map(v => {
                const sprint = sprints.find(s => s.id === v.sprintId)
                const pct = v.committedPoints ? Math.round((v.completedPoints / v.committedPoints) * 100) : 0
                return (
                  <tr key={v.sprintId}>
                    <td><b>{sprint?.name || v.name}</b><span>{sprint?.goal || '—'}</span></td>
                    <td><span className={`sprint-status-badge ${v.status}`}>{v.status}</span></td>
                    <td>{v.committedPoints} pts ({v.committedTasks} item)</td>
                    <td><b>{v.completedPoints} pts</b> ({v.completedTasks} item)</td>
                    <td><div className="progress"><span style={{ width: `${pct}%` }} /></div>{pct}%</td>
                    <td className="description-cell">{sprint?.retrospective_notes || '—'}</td>
                  </tr>
                )
              }) : <tr><td colSpan={6}>Belum ada data sprint aktif atau selesai.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'progress' && (
        <div className="table-card">
          <table>
            <thead><tr><th>Proyek</th><th>Total Item</th><th>Done</th><th>In Progress</th><th>Story Points Done</th><th>% Selesai</th></tr></thead>
            <tbody>
              {projects.filter(p => selectedProject === 'all' || p.id === selectedProject).map(p => {
                const pt = filtered.filter(t => t.project_id === p.id)
                const done = pt.filter(t => t.status === 'Done').length
                const inProgress = pt.filter(t => t.status === 'In Progress').length
                const ptsDone = pt.filter(t => t.status === 'Done').reduce((s, t) => s + taskPoints(t), 0)
                const pct = pt.length ? Math.round(done / pt.length * 100) : 0
                return (
                  <tr key={p.id}>
                    <td><b>{p.name}</b><span>{p.key_prefix}</span></td>
                    <td>{pt.length}</td><td>{done}</td><td>{inProgress}</td><td>{ptsDone} pts</td>
                    <td><div className="progress"><span style={{ width: `${pct}%` }} /></div>{pct}%</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'risk' && (
        <div className="table-card">
          <table>
            <thead><tr><th>Item</th><th>Tipe</th><th>Risiko</th><th>Owner</th><th>Status</th><th>Due Date</th></tr></thead>
            <tbody>
              {filtered.filter(t => t.status !== 'Done' && ((t.due_date && t.due_date < todayISO) || t.priority === 'Critical' || isTaskBlocked(t, tasks))).map(t => {
                const blocked = isTaskBlocked(t, tasks)
                const overdue = Boolean(t.due_date && t.due_date < todayISO)
                return (
                  <tr key={t.id}>
                    <td><b>{t.task_key}</b><span>{t.title}</span></td>
                    <td><span className={`type-chip type-${t.issue_type.toLowerCase()}`}>{t.issue_type}</span></td>
                    <td>
                      {blocked && <span className="blocked-pill"><AlertTriangle size={11} />Blocked</span>}
                      {overdue && <span className="rollback-status">Overdue</span>}
                      {!blocked && !overdue && <Badge text={t.priority} kind="priority" />}
                    </td>
                    <td>{users.find(u => u.id === t.owner_id)?.name || 'Unassigned'}</td>
                    <td><Badge text={t.status} kind="status" /></td>
                    <td>{t.due_date || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="table-card">
          <table>
            <thead><tr><th>File</th><th>Pengunggah</th><th>Waktu</th><th>Sukses</th><th>Gagal</th><th>Status</th></tr></thead>
            <tbody>
              {visibleBatches.length ? visibleBatches.map(b => (
                <tr key={b.id}>
                  <td>{b.filename}</td><td>{b.uploader}</td><td>{new Date(b.created_at).toLocaleString('id-ID')}</td>
                  <td>{b.success}</td><td>{b.failed}</td>
                  <td>{b.rolled_back_at ? `Rolled back (${b.rolled_back_by})` : 'Aktif'}</td>
                </tr>
              )) : <tr><td colSpan={6}>Belum ada riwayat impor.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function UsersPage({ users, setUsers, currentUser, notify }: {
  users: User[]; setUsers: React.Dispatch<React.SetStateAction<User[]>>; currentUser: User
  notify: (s: string, k?: 'success' | 'error') => void
}) {
  const [modal, setModal] = useState(false)
  const [resetUser, setResetUser] = useState<User | null>(null)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')

  const filteredUsers = users.filter(u =>
    `${u.name} ${u.email}`.toLowerCase().includes(query.trim().toLowerCase()) &&
    (roleFilter === 'all' || u.role === roleFilter) &&
    (statusFilter === 'all' || (statusFilter === 'active' ? u.is_active : !u.is_active)),
  )

  useEffect(() => {
    if (!hasApiToken()) return
    void apiRequest<{ users: User[] }>('/api/users').then(data => setUsers(data.users)).catch(() => {})
  }, [setUsers])

  const changeRole = async (u: User, role: Role) => {
    if (u.id === currentUser.id && role !== 'admin') return notify('Admin tidak dapat menurunkan akun sendiri.', 'error')
    if (u.role === 'admin' && role !== 'admin' && users.filter(x => x.role === 'admin' && x.is_active).length <= 1) return notify('Minimal satu admin aktif harus tetap tersedia.', 'error')
    if (hasApiToken()) {
      try {
        const data = await apiRequest<{ user: User }>(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ role }) })
        setUsers(v => v.map(x => x.id === u.id ? data.user : x))
      } catch (error) { return notify((error as Error).message, 'error') }
    } else setUsers(v => v.map(x => x.id === u.id ? { ...x, role } : x))
    notify(`Role ${u.name} diubah menjadi ${role}`)
  }

  const toggleActive = async (u: User) => {
    if (u.id === currentUser.id) return notify('Admin tidak dapat menonaktifkan akun sendiri.', 'error')
    if (u.role === 'admin' && u.is_active && users.filter(x => x.role === 'admin' && x.is_active).length <= 1) return notify('Minimal satu admin aktif harus tetap tersedia.', 'error')
    if (hasApiToken()) {
      try {
        const data = await apiRequest<{ user: User }>(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !u.is_active }) })
        setUsers(v => v.map(x => x.id === u.id ? data.user : x))
      } catch (error) { return notify((error as Error).message, 'error') }
    } else setUsers(v => v.map(x => x.id === u.id ? { ...x, is_active: !x.is_active } : x))
    notify(`Akun ${u.name} ${u.is_active ? 'dinonaktifkan' : 'diaktifkan'}`)
  }

  const createUser = async (name: string, email: string, role: Role, password: string) => {
    if (hasApiToken()) {
      try {
        const data = await apiRequest<{ user: User }>('/api/users', { method: 'POST', body: JSON.stringify({ name, email, role, password }) })
        setUsers(v => [...v, data.user])
      } catch (error) { return notify((error as Error).message, 'error') }
    } else setUsers(v => [...v, { id: `u${Date.now()}`, name, email, role, password, is_active: true, must_change_password: true }])
    setModal(false); notify(`Akun ${name} berhasil dibuat`)
  }

  const resetPassword = async (u: User, password: string) => {
    if (hasApiToken()) {
      try {
        const data = await apiRequest<{ user: User }>(`/api/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ password }) })
        setUsers(v => v.map(x => x.id === u.id ? data.user : x))
      } catch (error) { return notify((error as Error).message, 'error') }
    } else setUsers(v => v.map(x => x.id === u.id ? { ...x, password, must_change_password: true } : x))
    setResetUser(null); notify(`Password ${u.name} berhasil direset`)
  }

  return (
    <>
      <PageHead title="Manajemen Pengguna" subtitle="Kelola akun tim Agile, role, dan keamanan akses." action={<button className="primary" onClick={() => setModal(true)}><Plus size={17} />Tambah Pengguna</button>} />
      <div className="user-filters">
        <div className="toolbar-search"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari nama atau email..." /></div>
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value as 'all' | Role)}><option value="all">Semua Role</option><option value="admin">Admin</option><option value="manager">Manager (PO/SM)</option><option value="member">Member (Dev/QA)</option></select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}><option value="all">Semua Status</option><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select>
        <span>{filteredUsers.length} dari {users.length} pengguna</span>
      </div>
      <div className="table-card">
        <table>
          <thead><tr><th>Pengguna</th><th>Email</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>
            {filteredUsers.map(u => (
              <tr key={u.id}>
                <td><div className="user-cell"><div className="avatar small">{u.name.slice(0, 1)}</div><b>{u.name}</b></div></td>
                <td>{u.email}</td>
                <td><select value={u.role} disabled={u.id === currentUser.id} onChange={e => void changeRole(u, e.target.value as Role)}><option value="admin">admin</option><option value="manager">manager</option><option value="member">member</option></select></td>
                <td><span className={u.is_active ? 'status-active' : 'status-inactive'}>{u.is_active ? 'Aktif' : 'Nonaktif'}</span></td>
                <td><div className="row-actions"><button className="secondary" onClick={() => setResetUser(u)}>Reset Password</button><button className="secondary" disabled={u.id === currentUser.id} onClick={() => void toggleActive(u)}>{u.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modal && <UserModal onClose={() => setModal(false)} onCreate={(n, e, r, p) => void createUser(n, e, r, p)} />}
      {resetUser && <ResetPasswordModal user={resetUser} onClose={() => setResetUser(null)} onReset={(u, p) => void resetPassword(u, p)} />}
    </>
  )
}

const strongPwd = (p: string) => p.length >= 8 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p)

function UserModal({ onClose, onCreate }: { onClose: () => void; onCreate: (n: string, e: string, r: Role, p: string) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('member')
  const [password, setPassword] = useState('Planora123!')
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={e => { e.preventDefault(); if (strongPwd(password)) onCreate(name, email, role, password) }}>
        <div className="modal-head"><h3>Tambah Pengguna</h3><button type="button" onClick={onClose}><X size={18} /></button></div>
        <label>Nama<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>Role<select value={role} onChange={e => setRole(e.target.value as Role)}><option value="admin">Admin</option><option value="manager">Manager (PO/SM)</option><option value="member">Member (Dev/QA)</option></select></label>
        <label>Password sementara<input type="password" value={password} onChange={e => setPassword(e.target.value)} required /><small className={strongPwd(password) ? 'password-valid' : 'password-help'}>Min 8 karakter, huruf besar, kecil, dan angka.</small></label>
        <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary" type="submit" disabled={!strongPwd(password)}>Buat Akun</button></div>
      </form>
    </div>
  )
}

function ResetPasswordModal({ user, onClose, onReset }: { user: User; onClose: () => void; onReset: (u: User, p: string) => void }) {
  const [password, setPassword] = useState('Planora123!')
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={e => { e.preventDefault(); if (strongPwd(password)) onReset(user, password) }}>
        <div className="modal-head"><h3>Reset Password</h3><button type="button" onClick={onClose}><X size={18} /></button></div>
        <p className="modal-description">Atur password sementara untuk <b>{user.name}</b>.</p>
        <label>Password sementara<input type="password" value={password} onChange={e => setPassword(e.target.value)} required /><small className={strongPwd(password) ? 'password-valid' : 'password-help'}>Min 8 karakter, huruf besar, kecil, dan angka.</small></label>
        <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Batal</button><button className="primary" type="submit" disabled={!strongPwd(password)}>Reset Password</button></div>
      </form>
    </div>
  )
}

function PasswordModal({ user, setUsers, setCurrentUser, onClose, notify }: {
  user: User; setUsers: React.Dispatch<React.SetStateAction<User[]>>; setCurrentUser: React.Dispatch<React.SetStateAction<User | null>>
  onClose: () => void; notify: (s: string, k?: 'success' | 'error') => void
}) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const valid = strongPwd(password)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || password !== confirm) return
    if (hasApiToken()) {
      try {
        const data = await apiRequest<{ user: User }>('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ password }) })
        setUsers(v => v.map(u => u.id === user.id ? data.user : u))
        setCurrentUser(data.user)
        onClose(); notify('Password berhasil diperbarui')
        return
      } catch (error) { return notify((error as Error).message, 'error') }
    }
    const updated = { ...user, password, must_change_password: false }
    setUsers(v => v.map(u => u.id === user.id ? updated : u))
    setCurrentUser(updated)
    onClose(); notify('Password berhasil diperbarui')
  }
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={e => void submit(e)}>
        <div className="modal-head"><h3>Ubah Password</h3>{!user.must_change_password && <button type="button" onClick={onClose}><X size={18} /></button>}</div>
        <label>Password baru<input type="password" value={password} onChange={e => setPassword(e.target.value)} required /><small className={valid ? 'password-valid' : 'password-help'}>Min 8 karakter, huruf besar, kecil, dan angka.</small></label>
        <label>Konfirmasi password<input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} required /></label>
        <div className="modal-actions">{!user.must_change_password && <button type="button" className="secondary" onClick={onClose}>Batal</button>}<button className="primary" type="submit" disabled={!valid || password !== confirm}>Simpan Password</button></div>
      </form>
    </div>
  )
}

export default App
