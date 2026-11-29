'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Clock,
  CopyPlus,
  Edit3,
  Flame,
  FolderOpen,
  Layers,
  ListChecks,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useUIPreferences } from '@/components/providers/app-providers';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import {
  PageEmptyState,
  PageErrorState,
  PageLoadingState,
} from '@/components/shared/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useEducationLabels } from '@/hooks/use-education-labels';
import { notify } from '@/lib/ui/toast';
import { cn } from '@/lib/utils';
import type { FlashcardRating } from '@/types/domain';
import {
  AIDeckGenerateDialog,
  DeckCardsDialog,
  DeckFormDialog,
} from './deck-dialogs';
import { FlipReviewStage } from './flip-review-stage';
import type {
  DeckSummaryItem,
  FlashcardItem,
  QueueBreakdown,
  ReviewLogItem,
  ReviewQueueFilter,
  SavedNoteOption,
  SubjectOption,
  TopicOption,
} from './types';

type FlashcardTab = 'overview' | 'review' | 'decks';

export function FlashcardsWorkspace() {
  const { language: uiLanguage } = useUIPreferences();
  const isBn = uiLanguage === 'bn';
  const searchParams = useSearchParams();
  const { getLabel, reloadLabels } = useEducationLabels();

  const subjectLabel = getLabel('subject', 'singular', 'Subject');
  const topicLabel = getLabel('topic', 'singular', 'Topic');
  const urlTopicId = searchParams.get('topicId') ?? undefined;

  const [activeTab, setActiveTab] = useState<FlashcardTab>('overview');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [savedNotes, setSavedNotes] = useState<SavedNoteOption[]>([]);
  const [decks, setDecks] = useState<DeckSummaryItem[]>([]);
  const [overallSummary, setOverallSummary] = useState<QueueBreakdown>({
    dueCount: 0,
    upcomingCount: 0,
    masteredCount: 0,
    difficultCount: 0,
    totalCount: 0,
  });
  const [recentLogs, setRecentLogs] = useState<ReviewLogItem[]>([]);

  // Review Stage state
  const [reviewDeckId, setReviewDeckId] = useState<string>('all');
  const [queueFilter, setQueueFilter] = useState<ReviewQueueFilter>('due');
  const [reviewCards, setReviewCards] = useState<FlashcardItem[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);

  // Deck Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [collectionFilter, setCollectionFilter] = useState('all');

  // Dialogs
  const [deckDialogOpen, setDeckDialogOpen] = useState(false);
  const [editingDeck, setEditingDeck] = useState<DeckSummaryItem | null>(null);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [cardsDialogDeck, setCardsDialogDeck] = useState<DeckSummaryItem | null>(null);

  const loadReviewQueue = useCallback(
    async (deckId: string, filter: ReviewQueueFilter) => {
      setLoadingQueue(true);
      try {
        const params = new URLSearchParams({ filter, limit: '50' });
        if (deckId !== 'all') params.set('deckId', deckId);
        const res = await fetch(`/api/v1/reviews?${params.toString()}`, {
          credentials: 'include',
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success) {
            setReviewCards(json.data.cards ?? []);
            setRecentLogs(json.data.recentLogs ?? []);
          }
        }
      } finally {
        setLoadingQueue(false);
      }
    },
    [],
  );

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [decksRes, reviewsRes, currRes, matRes] = await Promise.all([
        fetch('/api/v1/flashcards', { credentials: 'include' }),
        fetch('/api/v1/reviews?filter=due&limit=50', { credentials: 'include' }),
        fetch('/api/v1/curriculum?limit=120', { credentials: 'include' }),
        fetch('/api/v1/materials?limit=40', { credentials: 'include' }),
      ]);

      if (decksRes.status === 401) {
        setErrorMessage('Please sign in to access your flashcards and spaced repetition reviews.');
        setLoading(false);
        return;
      }

      if (!decksRes.ok) {
        setErrorMessage('Unable to load flashcard decks. Please retry.');
      } else {
        const json = await decksRes.json();
        if (json.success) {
          setDecks(json.data.decks ?? []);
          if (json.data.overallSummary) {
            setOverallSummary(json.data.overallSummary);
          }
        }
      }

      if (reviewsRes.ok) {
        const rJson = await reviewsRes.json();
        if (rJson.success) {
          setReviewCards(rJson.data.cards ?? []);
          setRecentLogs(rJson.data.recentLogs ?? []);
        }
      }

      if (currRes.ok) {
        const cJson = await currRes.json();
        if (cJson.success) {
          setSubjects(cJson.data.subjects ?? []);
          setTopics(cJson.data.topics ?? []);
        }
      }

      if (matRes.ok) {
        const mJson = await matRes.json();
        if (mJson.success) {
          setSavedNotes(
            (mJson.data.materials ?? []).map((m: { id: string; title: string }) => ({
              id: m.id,
              title: m.title,
            })),
          );
        }
      }
    } catch {
      setErrorMessage('Network error while loading Flashcards Studio.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
    void reloadLabels();
  }, [loadWorkspace, reloadLabels]);

  useEffect(() => {
    if (urlTopicId && topics.some((t) => t.id === urlTopicId)) {
      setAiDialogOpen(true);
    }
  }, [urlTopicId, topics]);

  const collections = useMemo(() => {
    const names = new Set<string>();
    for (const d of decks) {
      if (d.collectionName?.trim()) names.add(d.collectionName.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [decks]);

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return decks.filter((d) => {
      if (subjectFilter !== 'all' && d.subjectId !== subjectFilter) return false;
      if (collectionFilter !== 'all' && (d.collectionName ?? '') !== collectionFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        Boolean(d.description?.toLowerCase().includes(q)) ||
        Boolean(d.collectionName?.toLowerCase().includes(q))
      );
    });
  }, [decks, searchQuery, subjectFilter, collectionFilter]);

  const masteryRate = useMemo(() => {
    if (overallSummary.totalCount === 0) return 0;
    return Math.round((overallSummary.masteredCount / overallSummary.totalCount) * 100);
  }, [overallSummary]);

  async function startReviewing(deckId = 'all', filter: ReviewQueueFilter = 'due') {
    setReviewDeckId(deckId);
    setQueueFilter(filter);
    setActiveTab('review');
    await loadReviewQueue(deckId, filter);
  }

  async function handleRateCard(
    cardId: string,
    rating: FlashcardRating,
    durationMs: number,
  ): Promise<boolean> {
    try {
      const res = await fetch('/api/v1/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          flashcardId: cardId,
          rating,
          durationMs,
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        notify.error(json?.error?.message ?? 'Could not save review rating.');
        return false;
      }
      await loadWorkspace();
      return true;
    } catch {
      notify.error('Network error while saving review rating.');
      return false;
    }
  }

  async function handleDuplicateDeck(deck: DeckSummaryItem) {
    try {
      const res = await fetch(`/api/v1/flashcards/${deck.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'duplicate', resetProgress: true }),
      });
      if (!res.ok) {
        notify.error('Could not duplicate flashcard deck.');
        return;
      }
      notify.success(`Duplicated "${deck.title}" with fresh review schedule.`);
      await loadWorkspace();
    } catch {
      notify.error('Network error while duplicating deck.');
    }
  }

  async function handleDeleteDeck(deckId: string) {
    try {
      const res = await fetch(`/api/v1/flashcards/${deckId}?type=deck`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        notify.error('Could not delete flashcard deck.');
        return;
      }
      notify.success('Deleted flashcard deck.');
      await loadWorkspace();
    } catch {
      notify.error('Network error while deleting deck.');
    }
  }

  if (loading) {
    return (
      <PageLoadingState
        title={isBn ? 'ফ্ল্যাশকার্ড স্টুডিও লোড হচ্ছে...' : 'Loading Flashcards Studio...'}
      />
    );
  }

  if (errorMessage && decks.length === 0) {
    return (
      <PageErrorState
        title={isBn ? 'ফ্ল্যাশকার্ড লোড করা যায়নি' : 'Unable to load Flashcards'}
        message={errorMessage}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  const activeReviewDeckTitle =
    reviewDeckId === 'all'
      ? undefined
      : decks.find((d) => d.id === reviewDeckId)?.title;

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]">
            <Layers className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">
                {isBn ? 'স্মার্ট ফ্ল্যাশকার্ড ও রিভিশন' : 'Flashcards & Spaced Repetition'}
              </h1>
              <Badge variant="accent">SM-2</Badge>
            </div>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              {isBn
                ? 'সক্রিয় স্মরণ, 3D ফ্লিপ স্টেজ এবং স্মার্ট SM-2 স্পেসড রিপিটিশনের মাধ্যমে দ্রুত আয়ত্ত করুন।'
                : 'Master concepts through active recall, 3D card flip reviews, and deterministic SM-2 intervals.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setEditingDeck(null);
              setDeckDialogOpen(true);
            }}
          >
            <Plus className="size-4" />
            <span>{isBn ? 'নতুন ডেক' : 'New Manual Deck'}</span>
          </Button>
          <Button onClick={() => setAiDialogOpen(true)}>
            <Sparkles className="size-4" />
            <span>{isBn ? 'AI দিয়ে ডেক তৈরি' : 'Generate AI Deck'}</span>
          </Button>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <Tabs
        defaultValue="overview"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as FlashcardTab)}
      >
        <TabsList>
          <TabsTrigger value="overview">
            <Flame className="mr-1.5 size-3.5" />
            {isBn ? 'ওভারভিউ' : 'Overview'}
          </TabsTrigger>
          <TabsTrigger value="review">
            <Play className="mr-1.5 size-3.5" />
            {isBn ? 'রিভিউ স্টেজ' : `Review Stage (${overallSummary.dueCount})`}
          </TabsTrigger>
          <TabsTrigger value="decks">
            <FolderOpen className="mr-1.5 size-3.5" />
            {isBn ? 'সব ডেক' : `All Decks (${decks.length})`}
          </TabsTrigger>
        </TabsList>

        {/* OVERVIEW DASHBOARD */}
        <TabsContent value="overview" className="mt-4 space-y-6">
          {/* Today's Review Call-to-Action Card */}
          <Card className="border-[var(--primary)]/30 bg-gradient-to-r from-[var(--accent)]/60 to-transparent">
            <CardContent className="flex flex-col justify-between gap-4 py-6 sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
                  <Flame className="size-4" />
                  <span>{isBn ? 'আজকের রিভিউ সেশন' : "Today's Review Queue"}</span>
                </div>
                <h2 className="text-xl font-bold">
                  {overallSummary.dueCount > 0
                    ? isBn
                      ? `আজ ${overallSummary.dueCount}টি কার্ড রিভিউয়ের জন্য প্রস্তুত`
                      : `${overallSummary.dueCount} flashcard${overallSummary.dueCount === 1 ? '' : 's'} due for review today`
                    : isBn
                      ? 'আজকের নির্ধারিত সকল কার্ড সম্পন্ন হয়েছে!'
                      : 'All scheduled cards are caught up for now!'}
                </h2>
                <p className="text-sm text-[var(--muted-foreground)]">
                  {overallSummary.totalCount > 0
                    ? `${masteryRate}% mastery across ${overallSummary.totalCount} total flashcards (${decks.length} decks).`
                    : 'Create your first manual deck or generate one with AI Harness.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  size="lg"
                  disabled={overallSummary.totalCount === 0}
                  onClick={() =>
                    void startReviewing('all', overallSummary.dueCount > 0 ? 'due' : 'all')
                  }
                >
                  <Play className="size-4" />
                  <span>
                    {overallSummary.dueCount > 0
                      ? isBn
                        ? 'রিভিউ শুরু করুন'
                        : 'Start Reviewing'
                      : isBn
                        ? 'সব কার্ড অনুশীলন করুন'
                        : 'Practice All Cards'}
                  </span>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* 4 Metric Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase">Due Now</CardDescription>
                <CardTitle className="text-2xl text-[var(--primary)]">
                  {overallSummary.dueCount}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase">Total Cards</CardDescription>
                <CardTitle className="text-2xl">{overallSummary.totalCount}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase">Mastery Progress</CardDescription>
                <CardTitle className="text-2xl">{masteryRate}%</CardTitle>
              </CardHeader>
              <CardContent>
                <Progress value={masteryRate} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase">Need Extra Practice</CardDescription>
                <CardTitle className="text-2xl text-amber-600 dark:text-amber-400">
                  {overallSummary.difficultCount}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Deck Collections Summary */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {isBn ? 'ডেক সংগ্রহ (Collections)' : 'Deck Collections'}
                </CardTitle>
                <CardDescription>
                  Jump straight into a themed flashcard collection.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {collections.length === 0 ? (
                  <p className="text-xs text-[var(--muted-foreground)]">
                    No collections tagged yet. Add a Collection name when creating or editing a deck.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {collections.map((col) => {
                      const count = decks.filter((d) => d.collectionName === col).length;
                      return (
                        <Button
                          key={col}
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setCollectionFilter(col);
                            setActiveTab('decks');
                          }}
                        >
                          <FolderOpen className="size-3.5 text-[var(--primary)]" />
                          <span>{col}</span>
                          <Badge variant="secondary" className="ml-1 text-[10px]">
                            {count}
                          </Badge>
                        </Button>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recent Review Logs */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {isBn ? 'সাম্প্রতিক রিভিউ লগ' : 'Recent Review Activity'}
                </CardTitle>
                <CardDescription>
                  Measured recall ratings and SM-2 interval updates.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {recentLogs.length === 0 ? (
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Complete your first review card to see interval scheduling history here.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recentLogs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="capitalize">
                            {log.rating}
                          </Badge>
                          <span className="text-[var(--muted-foreground)]">
                            {log.previousIntervalDays}d → {log.newIntervalDays}d
                          </span>
                          {typeof log.durationMs === 'number' ? (
                            <span className="text-[11px] text-[var(--muted-foreground)]">
                              · {(log.durationMs / 1000).toFixed(1)}s
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[11px] text-[var(--muted-foreground)]">
                          {new Date(log.reviewedAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* INTERACTIVE 3D REVIEW STAGE */}
        <TabsContent value="review" className="mt-4 space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Select
                  value={reviewDeckId}
                  onValueChange={(val) => {
                    setReviewDeckId(val);
                    void loadReviewQueue(val, queueFilter);
                  }}
                >
                  <SelectTrigger className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Decks</SelectItem>
                    {decks.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.title} ({d.dueCount} due)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={queueFilter}
                  onValueChange={(val) => {
                    const next = val as ReviewQueueFilter;
                    setQueueFilter(next);
                    void loadReviewQueue(reviewDeckId, next);
                  }}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="due">Due Now</SelectItem>
                    <SelectItem value="all">All Cards</SelectItem>
                    <SelectItem value="difficult">Difficult</SelectItem>
                    <SelectItem value="upcoming">Upcoming</SelectItem>
                    <SelectItem value="mastered">Mastered</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <span className="text-xs text-[var(--muted-foreground)]">
                {loadingQueue ? 'Refreshing queue...' : `${reviewCards.length} cards loaded`}
              </span>
            </CardContent>
          </Card>

          <FlipReviewStage
            cards={reviewCards}
            deckTitle={activeReviewDeckTitle}
            queueFilter={queueFilter}
            isBn={isBn}
            onRateCard={handleRateCard}
            onReloadQueue={() => void loadReviewQueue(reviewDeckId, queueFilter)}
            onExitStage={() => setActiveTab('overview')}
          />
        </TabsContent>

        {/* ALL DECKS MANAGEMENT GRID */}
        <TabsContent value="decks" className="mt-4 space-y-4">
          <Card>
            <CardContent className="grid gap-3 pt-4 sm:grid-cols-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-[var(--muted-foreground)]" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search decks..."
                  className="pl-9"
                />
              </div>

              <Select value={subjectFilter} onValueChange={setSubjectFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All {subjectLabel}s</SelectItem>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {isBn && s.nameBn ? s.nameBn : s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={collectionFilter} onValueChange={setCollectionFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Collections</SelectItem>
                  {collections.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          {filteredDecks.length === 0 ? (
            <PageEmptyState
              title="No flashcard decks found"
              description={
                decks.length === 0
                  ? 'Generate an AI deck from your syllabus or create a manual deck to start spaced repetition.'
                  : 'Try clearing your search or collection filter.'
              }
              actionLabel="Generate AI Deck"
              onAction={() => setAiDialogOpen(true)}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredDecks.map((deck) => {
                const deckMastery =
                  deck.cardCount > 0
                    ? Math.round((deck.masteredCount / deck.cardCount) * 100)
                    : 0;
                return (
                  <Card key={deck.id} className="flex flex-col justify-between">
                    <CardHeader className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {deck.collectionName ? (
                            <Badge variant="secondary">{deck.collectionName}</Badge>
                          ) : null}
                          <Badge variant="outline">{deck.language.toUpperCase()}</Badge>
                        </div>
                        <Badge
                          variant={deck.dueCount > 0 ? 'default' : 'outline'}
                          className={cn(deck.dueCount === 0 && 'text-emerald-600')}
                        >
                          {deck.dueCount > 0 ? `${deck.dueCount} due` : 'Caught up'}
                        </Badge>
                      </div>
                      <CardTitle className="line-clamp-1 text-base">{deck.title}</CardTitle>
                      {deck.description ? (
                        <CardDescription className="line-clamp-2 text-xs">
                          {deck.description}
                        </CardDescription>
                      ) : null}
                    </CardHeader>

                    <CardContent className="space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--muted-foreground)]">
                            {deck.cardCount} cards · {deck.masteredCount} mastered
                          </span>
                          <span className="font-medium">{deckMastery}%</span>
                        </div>
                        <Progress value={deckMastery} />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                        <Clock className="size-3.5" />
                        <span>
                          {deck.lastReviewedAt
                            ? `Last reviewed ${new Date(deck.lastReviewedAt).toLocaleDateString()}`
                            : 'Not reviewed yet'}
                        </span>
                      </div>
                    </CardContent>

                    <CardFooter className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border)] pt-3">
                      <Button
                        size="sm"
                        disabled={deck.cardCount === 0}
                        onClick={() =>
                          void startReviewing(deck.id, deck.dueCount > 0 ? 'due' : 'all')
                        }
                      >
                        <Play className="size-3.5" />
                        <span>{deck.dueCount > 0 ? 'Review' : 'Practice'}</span>
                      </Button>

                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Manage Cards"
                          onClick={() => setCardsDialogDeck(deck)}
                        >
                          <ListChecks className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Edit Deck"
                          onClick={() => {
                            setEditingDeck(deck);
                            setDeckDialogOpen(true);
                          }}
                        >
                          <Edit3 className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Duplicate Deck"
                          onClick={() => void handleDuplicateDeck(deck)}
                        >
                          <CopyPlus className="size-4" />
                        </Button>
                        <ConfirmDialog
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Delete Deck"
                              className="text-red-600 hover:bg-red-500/10 hover:text-red-700"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          }
                          title="Delete flashcard deck?"
                          description={`Permanently delete "${deck.title}" and all ${deck.cardCount} cards inside it?`}
                          confirmLabel="Delete Deck"
                          destructive
                          onConfirm={() => handleDeleteDeck(deck.id)}
                        />
                      </div>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      <DeckFormDialog
        open={deckDialogOpen}
        onOpenChange={setDeckDialogOpen}
        editingDeck={editingDeck}
        isBn={isBn}
        subjectLabel={subjectLabel}
        topicLabel={topicLabel}
        subjects={subjects}
        topics={topics}
        onSaved={loadWorkspace}
      />

      <AIDeckGenerateDialog
        open={aiDialogOpen}
        onOpenChange={setAiDialogOpen}
        isBn={isBn}
        subjectLabel={subjectLabel}
        topicLabel={topicLabel}
        subjects={subjects}
        topics={topics}
        savedNotes={savedNotes}
        initialTopicId={urlTopicId}
        onGenerated={loadWorkspace}
      />

      <DeckCardsDialog
        open={Boolean(cardsDialogDeck)}
        onOpenChange={(open) => {
          if (!open) setCardsDialogDeck(null);
        }}
        deck={cardsDialogDeck}
        onChanged={loadWorkspace}
      />
    </div>
  );
}
