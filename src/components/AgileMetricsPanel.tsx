import { useMemo, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { AlertTriangle, Clock, Gauge, TrendingDown } from 'lucide-react'
import {
  buildSprintBurndown,
  buildVelocityData,
  computeFlowMetrics,
  isTaskBlocked,
  taskPoints,
} from '../scrum-utils'
import type { Sprint, Task } from '../types'

export function AgileMetricsPanel({ sprints, tasks, allTasks }: {
  sprints: Sprint[]
  tasks: Task[]
  allTasks: Task[]
}) {
  const selectableSprints = useMemo(
    () => sprints.filter(s => s.status === 'active' || s.status === 'completed').reverse(),
    [sprints],
  )
  const defaultSprintId = useMemo(
    () => sprints.find(s => s.status === 'active')?.id || selectableSprints[0]?.id || '',
    [sprints, selectableSprints],
  )
  const [selectedSprintId, setSelectedSprintId] = useState(defaultSprintId)
  const activeSprint = selectableSprints.find(s => s.id === selectedSprintId) || selectableSprints[0]

  const burndownData = useMemo(() => {
    if (!activeSprint) return []
    const stasks = tasks.filter(t => t.sprint_id === activeSprint.id)
    return buildSprintBurndown(activeSprint, stasks)
  }, [activeSprint, tasks])

  const velocityData = useMemo(() => buildVelocityData(sprints, tasks), [sprints, tasks])
  const flowMetrics = useMemo(() => computeFlowMetrics(tasks), [tasks])
  const blockedCount = useMemo(
    () => tasks.filter(t => t.status !== 'Done' && isTaskBlocked(t, allTasks)).length,
    [tasks, allTasks],
  )

  const activeSprintTasks = activeSprint ? tasks.filter(t => t.sprint_id === activeSprint.id) : []
  const sprintTotalPts = activeSprintTasks.reduce((s, t) => s + taskPoints(t), 0)
  const sprintDonePts = activeSprintTasks.filter(t => t.status === 'Done').reduce((s, t) => s + taskPoints(t), 0)

  return (
    <div className="agile-metrics-section">
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#6c5ce716', color: '#6c5ce7' }}><Gauge /></div>
          <div>
            <span>Sprint Progress</span>
            <strong>{activeSprint ? `${sprintDonePts}/${sprintTotalPts} pts` : '—'}</strong>
            <small>{activeSprint ? activeSprint.name : 'Belum ada sprint aktif'}</small>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#0ea5e916', color: '#0ea5e9' }}><Clock /></div>
          <div>
            <span>Avg Cycle Time</span>
            <strong>{flowMetrics.avgCycleDays !== null ? `${flowMetrics.avgCycleDays} hr` : '—'}</strong>
            <small>In Progress → Done</small>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#10b98116', color: '#10b981' }}><TrendingDown /></div>
          <div>
            <span>Avg Lead Time</span>
            <strong>{flowMetrics.avgLeadDays !== null ? `${flowMetrics.avgLeadDays} hr` : '—'}</strong>
            <small>Dibuat → Done ({flowMetrics.totalStoryPointsDone} pts selesai)</small>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#ef444416', color: '#ef4444' }}><AlertTriangle /></div>
          <div>
            <span>Blocked Items</span>
            <strong>{blockedCount}</strong>
            <small>Tertahan dependency belum Done</small>
          </div>
        </div>
      </div>

      <div className="chart-grid agile-chart-grid">
        <section className="chart-card">
          <div className="card-head">
            <div>
              <h3>Sprint Burndown Chart</h3>
              <p>Sisa Story Points ideal vs aktual per hari sprint</p>
            </div>
            {selectableSprints.length > 0 && (
              <select
                className="compact-select"
                value={activeSprint?.id || ''}
                onChange={e => setSelectedSprintId(e.target.value)}
              >
                {selectableSprints.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            )}
          </div>
          {burndownData.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={burndownData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="day" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="ideal" name="Ideal" stroke="#94a3b8" strokeDasharray="5 5" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="actual" name="Aktual Tersisa" stroke="#6c5ce7" strokeWidth={2.5} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="empty-chart-box">Mulai sebuah Sprint dengan tanggal mulai &amp; selesai untuk melihat Burndown Chart.</div>
          )}
        </section>

        <section className="chart-card">
          <div className="card-head">
            <div>
              <h3>Sprint Velocity Chart</h3>
              <p>Perbandingan komitmen vs Story Points selesai per sprint</p>
            </div>
          </div>
          {velocityData.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={velocityData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="committedPoints" name="Komitmen (pts)" fill="#c7d2fe" radius={[5, 5, 0, 0]} />
                <Bar dataKey="completedPoints" name="Selesai (pts)" fill="#10b981" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="empty-chart-box">Belum ada data sprint aktif/selesai untuk menghitung Velocity.</div>
          )}
        </section>
      </div>
    </div>
  )
}
