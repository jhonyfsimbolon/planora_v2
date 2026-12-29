import { useState } from 'react'
import { CheckCircle2, Flag, X } from 'lucide-react'
import { STORY_POINT_OPTIONS, taskPoints } from '../scrum-utils'
import type { IssueType, Priority, Project, Sprint, Status, Task, User, WipLimits } from '../types'

const ISSUE_TYPES: IssueType[] = ['Story', 'Task', 'Bug', 'Spike', 'Epic']
const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Critical']
const STATUSES: Status[] = ['To Do', 'In Progress', 'In Review', 'Done']

export function ProjectModal({ project, onClose, onSave }: {
  project?: Project
  onClose: () => void
  onSave: (name: string, prefix: string, description: string, wipLimits: WipLimits) => void
}) {
  const [name, setName] = useState(project?.name || '')
  const [prefix, setPrefix] = useState(project?.key_prefix || '')
  const [description, setDescription] = useState(project?.description || '')
  const [wipInProgress, setWipInProgress] = useState(String(project?.wip_limits?.['In Progress'] ?? 3))
  const [wipInReview, setWipInReview] = useState(String(project?.wip_limits?.['In Review'] ?? 2))

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const limits: WipLimits = {
      'In Progress': wipInProgress ? Math.max(1, Number(wipInProgress)) : undefined,
      'In Review': wipInReview ? Math.max(1, Number(wipInReview)) : undefined,
    }
    onSave(name, prefix, description, limits)
  }

  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={handleSubmit}>
        <div className="modal-head">
          <h3>{project ? 'Edit Proyek & WIP Limit' : 'Proyek Baru'}</h3>
          <button type="button" onClick={onClose}><X size={18} /></button>
        </div>
        <label>Nama proyek<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>Key prefix (maks. 5 huruf)<input value={prefix} onChange={e => setPrefix(e.target.value.toUpperCase())} maxLength={5} required /></label>
        <label>Description<textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Tujuan produk atau ruang lingkup proyek..." /></label>
        <div className="form-grid">
          <label>WIP Limit — In Progress<input type="number" min="1" max="50" value={wipInProgress} onChange={e => setWipInProgress(e.target.value)} /></label>
          <label>WIP Limit — In Review<input type="number" min="1" max="50" value={wipInReview} onChange={e => setWipInReview(e.target.value)} /></label>
        </div>
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>Batal</button>
          <button className="primary" type="submit">Simpan</button>
        </div>
      </form>
    </div>
  )
}

export function SprintModal({ sprint, defaultName, onClose, onSave }: {
  sprint?: Sprint
  defaultName?: string
  onClose: () => void
  onSave: (payload: { name: string; goal: string; start_date: string; end_date: string }) => void
}) {
  const [name, setName] = useState(sprint?.name || defaultName || 'Sprint Baru')
  const [goal, setGoal] = useState(sprint?.goal || '')
  const [startDate, setStartDate] = useState(() => sprint?.start_date || new Date().toISOString().slice(0, 10))
  const [endDate, setEndDate] = useState(() => sprint?.end_date || new Date(Date.now() + 13 * 86400000).toISOString().slice(0, 10))

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={e => {
          e.preventDefault()
          onSave({ name, goal, start_date: startDate, end_date: endDate })
        }}
      >
        <div className="modal-head">
          <h3>{sprint ? 'Edit Sprint' : 'Buat Sprint Baru'}</h3>
          <button type="button" onClick={onClose}><X size={18} /></button>
        </div>
        <label>Nama Sprint<input value={name} onChange={e => setName(e.target.value)} required placeholder="Contoh: Sprint 4 — Checkout Flow" /></label>
        <label>Sprint Goal<textarea value={goal} onChange={e => setGoal(e.target.value)} placeholder="Target utama yang ingin dicapai tim pada sprint ini..." /></label>
        <div className="form-grid">
          <label>Tanggal Mulai<input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required /></label>
          <label>Tanggal Selesai<input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} required /></label>
        </div>
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>Batal</button>
          <button className="primary" type="submit"><Flag size={15} />{sprint ? 'Simpan Sprint' : 'Buat Sprint'}</button>
        </div>
      </form>
    </div>
  )
}

