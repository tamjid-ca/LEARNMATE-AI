'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Badge } from '@/components/ui/badge';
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
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { notify } from '@/lib/ui/toast';
import type { SupportedLanguage } from '@/types/domain';
import type {
  DeckSummaryItem,
  FlashcardItem,
  SavedNoteOption,
  SubjectOption,
  TopicOption,
} from './types';

export function DeckFormDialog({
  open,
  onOpenChange,
  editingDeck,
  isBn,
  subjectLabel,
  topicLabel,
  subjects,
  topics,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingDeck: DeckSummaryItem | null;
  isBn: boolean;
  subjectLabel: string;
  topicLabel: string;
  subjects: SubjectOption[];
  topics: TopicOption[];
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [collectionName, setCollectionName] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [subjectId, setSubjectId] = useState<string>('none');
  const [topicId, setTopicId] = useState<string>('none');
  const [initialFront, setInitialFront] = useState('');
  const [initialBack, setInitialBack] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      if (editingDeck) {
        setTitle(editingDeck.title);
        setCollectionName(editingDeck.collectionName ?? '');
        setDescription(editingDeck.description ?? '');
        setLanguage(editingDeck.language);
        setSubjectId(editingDeck.subjectId ?? 'none');
        setTopicId(editingDeck.topicId ?? 'none');
      } else {
        setTitle('');
        setCollectionName('');
        setDescription('');
        setLanguage(isBn ? 'bn' : 'en');
        setSubjectId('none');
        setTopicId('none');
        setInitialFront('');
        setInitialBack('');
      }
    }
  }, [open, editingDeck, isBn]);

  const filteredTopics =
    subjectId === 'none' ? topics : topics.filter((t) => t.subjectId === subjectId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 2) {
      notify.warning('Deck title must be at least 2 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim() || undefined,
        collectionName: collectionName.trim() || undefined,
        subjectId: subjectId !== 'none' ? subjectId : undefined,
        topicId: topicId !== 'none' ? topicId : undefined,
        language,
      };

      let res: Response;
      if (editingDeck) {
        res = await fetch(`/api/v1/flashcards/${editingDeck.id}?type=deck`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        });
      } else {
        const cards =
          initialFront.trim() && initialBack.trim()
            ? [{ front: initialFront.trim(), back: initialBack.trim() }]
            : [];
        res = await fetch('/api/v1/flashcards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            mode: 'manual',
            ...payload,
            cards,
          }),
        });
      }

      if (!res.ok) {
        const json = await res.json().catch(() => null);
        notify.error(json?.error?.message ?? 'Could not save flashcard deck.');
        return;
      }

      notify.success(editingDeck ? 'Deck updated.' : 'Created flashcard deck.');
      onOpenChange(false);
      await onSaved();
    } catch {
      notify.error('Network error while saving flashcard deck.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editingDeck
              ? isBn
                ? 'ডেক সম্পাদনা করুন'
                : 'Edit Flashcard Deck'
              : isBn
                ? 'নতুন ম্যানুয়াল ডেক তৈরি'
                : 'Create Manual Flashcard Deck'}
          </DialogTitle>
          <DialogDescription>
            {isBn
              ? 'ডেককে সংগ্রহ (Collection), বিষয় এবং টপিক অনুযায়ী সাজান।'
              : 'Organize cards cleanly by collection, subject, and curriculum topic.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="deck-title-input">Title</Label>
              <Input
                id="deck-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Organic Reactions & Reagents"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="deck-collection-input">Collection (Optional)</Label>
              <Input
                id="deck-collection-input"
                value={collectionName}
                onChange={(e) => setCollectionName(e.target.value)}
                placeholder="e.g. HSC Revision, Final Exam"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>{subjectLabel}</Label>
              <Select value={subjectId} onValueChange={setSubjectId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Any / General</SelectItem>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {isBn && s.nameBn ? s.nameBn : s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{topicLabel}</Label>
              <Select value={topicId} onValueChange={setTopicId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {filteredTopics.slice(0, 60).map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {isBn && t.titleBn ? t.titleBn : t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Language</Label>
              <Select
                value={language}
                onValueChange={(v) => setLanguage(v as SupportedLanguage)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="bn">বাংলা</SelectItem>
                  <SelectItem value="mixed">Bilingual</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="deck-desc-input">Description (Optional)</Label>
            <Input
              id="deck-desc-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short overview of cards in this deck"
            />
          </div>

          {!editingDeck ? (
            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-3">
              <Label className="text-xs font-semibold">
                Optional Starter Card (you can add more cards anytime)
              </Label>
              <Input
                value={initialFront}
                onChange={(e) => setInitialFront(e.target.value)}
                placeholder="Front prompt (optional)"
              />
              <Input
                value={initialBack}
                onChange={(e) => setInitialBack(e.target.value)}
                placeholder="Back answer (optional)"
              />
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              <span>{editingDeck ? 'Save Changes' : 'Create Deck'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AIDeckGenerateDialog({
  open,
  onOpenChange,
  isBn,
  subjectLabel,
  topicLabel,
  subjects,
  topics,
  savedNotes,
  initialTopicId,
  onGenerated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isBn: boolean;
  subjectLabel: string;
  topicLabel: string;
  subjects: SubjectOption[];
  topics: TopicOption[];
  savedNotes: SavedNoteOption[];
  initialTopicId?: string;
  onGenerated: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [collectionName, setCollectionName] = useState('');
  const [subjectId, setSubjectId] = useState('none');
  const [topicId, setTopicId] = useState(initialTopicId ?? 'none');
  const [savedNoteId, setSavedNoteId] = useState('none');
  const [cardCount, setCardCount] = useState('8');
  const [language, setLanguage] = useState<SupportedLanguage>(isBn ? 'bn' : 'en');
  const [customInstructions, setCustomInstructions] = useState('');
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (open && initialTopicId) {
      setTopicId(initialTopicId);
    }
  }, [open, initialTopicId]);

  const filteredTopics =
    subjectId === 'none' ? topics : topics.filter((t) => t.subjectId === subjectId);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (
      subjectId === 'none' &&
      topicId === 'none' &&
      savedNoteId === 'none' &&
      !customInstructions.trim()
    ) {
      notify.warning('Select a subject, topic, saved material, or enter custom instructions.');
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch('/api/v1/flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          mode: 'ai',
          title: title.trim() || undefined,
          collectionName: collectionName.trim() || undefined,
          subjectId: subjectId !== 'none' ? subjectId : undefined,
          topicId: topicId !== 'none' ? topicId : undefined,
          generatedContentId: savedNoteId !== 'none' ? savedNoteId : undefined,
          cardCount: Number(cardCount) || 8,
          language,
          customInstructions: customInstructions.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const json = await res.json().catch(() => null);
        notify.error(json?.error?.message ?? 'AI flashcard generation failed.');
        return;
      }

      notify.success('AI generated a new flashcard deck via AI Harness!');
      onOpenChange(false);
      await onGenerated();
    } catch {
      notify.error('Network error while generating AI flashcards.');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-[var(--primary)]" />
            <span>{isBn ? 'AI ফ্ল্যাশকার্ড ডেক তৈরি' : 'Generate AI Flashcard Deck'}</span>
          </DialogTitle>
          <DialogDescription>
            {isBn
              ? 'সিলেবাস, সংরক্ষিত নোট বা নিজস্ব নির্দেশনা থেকে সক্রিয় স্মরণের কার্ড তৈরি করুন।'
              : 'Synthesize active-recall cards from your syllabus, saved study materials, or custom focus.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleGenerate(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Deck Title (Optional)</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Auto-named if left blank"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Collection (Optional)</Label>
              <Input
                value={collectionName}
                onChange={(e) => setCollectionName(e.target.value)}
                placeholder="e.g. Midterm Recall"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{subjectLabel}</Label>
              <Select value={subjectId} onValueChange={setSubjectId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Any / General</SelectItem>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {isBn && s.nameBn ? s.nameBn : s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{topicLabel}</Label>
              <Select value={topicId} onValueChange={setTopicId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {filteredTopics.slice(0, 60).map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {isBn && t.titleBn ? t.titleBn : t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-1">
              <Label>Card Count</Label>
              <Select value={cardCount} onValueChange={setCardCount}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">5 cards</SelectItem>
                  <SelectItem value="8">8 cards</SelectItem>
                  <SelectItem value="12">12 cards</SelectItem>
                  <SelectItem value="20">20 cards</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-1">
              <Label>Language</Label>
              <Select
                value={language}
                onValueChange={(v) => setLanguage(v as SupportedLanguage)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="bn">বাংলা</SelectItem>
                  <SelectItem value="mixed">Bilingual</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-1">
              <Label>Study Note Source</Label>
              <Select value={savedNoteId} onValueChange={setSavedNoteId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Optional</SelectItem>
                  {savedNotes.slice(0, 30).map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Custom Focus / Instructions</Label>
            <Textarea
              rows={2}
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="e.g. Focus on equations, units, edge cases, and quick conceptual distinctions."
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={generating}>
              {generating ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              <span>{generating ? 'Generating...' : 'Generate Deck'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeckCardsDialog({
  open,
  onOpenChange,
  deck,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deck: DeckSummaryItem | null;
  onChanged: () => Promise<void>;
}) {
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [loadingCards, setLoadingCards] = useState(false);
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');
  const [newHint, setNewHint] = useState('');
  const [adding, setAdding] = useState(false);

  const loadCards = async (deckId: string) => {
    setLoadingCards(true);
    try {
      const res = await fetch(`/api/v1/flashcards/${deckId}`, { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        setCards(json.data?.cards ?? []);
      }
    } finally {
      setLoadingCards(false);
    }
  };

  useEffect(() => {
    if (open && deck) {
      void loadCards(deck.id);
    }
  }, [open, deck]);

  async function handleAddCard(e: React.FormEvent) {
    e.preventDefault();
    if (!deck || !newFront.trim() || !newBack.trim()) return;
    setAdding(true);
    try {
      const res = await fetch(`/api/v1/flashcards/${deck.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          front: newFront.trim(),
          back: newBack.trim(),
          hint: newHint.trim() || undefined,
        }),
      });
      if (!res.ok) {
        notify.error('Could not add flashcard.');
        return;
      }
      setNewFront('');
      setNewBack('');
      setNewHint('');
      notify.success('Added card to deck.');
      await loadCards(deck.id);
      await onChanged();
    } finally {
      setAdding(false);
    }
  }

  async function handleDeleteCard(cardId: string) {
    if (!deck) return;
    const res = await fetch(`/api/v1/flashcards/${cardId}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setCards((prev) => prev.filter((c) => c.id !== cardId));
      notify.success('Flashcard removed.');
      await onChanged();
    } else {
      notify.error('Unable to delete flashcard.');
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{deck?.title ?? 'Deck Cards'}</DialogTitle>
          <DialogDescription>
            Add, inspect, or remove flashcards in this deck.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => void handleAddCard(e)}
          className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5"
        >
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Input
              value={newFront}
              onChange={(e) => setNewFront(e.target.value)}
              placeholder="Front (Question / Concept)"
              required
            />
            <Input
              value={newBack}
              onChange={(e) => setNewBack(e.target.value)}
              placeholder="Back (Answer / Formula)"
              required
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={newHint}
              onChange={(e) => setNewHint(e.target.value)}
              placeholder="Optional Hint"
              className="flex-1"
            />
            <Button type="submit" size="sm" disabled={adding}>
              {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              <span>Add Card</span>
            </Button>
          </div>
        </form>

        <ScrollArea className="h-72 pr-2">
          {loadingCards ? (
            <div className="flex items-center justify-center py-12 text-xs text-[var(--muted-foreground)]">
              <Loader2 className="mr-2 size-4 animate-spin" /> Loading cards...
            </div>
          ) : cards.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--muted-foreground)]">
              No flashcards in this deck yet. Add your first card above.
            </p>
          ) : (
            <div className="space-y-2">
              {cards.map((card) => (
                <div
                  key={card.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border)] p-3 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">
                        {card.masteryState}
                      </Badge>
                      <span className="font-semibold">{card.front}</span>
                    </div>
                    <p className="text-[var(--muted-foreground)]">{card.back}</p>
                    {card.hint ? (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Hint: {card.hint}
                      </p>
                    ) : null}
                  </div>
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="icon" className="size-7 text-red-600">
                        <Trash2 className="size-3.5" />
                      </Button>
                    }
                    title="Delete flashcard?"
                    description={`Remove "${card.front.slice(0, 60)}" from this deck?`}
                    confirmLabel="Delete"
                    destructive
                    onConfirm={() => handleDeleteCard(card.id)}
                  />
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
