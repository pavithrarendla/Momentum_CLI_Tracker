import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calendar, Edit2, Plus, Sparkles, Target, Trash2, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, Input, Progress, Skeleton } from '@/components/ui/Primitives'
import { useToast } from '@/context/ToastContext'
import { extractApiError, goalsApi } from '@/services/api'
import type { CategoryType, Goal } from '@/types'
import { CATEGORY_META } from '@/utils/format'

const COLORS = ['#6366F1', '#10B981', '#0EA5E9', '#8B5CF6', '#F59E0B', '#EC4899']

export function GoalsPage() {
  const { toast } = useToast()
  const [goals, setGoals] = useState<Goal[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Goal | null>(null)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<CategoryType>('development')
  const [targetHours, setTargetHours] = useState(20)
  const [completedHours, setCompletedHours] = useState(0)
  const [deadline, setDeadline] = useState('')
  const [color, setColor] = useState('#6366F1')
  const [submitting, setSubmitting] = useState(false)

  const loadGoals = useCallback(async () => {
    setLoading(true)
    try {
      const data = await goalsApi.list()
      setGoals(data)
    } catch (err) {
      toast('Failed to load goals', { description: extractApiError(err), variant: 'error' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void loadGoals()
  }, [loadGoals])

  const openCreate = () => {
    setEditing(null)
    setTitle('')
    setDescription('')
    setCategory('development')
    setTargetHours(20)
    setCompletedHours(0)
    setDeadline('')
    setColor('#6366F1')
    setShowForm(true)
  }

  const openEdit = (g: Goal) => {
    setEditing(g)
    setTitle(g.title)
    setDescription(g.description)
    setCategory(g.category)
    setTargetHours(g.target_hours)
    setCompletedHours(g.completed_hours)
    setDeadline(g.deadline || '')
    setColor(g.color || '#6366F1')
    setShowForm(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      if (editing) {
        await goalsApi.update(editing.id, {
          title: title.trim(),
          description: description.trim(),
          category,
          target_hours: Number(targetHours),
          completed_hours: Number(completedHours),
          deadline: deadline || null,
          color,
        })
        toast('Goal updated', { variant: 'success' })
      } else {
        await goalsApi.create({
          title: title.trim(),
          description: description.trim(),
          category,
          target_hours: Number(targetHours),
          deadline: deadline || null,
          color,
        })
        toast('Goal created', { variant: 'success' })
      }
      setShowForm(false)
      await loadGoals()
    } catch (err) {
      toast('Could not save goal', { description: extractApiError(err), variant: 'error' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await goalsApi.remove(id)
      setGoals((prev) => prev.filter((g) => g.id !== id))
      toast('Goal deleted', { variant: 'info' })
    } catch (err) {
      toast('Failed to delete goal', { description: extractApiError(err), variant: 'error' })
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">My Goals</h1>
          <p className="text-sm text-slate-500">
            Track measurable target hours, deadlines, and sub-task completion.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/dashboard/ai">
            <Button variant="outline">
              <Sparkles className="h-4 w-4 text-indigo-600" /> AI Goal Planner
            </Button>
          </Link>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New Goal
          </Button>
        </div>
      </div>

      {showForm && (
        <Card className="border-indigo-200 shadow-md">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{editing ? 'Edit Goal' : 'Create New Goal'}</CardTitle>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Goal Title</label>
                <Input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Learn Backend Development"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Key milestones and definition of done"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CategoryType)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  {Object.entries(CATEGORY_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Target Hours</label>
                <Input
                  type="number"
                  min={1}
                  step="0.5"
                  required
                  value={targetHours}
                  onChange={(e) => setTargetHours(Number(e.target.value))}
                />
              </div>
              {editing && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Completed Hours</label>
                  <Input
                    type="number"
                    min={0}
                    step="0.25"
                    value={completedHours}
                    onChange={(e) => setCompletedHours(Number(e.target.value))}
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Deadline</label>
                <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Accent Color</label>
                <div className="flex gap-2">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`h-7 w-7 rounded-full transition-transform ${
                        color === c ? 'scale-110 ring-2 ring-slate-900 ring-offset-2' : ''
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Select color ${c}`}
                    />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {editing ? 'Save Changes' : 'Create Goal'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-48" />
          ))}
        </div>
      ) : goals.length === 0 ? (
        <Card className="p-12 text-center">
          <Target className="mx-auto h-10 w-10 text-indigo-400" />
          <h3 className="mt-3 font-display text-lg font-bold text-slate-900">No goals yet</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Create your first goal with target hours and deadlines, or let the AI Goal Planner break
            down a 30-day roadmap for you.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Create Goal
            </Button>
            <Link to="/dashboard/ai">
              <Button variant="outline">Try AI Goal Planner</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {goals.map((g) => {
            const meta = CATEGORY_META[g.category] || CATEGORY_META.development
            return (
              <Card key={g.id} className="flex flex-col justify-between transition-shadow hover:shadow-md">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <Badge className={`${meta.bg} ${meta.text} ${meta.border}`}>{meta.label}</Badge>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(g)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        aria-label="Edit goal"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(g.id)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Delete goal"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-3 font-display text-lg font-bold text-slate-900">{g.title}</h3>
                  {g.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{g.description}</p>
                  )}

                  <div className="mt-5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-slate-600">
                        {g.completed_hours}h / {g.target_hours}h
                      </span>
                      <span className="font-mono text-indigo-600">{g.progress_percent}%</span>
                    </div>
                    <Progress value={g.progress_percent} barColor={g.color} className="mt-2" />
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span>
                      Tasks: {g.tasks_completed}/{g.tasks_total}
                    </span>
                    {g.deadline ? (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" /> {g.deadline}
                      </span>
                    ) : (
                      <span className="capitalize">{g.status}</span>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