export function CompleteSprintModal({ sprint, sprintTasks, plannedSprints, onClose, onConfirm }: {
  sprint: Sprint
  sprintTasks: Task[]
  plannedSprints: Sprint[]
  onClose: () => void
  onConfirm: (targetSprintId: string | null, retroNotes: string) => void
}) {
  const doneTasks = sprintTasks.filter(t => t.status === 'Done')
  const openTasks = sprintTasks.filter(t => t.status !== 'Done')
  const donePoints = doneTasks.reduce((s, t) => s + taskPoints(t), 0)
  const totalPoints = sprintTasks.reduce((s, t) => s + taskPoints(t), 0)
  const [targetSprintId, setTargetSprintId] = useState<string>(plannedSprints[0]?.id || '')
  const [retroNotes, setRetroNotes] = useState(sprint.retrospective_notes || '')

  return (
    <div className="modal-backdrop">
      <form
        className="modal task-modal"
        onSubmit={e => {
          e.preventDefault()
          onConfirm(targetSprintId || null, retroNotes)
        }}
      >
        <div className="modal-head">
          <h3>Selesaikan {sprint.name}</h3>
          <button type="button" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="sprint-complete-summary">
          <div>
            <strong>{doneTasks.length}</strong>
            <span>Item Selesai ({donePoints} pts)</span>
          </div>
          <div>
            <strong>{openTasks.length}</strong>
            <span>Item Belum Selesai ({totalPoints - donePoints} pts)</span>
          </div>
        </div>
        {openTasks.length > 0 && (
          <label>
            Pindahkan {openTasks.length} item yang belum selesai ke:
            <select value={targetSprintId} onChange={e => setTargetSprintId(e.target.value)}>
              <option value="">Product Backlog</option>
              {plannedSprints.map(s => (
                <option key={s.id} value={s.id}>{s.name} (Planned)</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Catatan Sprint Review &amp; Retrospective
          <textarea
            value={retroNotes}
            onChange={e => setRetroNotes(e.target.value)}
            placeholder="Apa yang berjalan baik? Apa hambatan utama? Action item untuk sprint berikutnya..."
          />
        </label>
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>Batal</button>
          <button className="primary" type="submit"><CheckCircle2 size={15} />Selesaikan Sprint</button>
        </div>
      </form>
    </div>
  )
}

export function TaskModal({ projectId, defaultSprintId, defaultStatus, projects, sprints, users, currentUser, onClose, onCreate }: {
  projectId: string
  defaultSprintId?: string | null
  defaultStatus?: Status
  projects: Project[]
  sprints: Sprint[]
  users: User[]
  currentUser: User
  onClose: () => void
  onCreate: (draft: {
    title: string
    description: string
    project_id: string
    sprint_id: string | null
    owner_id?: string
    issue_type: IssueType
    story_points?: number
    priority: Priority
    due_date: string
    status: Status
  }) => void
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [selectedProject, setSelectedProject] = useState(projectId || projects[0]?.id || '')
  const [sprintId, setSprintId] = useState<string>(defaultSprintId || '')
  const [issueType, setIssueType] = useState<IssueType>('Story')
  const [storyPoints, setStoryPoints] = useState<number | undefined>(3)
  const [ownerId, setOwnerId] = useState(currentUser.role === 'member' ? currentUser.id : '')
  const [priority, setPriority] = useState<Priority>('Medium')
  const [dueDate, setDueDate] = useState('')
  const [status, setStatus] = useState<Status>(defaultStatus || 'To Do')

  const projectSprints = sprints.filter(s => s.project_id === selectedProject && s.status !== 'completed')

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    onCreate({
      title,
      description,
      project_id: selectedProject,
      sprint_id: sprintId || null,
      owner_id: ownerId || undefined,
      issue_type: issueType,
      story_points: storyPoints,
      priority,
      due_date: dueDate,
      status,
    })
  }

  return (
    <div className="modal-backdrop">
      <form className="modal task-modal" onSubmit={submit}>
        <div className="modal-head">
          <h3>Tambah Item Kerja Baru</h3>
          <button type="button" onClick={onClose}><X size={18} /></button>
        </div>
        <label>Judul<input value={title} onChange={e => setTitle(e.target.value)} required placeholder="Contoh: Sebagai pengguna, saya ingin reset password via email" /></label>
        <label>Deskripsi / Acceptance Criteria<textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Ceritakan konteks, acceptance criteria, atau langkah reproduksi bug..." /></label>
        <div className="form-grid">
          <label>Tipe Item
            <select value={issueType} onChange={e => setIssueType(e.target.value as IssueType)}>
              {ISSUE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>Sprint / Backlog
            <select value={sprintId} onChange={e => setSprintId(e.target.value)}>
              <option value="">Product Backlog</option>
              {projectSprints.map(s => (
                <option key={s.id} value={s.id}>{s.name} ({s.status})</option>
              ))}
            </select>
          </label>
          <label>Project
            <select value={selectedProject} onChange={e => { setSelectedProject(e.target.value); setSprintId('') }} required>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Owner
            <select value={ownerId} onChange={e => setOwnerId(e.target.value)}>
              <option value="">Unassigned</option>
              {users.filter(u => u.is_active).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label>Priority
            <select value={priority} onChange={e => setPriority(e.target.value as Priority)}>
              {PRIORITIES.map(p => <option key={p}>{p}</option>)}
            </select>
          </label>
          <label>Status
            <select value={status} onChange={e => setStatus(e.target.value as Status)}>
              {STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <div className="points-picker">
          <span>Story Points (Fibonacci)</span>
          <div className="points-chips">
            <button type="button" className={storyPoints === undefined ? 'chip active' : 'chip'} onClick={() => setStoryPoints(undefined)}>—</button>
            {STORY_POINT_OPTIONS.map(pt => (
              <button type="button" key={pt} className={storyPoints === pt ? 'chip active' : 'chip'} onClick={() => setStoryPoints(pt)}>{pt}</button>
            ))}
          </div>
        </div>
        <label>Due date (opsional)<input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} /></label>
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>Batal</button>
          <button className="primary" type="submit">Buat Item</button>
        </div>
      </form>
    </div>
  )
}
