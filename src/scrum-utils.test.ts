import { describe, expect, it } from 'vitest'
import {
  buildSprintBurndown,
  buildVelocityData,
  checkWipExceeded,
  computeFlowMetrics,
  getTaskBlockers,
  isTaskBlocked,
  sprintDaysRemaining,
} from './scrum-utils'
import type { Sprint, Task } from './types'

const makeTask = (overrides: Partial<Task> = {}): Task => ({
  id: 't1',
  task_key: 'WEB-101',
  title: 'Sample Story',
  description: '',
  project_id: 'p1',
  sprint_id: 's1',
  issue_type: 'Story',
  story_points: 5,
  rank: 0,
  priority: 'Medium',
  status: 'To Do',
  due_date: '2026-12-31',
  created_at: '2026-12-01',
  ...overrides,
})

const makeSprint = (overrides: Partial<Sprint> = {}): Sprint => ({
  id: 's1',
  project_id: 'p1',
  name: 'Sprint 1',
  goal: 'Deliver MVP',
  status: 'active',
  start_date: '2026-12-01',
  end_date: '2026-12-05',
  retrospective_notes: '',
  created_at: '2026-12-01',
  ...overrides,
})

describe('scrum utilities', () => {
  it('detects blocked tasks when dependencies are not Done', () => {
    const depOpen = makeTask({ id: 'd1', status: 'In Progress' })
    const depDone = makeTask({ id: 'd2', status: 'Done' })
    const blockedTask = makeTask({ id: 't2', dependencies: ['d1', 'd2'] })
    const clearTask = makeTask({ id: 't3', dependencies: ['d2'] })

    expect(isTaskBlocked(blockedTask, [depOpen, depDone, blockedTask])).toBe(true)
    expect(getTaskBlockers(blockedTask, [depOpen, depDone, blockedTask]).map(t => t.id)).toEqual(['d1'])
    expect(isTaskBlocked(clearTask, [depOpen, depDone, clearTask])).toBe(false)
  })

  it('checks WIP limits for In Progress and In Review columns', () => {
    const limits = { 'In Progress': 3, 'In Review': 2 }
    expect(checkWipExceeded('In Progress', 3, limits)).toEqual({ limit: 3, exceeded: false })
    expect(checkWipExceeded('In Progress', 4, limits)).toEqual({ limit: 3, exceeded: true })
    expect(checkWipExceeded('In Review', 3, limits)).toEqual({ limit: 2, exceeded: true })
    expect(checkWipExceeded('To Do', 10, limits)).toEqual({ exceeded: false })
  })

  it('builds sprint burndown with ideal slope and actual remaining points', () => {
    const sprint = makeSprint({ start_date: '2026-12-01', end_date: '2026-12-05', status: 'active' })
    const tasks = [
      makeTask({ id: 'a', story_points: 5, status: 'Done', completed_at: '2026-12-02' }),
      makeTask({ id: 'b', story_points: 3, status: 'In Progress' }),
    ]
    const points = buildSprintBurndown(sprint, tasks, new Date('2026-12-03T12:00:00'))
    expect(points).toHaveLength(5)
    expect(points[0].ideal).toBe(8)
    expect(points[4].ideal).toBe(0)
    expect(points[0].actual).toBe(8) // Dec 1: none completed yet
    expect(points[1].actual).toBe(3) // Dec 2: 5 pts done, 3 remaining
    expect(points[2].actual).toBe(3) // Dec 3: today
    expect(points[3].actual).toBeNull() // Dec 4: future day
  })

  it('builds velocity per sprint across completed and active sprints only', () => {
    const sprints: Sprint[] = [
      makeSprint({ id: 's1', name: 'Sprint 1', status: 'completed' }),
      makeSprint({ id: 's2', name: 'Sprint 2', status: 'active' }),
      makeSprint({ id: 's3', name: 'Sprint 3', status: 'planned' }),
    ]
    const tasks: Task[] = [
      makeTask({ id: 't1', sprint_id: 's1', story_points: 5, status: 'Done' }),
      makeTask({ id: 't2', sprint_id: 's1', story_points: 3, status: 'To Do' }),
      makeTask({ id: 't3', sprint_id: 's2', story_points: 8, status: 'Done' }),
      makeTask({ id: 't4', sprint_id: 's3', story_points: 5, status: 'To Do' }),
    ]
    const velocity = buildVelocityData(sprints, tasks)
    expect(velocity).toHaveLength(2)
    expect(velocity[0]).toMatchObject({ committedPoints: 8, completedPoints: 5, committedTasks: 2, completedTasks: 1 })
    expect(velocity[1]).toMatchObject({ committedPoints: 8, completedPoints: 8 })
  })

  it('computes average cycle time and lead time in days', () => {
    const tasks = [
      makeTask({ id: 't1', status: 'Done', story_points: 3, created_at: '2026-12-01', started_at: '2026-12-02', completed_at: '2026-12-04' }),
      makeTask({ id: 't2', status: 'Done', story_points: 5, created_at: '2026-12-01', started_at: '2026-12-03', completed_at: '2026-12-07' }),
      makeTask({ id: 't3', status: 'In Progress', story_points: 8 }),
    ]
    const metrics = computeFlowMetrics(tasks)
    expect(metrics.completedCount).toBe(2)
    expect(metrics.totalStoryPointsDone).toBe(8)
    expect(metrics.avgCycleDays).toBe(3) // (2 + 4) / 2
    expect(metrics.avgLeadDays).toBe(4.5) // (3 + 6) / 2
  })

  it('calculates remaining days in sprint', () => {
    const sprint = makeSprint({ end_date: '2026-12-10' })
    expect(sprintDaysRemaining(sprint, new Date('2026-12-05T10:00:00'))).toBe(5)
    expect(sprintDaysRemaining(sprint, new Date('2026-12-12T10:00:00'))).toBe(-2)
  })
})
