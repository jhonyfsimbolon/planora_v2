import { useState } from 'react'
import {
  AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, ChevronRight,
  Flag, Play, Plus, Trash2, UserPlus,
} from 'lucide-react'
import { isTaskBlocked, sprintDaysRemaining, taskPoints } from '../scrum-utils'
import type { IssueType, Sprint, Task, User } from '../types'

const ISSUE_TYPES: IssueType[] = ['Story', 'Task', 'Bug', 'Spike', 'Epic']

export function BacklogView({
  projectId,
  sprints,
  tasks,
  allTasks,
  users,
  currentUser,
  onTaskClick,
  onQuickAdd,
  onMoveTaskSprint,
  onRankTask,
  onSelfAssign,
  onCreateSprint,
  onEditSprint,
  onStartSprint,
  onCompleteSprint,
  onDeleteSprint,
  onUpdateRetro,
}: {
  projectId: string
  sprints: Sprint[]
  tasks: Task[]
  allTasks: Task[]
  users: User[]
  currentUser: User
  onTaskClick: (t: Task) => void
  onQuickAdd: (title: string, issueType: IssueType, storyPoints: number | undefined, sprintId: string | null) => void
  onMoveTaskSprint: (task: Task, sprintId: string | null) => void
  onRankTask: (groupTasks: Task[], index: number, direction: -1 | 1) => void
  onSelfAssign: (task: Task) => void
  onCreateSprint: () => void
  onEditSprint: (sprint: Sprint) => void
  onStartSprint: (sprint: Sprint) => void
  onCompleteSprint: (sprint: Sprint) => void
  onDeleteSprint: (sprint: Sprint) => void
  onUpdateRetro: (sprint: Sprint, notes: string) => void
}) {
  const [quickTitle, setQuickTitle] = useState('')
  const [quickType, setQuickType] = useState<IssueType>('Story')
  const [quickPoints, setQuickPoints] = useState<string>('3')
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [showCompleted, setShowCompleted] = useState(false)
  const [editingRetroId, setEditingRetroId] = useState<string | null>(null)
  const [retroDraft, setRetroDraft] = useState('')

  const canManageSprints = currentUser.role !== 'member'
  const projectSprints = sprints.filter(s => s.project_id === projectId)
  const openSprints = projectSprints
    .filter(s => s.status !== 'completed')
    .sort((a, b) => (a.status === 'active' ? -1 : b.status === 'active' ? 1 : a.created_at.localeCompare(b.created_at)))
  const completedSprints = projectSprints.filter(s => s.status === 'completed').reverse()
  const hasActiveSprint = openSprints.some(s => s.status === 'active')

  const filterByType = (list: Task[]) =>
    (typeFilter === 'all' ? list : list.filter(t => t.issue_type === typeFilter))
      .slice()
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))

  const backlogTasks = filterByType(tasks.filter(t => !t.sprint_id))
  const backlogPoints = backlogTasks.reduce((s, t) => s + taskPoints(t), 0)

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickTitle.trim()) return
    onQuickAdd(quickTitle.trim(), quickType, quickPoints ? Number(quickPoints) : undefined, null)
    setQuickTitle('')
  }

  const renderTaskRow = (task: Task, index: number, list: Task[]) => {
    const owner = users.find(u => u.id === task.owner_id)
    const blocked = isTaskBlocked(task, allTasks)
    return (
      <div key={task.id} className="backlog-row" onClick={() => onTaskClick(task)}>
        <div className="backlog-rank-controls" onClick={e => e.stopPropagation()}>
          <button type="button" title="Naikkan prioritas" disabled={index === 0} onClick={() => onRankTask(list, index, -1)}>
            <ArrowUp size={13} />
          </button>
          <button type="button" title="Turunkan prioritas" disabled={index === list.length - 1} onClick={() => onRankTask(list, index, 1)}>
            <ArrowDown size={13} />
          </button>
        </div>
        <span className={`type-chip type-${task.issue_type.toLowerCase()}`}>{task.issue_type}</span>
        <span className="backlog-key">{task.task_key}</span>
        <div className="backlog-title">
          <b>{task.title}</b>
          {blocked && <span className="blocked-pill"><AlertTriangle size={11} />Blocked</span>}
        </div>
        <span className="points-badge">{task.story_points ? `${task.story_points} pts` : '—'}</span>
        <span className={`status-pill status-${task.status.toLowerCase().replace(/\s+/g, '-')}`}>{task.status}</span>
        <div className="backlog-owner" onClick={e => e.stopPropagation()}>
          {owner ? (
            <span className="owner-pill" title={owner.name}><i className="avatar tiny">{owner.name.slice(0, 1)}</i>{owner.name.split(' ')[0]}</span>
          ) : (
            <button type="button" className="self-assign-btn" onClick={() => onSelfAssign(task)}>
              <UserPlus size={12} />Ambil
            </button>
          )}
        </div>
        <div className="backlog-move" onClick={e => e.stopPropagation()}>
          <select
            aria-label={`Pindahkan ${task.task_key}`}
            value={task.sprint_id || ''}
            onChange={e => onMoveTaskSprint(task, e.target.value || null)}
          >
            <option value="">Backlog</option>
            {openSprints.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>
    )
  }

  return (
    <div className="backlog-container">
      <div className="backlog-header-bar">
        <div className="backlog-type-filters">
          <button type="button" className={typeFilter === 'all' ? 'chip active' : 'chip'} onClick={() => setTypeFilter('all')}>Semua Tipe</button>
          {ISSUE_TYPES.map(t => (
            <button type="button" key={t} className={typeFilter === t ? 'chip active' : 'chip'} onClick={() => setTypeFilter(t)}>{t}</button>
          ))}
        </div>
        {canManageSprints && (
          <button type="button" className="primary" onClick={onCreateSprint}>
            <Plus size={15} />Buat Sprint Baru
          </button>
        )}
      </div>

      {/* Active & Planned Sprints */}
      {openSprints.map(sprint => {
        const sprintTasks = filterByType(tasks.filter(t => t.sprint_id === sprint.id))
        const totalPts = sprintTasks.reduce((s, t) => s + taskPoints(t), 0)
        const donePts = sprintTasks.filter(t => t.status === 'Done').reduce((s, t) => s + taskPoints(t), 0)
        const daysLeft = sprintDaysRemaining(sprint)
        return (
          <section key={sprint.id} className={`sprint-box ${sprint.status}`}>
            <div className="sprint-box-head">
              <div>
                <div className="sprint-title-row">
                  <span className={`sprint-status-badge ${sprint.status}`}>
                    {sprint.status === 'active' ? 'ACTIVE SPRINT' : 'PLANNED'}
                  </span>
                  <h3>{sprint.name}</h3>
                  <span className="sprint-meta">
                    {sprint.start_date || '—'} → {sprint.end_date || '—'}
                    {sprint.status === 'active' && daysLeft !== null && (
                      <> · {daysLeft < 0 ? `Lewat ${Math.abs(daysLeft)} hari` : `${daysLeft} hari tersisa`}</>
                    )}
                  </span>
                </div>
                {sprint.goal && <p className="sprint-goal"><Flag size={13} />{sprint.goal}</p>}
              </div>
              <div className="sprint-head-actions">
                <span className="sprint-pts-summary">
                  <b>{donePts}/{totalPts} pts</b> ({sprintTasks.length} item)
                </span>
                {canManageSprints && sprint.status === 'planned' && (
                  <button
                    type="button"
                    className="primary"
                    disabled={hasActiveSprint}
                    title={hasActiveSprint ? 'Selesaikan sprint aktif terlebih dahulu' : 'Mulai sprint ini'}
                    onClick={() => onStartSprint(sprint)}
                  >
                    <Play size={14} />Start Sprint
                  </button>
                )}
                {canManageSprints && sprint.status === 'active' && (
                  <button type="button" className="primary" onClick={() => onCompleteSprint(sprint)}>
                    <CheckCircle2 size={14} />Complete Sprint
                  </button>
                )}
                {canManageSprints && (
                  <>
                    <button type="button" className="secondary" onClick={() => onEditSprint(sprint)}>Edit</button>
                    <button type="button" className="icon-button danger-text" title="Hapus sprint" onClick={() => onDeleteSprint(sprint)}>
                      <Trash2 size={15} />
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="backlog-list">
              {sprintTasks.length
                ? sprintTasks.map((t, i) => renderTaskRow(t, i, sprintTasks))
                : <div className="backlog-empty">Belum ada item di sprint ini. Pindahkan item dari Product Backlog di bawah.</div>}
            </div>
          </section>
        )
      })}

      {/* Product Backlog */}
      <section className="sprint-box backlog">
        <div className="sprint-box-head">
          <div>
            <div className="sprint-title-row">
              <h3>Product Backlog</h3>
              <span className="sprint-meta">{backlogTasks.length} item · {backlogPoints} story points</span>
            </div>
            <p className="sprint-goal">Susun prioritas backlog dari atas ke bawah, lalu masukkan ke Sprint saat Sprint Planning.</p>
          </div>
        </div>
        <form className="quick-backlog-form" onSubmit={handleQuickAdd}>
          <select value={quickType} onChange={e => setQuickType(e.target.value as IssueType)}>
            {ISSUE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <input
            value={quickTitle}
            onChange={e => setQuickTitle(e.target.value)}
            placeholder="Tambah User Story, Bug, atau Task cepat ke Product Backlog..."
          />
          <select value={quickPoints} onChange={e => setQuickPoints(e.target.value)} aria-label="Story points">
            <option value="">Pts</option>
            {[1, 2, 3, 5, 8, 13, 21].map(p => <option key={p} value={p}>{p} pts</option>)}
          </select>
          <button type="submit" className="primary"><Plus size={15} />Tambah</button>
        </form>
        <div className="backlog-list">
          {backlogTasks.length
            ? backlogTasks.map((t, i) => renderTaskRow(t, i, backlogTasks))
            : <div className="backlog-empty">Product Backlog kosong. Tambahkan item baru di atas.</div>}
        </div>
      </section>

      {/* Completed Sprints & Retrospective Archive */}
      {completedSprints.length > 0 && (
        <section className="sprint-box completed-archive">
          <button type="button" className="archive-toggle" onClick={() => setShowCompleted(v => !v)}>
            {showCompleted ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            <b>Riwayat Sprint Selesai &amp; Retrospective ({completedSprints.length})</b>
          </button>
          {showCompleted && (
            <div className="archive-list">
              {completedSprints.map(sprint => {
                const stasks = tasks.filter(t => t.sprint_id === sprint.id)
                const donePts = stasks.filter(t => t.status === 'Done').reduce((s, t) => s + taskPoints(t), 0)
                return (
                  <div key={sprint.id} className="archive-item">
                    <div className="archive-item-head">
                      <div>
                        <b>{sprint.name}</b>
                        <small>{sprint.start_date} → {sprint.end_date} · Selesai: {sprint.completed_at || '—'} · Velocity: {donePts} pts ({stasks.length} item)</small>
                      </div>
                      {canManageSprints && editingRetroId !== sprint.id && (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => { setEditingRetroId(sprint.id); setRetroDraft(sprint.retrospective_notes || '') }}
                        >
                          Edit Retro
                        </button>
                      )}
                    </div>
                    {sprint.goal && <p className="sprint-goal"><Flag size={12} />Goal: {sprint.goal}</p>}
                    {editingRetroId === sprint.id ? (
                      <div className="retro-edit-box">
                        <textarea value={retroDraft} onChange={e => setRetroDraft(e.target.value)} placeholder="Catatan Sprint Retrospective..." />
                        <div className="retro-edit-actions">
                          <button type="button" className="secondary" onClick={() => setEditingRetroId(null)}>Batal</button>
                          <button
                            type="button"
                            className="primary"
                            onClick={() => { onUpdateRetro(sprint, retroDraft); setEditingRetroId(null) }}
                          >
                            Simpan Catatan
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="retro-notes">
                        <b>Catatan Retrospective:</b>
                        <p>{sprint.retrospective_notes || 'Belum ada catatan retrospective.'}</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
