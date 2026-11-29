'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { notify } from '@/lib/ui/toast';
import type { StudyTaskStatus, StudyTaskType } from '@/types/domain';
import { TASK_TYPE_LABELS, type StudyTaskItem } from './types';

export function StudyTaskDialog({
  open,
  onOpenChange,
  planId,
  editingTask,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planId: string;
  editingTask: StudyTaskItem | null;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [taskType, setTaskType] = useState<StudyTaskType>('learn_topic');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [priorityRank, setPriorityRank] = useState('1');
  const [status, setStatus] = useState<StudyTaskStatus>('pending');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      if (editingTask) {
        setTitle(editingTask.title);
        setTaskType(editingTask.taskType);
        setScheduledDate(editingTask.scheduledDateKey || editingTask.scheduledDate.slice(0, 10));
        setDurationMinutes(String(editingTask.durationMinutes));
        setPriorityRank(String(editingTask.priorityRank));
        setStatus(editingTask.status);
        setDescription(editingTask.description ?? '');
      } else {
        setTitle('');
        setTaskType('learn_topic');
        setScheduledDate(new Date().toISOString().slice(0, 10));
        setDurationMinutes('45');
        setPriorityRank('1');
        setStatus('pending');
        setDescription('');
      }
    }
  }, [open, editingTask]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 2) {
      notify.warning('Task title must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        taskType,
        scheduledDate,
        durationMinutes: Math.max(10, Math.min(360, Number(durationMinutes) || 45)),
        priorityRank: Math.max(1, Math.min(100, Number(priorityRank) || 1)),
        description: description.trim() || undefined,
        ...(editingTask ? { status } : {}),
      };

      const res = await fetch(
        editingTask
          ? `/api/v1/study-tasks/${editingTask.id}`
          : `/api/v1/study-plans/${planId}`,
        {
          method: editingTask ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        },
      );

      if (!res.ok) {
        const json = await res.json().catch(() => null);
        notify.error(json?.error?.message ?? 'Unable to save study task.');
        return;
      }

      notify.success(editingTask ? 'Study task updated.' : 'Study task added to roadmap.');
      onOpenChange(false);
      await onSaved();
    } catch {
      notify.error('Network error while saving study task.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editingTask ? 'Edit Study Task' : 'Add Study Task'}</DialogTitle>
          <DialogDescription>
            Customize schedule date, task type, duration, and priority.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="task-title">Task Title</Label>
            <Input
              id="task-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Solve Wave Interference Problems"
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Task Type</Label>
              <Select
                value={taskType}
                onValueChange={(v) => setTaskType(v as StudyTaskType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TASK_TYPE_LABELS).map(([k, labels]) => (
                    <SelectItem key={k} value={k}>
                      {labels.en}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Scheduled Date</Label>
              <Input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Duration (mins)</Label>
              <Input
                type="number"
                min={10}
                max={360}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Priority Rank</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={priorityRank}
                onChange={(e) => setPriorityRank(e.target.value)}
              />
            </div>
            {editingTask ? (
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as StudyTaskStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="skipped">Skipped</SelectItem>
                    <SelectItem value="rescheduled">Rescheduled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label>Notes / Description</Label>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional study notes or chapter targets"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              <span>{editingTask ? 'Save Changes' : 'Add Task'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
