import { localDateKey } from './date-utils'
import type { Sprint, Status, Task, WipLimits } from './types'

export const STORY_POINT_OPTIONS = [1, 2, 3, 5, 8, 13, 21] as const

export function taskPoints(task: Pick<Task, 'story_points'>): number {
  return typeof task.story_points === 'number' && task.story_points > 0 ? task.story_points : 0
}

export function getTaskBlockers(task: Task, allTasks: Task[]): Task[] {
  const deps = task.dependencies || []
  if (!deps.length) return []
  return allTasks.filter(candidate => deps.includes(candidate.id) && candidate.status !== 'Done')
}

export function isTaskBlocked(task: Task, allTasks: Task[]): boolean {
  return getTaskBlockers(task, allTasks).length > 0
}

export function checkWipExceeded(status: Status, count: number, wipLimits?: WipLimits): { limit?: number; exceeded: boolean } {
  if (status !== 'In Progress' && status !== 'In Review') return { exceeded: false }
  const limit = wipLimits?.[status]
  if (!limit || limit <= 0) return { exceeded: false }
  return { limit, exceeded: count > limit }
}

export interface BurndownPoint {
  day: string
  dateKey: string
  ideal: number
  actual: number | null
}

export function buildSprintBurndown(sprint: Sprint, sprintTasks: Task[], today: Date = new Date()): BurndownPoint[] {
  if (!sprint.start_date || !sprint.end_date) return []
  const start = new Date(`${sprint.start_date}T00:00:00`)
  const end = new Date(`${sprint.end_date}T00:00:00`)
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return []

  const totalDays = Math.min(Math.max(Math.round((end.getTime() - start.getTime()) / 86400000) + 1, 2), 45)
  const usePoints = sprintTasks.some(t => taskPoints(t) > 0)
  const weight = (t: Task) => (usePoints ? taskPoints(t) : 1)
  const totalScope = sprintTasks.reduce((sum, t) => sum + weight(t), 0)

  const todayNorm = new Date(today)
  todayNorm.setHours(0, 0, 0, 0)
  const todayKey = localDateKey(todayNorm)

  return Array.from({ length: totalDays }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const key = localDateKey(date)
    const ideal = Number((totalScope - (totalScope * index) / (totalDays - 1)).toFixed(1))

    let actual: number | null = null
    if (sprint.status === 'completed' || key <= todayKey) {
      const doneByDay = sprintTasks
        .filter(t => {
          if (t.status !== 'Done') return false
          const doneDate = t.completed_at
            ? localDateKey(t.completed_at)
            : localDateKey((t.status_history || []).find(e => e.status === 'Done')?.at || '')
          return Boolean(doneDate) && doneDate <= key
        })
        .reduce((sum, t) => sum + weight(t), 0)
      actual = Math.max(0, Number((totalScope - doneByDay).toFixed(1)))
    }

    return {
      day: date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
      dateKey: key,
      ideal,
      actual,
    }
  })
}

export interface VelocityPoint {
  sprintId: string
  name: string
  status: Sprint['status']
  committedPoints: number
  completedPoints: number
  committedTasks: number
  completedTasks: number
}

export function buildVelocityData(sprints: Sprint[], tasks: Task[]): VelocityPoint[] {
  return sprints
    .filter(s => s.status === 'completed' || s.status === 'active')
    .map(sprint => {
      const sprintTasks = tasks.filter(t => t.sprint_id === sprint.id)
      const doneTasks = sprintTasks.filter(t => t.status === 'Done')
      return {
        sprintId: sprint.id,
        name: sprint.name.length > 18 ? `${sprint.name.slice(0, 18)}…` : sprint.name,
        status: sprint.status,
        committedPoints: sprintTasks.reduce((sum, t) => sum + taskPoints(t), 0),
        completedPoints: doneTasks.reduce((sum, t) => sum + taskPoints(t), 0),
        committedTasks: sprintTasks.length,
        completedTasks: doneTasks.length,
      }
    })
}

export interface FlowMetrics {
  avgCycleDays: number | null
  avgLeadDays: number | null
  completedCount: number
  totalStoryPointsDone: number
}

export function computeFlowMetrics(tasks: Task[]): FlowMetrics {
  const doneTasks = tasks.filter(t => t.status === 'Done')
  const cycleValues: number[] = []
  const leadValues: number[] = []

  for (const task of doneTasks) {
    const completedAt = task.completed_at ? new Date(task.completed_at) : null
    if (!completedAt || isNaN(completedAt.getTime())) continue

    if (task.started_at) {
      const startedAt = new Date(task.started_at)
      if (!isNaN(startedAt.getTime()) && completedAt >= startedAt) {
        cycleValues.push((completedAt.getTime() - startedAt.getTime()) / 86400000)
      }
    }
    if (task.created_at) {
      const createdAt = new Date(task.created_at)
      if (!isNaN(createdAt.getTime()) && completedAt >= createdAt) {
        leadValues.push((completedAt.getTime() - createdAt.getTime()) / 86400000)
      }
    }
  }

  const avg = (arr: number[]) => (arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : null)

  return {
    avgCycleDays: avg(cycleValues),
    avgLeadDays: avg(leadValues),
    completedCount: doneTasks.length,
    totalStoryPointsDone: doneTasks.reduce((sum, t) => sum + taskPoints(t), 0),
  }
}

export function sprintDaysRemaining(sprint: Sprint, today: Date = new Date()): number | null {
  if (!sprint.end_date) return null
  const end = new Date(`${sprint.end_date}T00:00:00`)
  if (isNaN(end.getTime())) return null
  const now = new Date(today)
  now.setHours(0, 0, 0, 0)
  return Math.ceil((end.getTime() - now.getTime()) / 86400000)
}
