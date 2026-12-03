import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Circle, Clock, Plus, Trash2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, Input, Skeleton } from '@/components/ui/Primitives'
import { useToast } from '@/context/ToastContext'
import { extractApiError, goalsApi, tasksApi } from '@/services/api'
import type { Goal, PriorityType, Task } from '@/types'

const PRIORITY_STYLE: Record<PriorityType, string> = {
  urgent: 'bg-rose-50 text-rose-700 border-rose-200',
  high: 'bg-amber-50 text-amber-700 border-amber-200',
  medium: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
}

export function TasksPage() {
  const { toast } = useToast()
  const [tasks, setTasks] = useState<Task[]>([])
  const [goals, setGoals] = useState<Goal[]>([])
  const [loading, setLoading] = useState(true)
  const [filterGoal, setFilterGoal] = useState('')
  const [filterStatus, setFilterStatus] = useState('')

  const [title, setTitle] = useState('')
  const [goalId, setGoalId] = useState('')
  const [priority, setPriority] = useState<PriorityType>('medium')
  const [estimatedMinutes, setEstimatedMinutes] = useState(30)
  const [dueDate, setDueDate] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [tList, gList] = await Promise.all([
        tasksApi.list({
          goal_id: filterGoal || undefined,
          status: filterStatus || undefined,
        }),
        goalsApi.list(),
      ])
      setTasks(tList)
      setGoals(gList)
    } catch (err) {
      toast('Failed to load tasks', { description: extractApiError(err), variant: 'error' })
    } finally {
      setLoading(false)
    }
  }, [filterGoal, filterStatus, toast])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setSubmitting(true)
    try {
      await tasksApi.create({
        title: title.trim(),
        goal_id: goalId || null,
        priority,
        estimated_minutes: Number(estimatedMinutes) || 30,
        due_date: dueDate || null,
      })
      setTitle('')
      setDueDate('')
      toast('Task added', { variant: 'success' })
      await loadData()
    } catch (err) {
      toast('Could not add task', { description: extractApiError(err), variant: 'error' })
    } finally {
      setSubmitting(false)
    }
  }

  const toggleComplete = async (task: Task) => {
    const nextStatus = task.status === 'completed' ? 'todo' : 'completed'
    try {
      const updated = await tasksApi.update(task.id, { status: nextStatus })
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)))
    } catch (err) {
      toast('Failed to update task', { description: extractApiError(err), variant: 'error' })
    }
  }

  const removeTask = async (id: string) => {
    try {
      await tasksApi.remove(id)
      setTasks((prev) => prev.filter((t) => t.id !== id))
      toast('Task removed', { variant: 'info' })
    } catch (err) {
      toast('Failed to delete task', { description: extractApiError(err), variant: 'error' })
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Tasks</h1>
        <p className="text-sm text-slate-500">
          Break goals into actionable prioritized tasks and associate them with Focus sessions.
        </p>
      </div>

      {/* Quick Create Task */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Add Task</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <Input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What needs to get done?"
              />
            </div>
            <div className="sm:col-span-3">
              <select
                value={goalId}
                onChange={(e) => setGoalId(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">No linked goal</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityType)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="low">Low Priority</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="sm:col-span-1">
              <Input
                type="number"
                min={5}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                title="Estimated minutes"
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={submitting} className="w-full">
                <Plus className="h-4 w-4" /> Add
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={filterGoal}
          onChange={(e) => setFilterGoal(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium"
        >
          <option value="">All Goals</option>
          {goals.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium"
        >
          <option value="">All Statuses</option>
          <option value="todo">To Do</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      {/* Task List */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-14" />
              ))}
            </div>
          ) : tasks.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No tasks match your filters. Add a task above to organize your next focus block.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {tasks.map((t) => {
                const done = t.status === 'completed'
                return (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void toggleComplete(t)}
                        className="text-slate-400 transition-colors hover:text-indigo-600"
                        aria-label={done ? 'Mark incomplete' : 'Mark complete'}
                      >
                        {done ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                        ) : (
                          <Circle className="h-5 w-5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm font-semibold ${
                            done ? 'text-slate-400 line-through' : 'text-slate-900'
                          }`}
                        >
                          {t.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {t.goal_title && (
                            <span className="font-medium text-indigo-600">{t.goal_title}</span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> Est. {t.estimated_minutes}m
                            {t.actual_minutes > 0 ? ` · Logged ${t.actual_minutes}m` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge className={`capitalize ${PRIORITY_STYLE[t.priority]}`}>
                        {t.priority}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => void removeTask(t.id)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Delete task"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
