'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  HelpCircle,
  Keyboard,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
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
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import type { FlashcardRating } from '@/types/domain';
import {
  previewNextIntervals,
  type FlashcardItem,
  type ReviewQueueFilter,
} from './types';

interface FlipReviewStageProps {
  cards: FlashcardItem[];
  deckTitle?: string;
  queueFilter: ReviewQueueFilter;
  isBn: boolean;
  onRateCard: (cardId: string, rating: FlashcardRating, durationMs: number) => Promise<boolean>;
  onReloadQueue: () => void;
  onExitStage: () => void;
}

const RATING_CONFIG: Array<{
  rating: FlashcardRating;
  shortcut: string;
  labelEn: string;
  labelBn: string;
  className: string;
}> = [
  {
    rating: 'again',
    shortcut: '1',
    labelEn: 'Again',
    labelBn: 'আবার',
    className:
      'border-red-500/40 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300',
  },
  {
    rating: 'hard',
    shortcut: '2',
    labelEn: 'Hard',
    labelBn: 'কঠিন',
    className:
      'border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300',
  },
  {
    rating: 'good',
    shortcut: '3',
    labelEn: 'Good',
    labelBn: 'ভালো',
    className:
      'border-sky-500/40 bg-sky-500/10 text-sky-700 hover:bg-sky-500/20 dark:text-sky-300',
  },
  {
    rating: 'easy',
    shortcut: '4',
    labelEn: 'Easy',
    labelBn: 'সহজ',
    className:
      'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300',
  },
];

export function FlipReviewStage({
  cards,
  deckTitle,
  queueFilter,
  isBn,
  onRateCard,
  onReloadQueue,
  onExitStage,
}: FlipReviewStageProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reviewedInSession, setReviewedInSession] = useState(0);
  const [sessionCompleted, setSessionCompleted] = useState(false);

  const cardShownAtRef = useRef<number>(Date.now());
  const touchStartXRef = useRef<number | null>(null);

  const totalCards = cards.length;
  const currentCard = !sessionCompleted && totalCards > 0 ? cards[currentIndex] : undefined;

  // Reset card timer whenever active card changes
  useEffect(() => {
    cardShownAtRef.current = Date.now();
    setFlipped(false);
    setShowHint(false);
  }, [currentCard?.id, currentIndex]);

  // Clamp index if queue shrinks externally
  useEffect(() => {
    if (totalCards === 0) {
      setCurrentIndex(0);
    } else if (currentIndex >= totalCards) {
      setCurrentIndex(0);
    }
  }, [totalCards, currentIndex]);

  const intervals = useMemo(
    () =>
      currentCard
        ? previewNextIntervals(currentCard)
        : { again: '10m', hard: '1d', good: '1d', easy: '4d' },
    [currentCard],
  );

  const handleSubmitRating = useCallback(
    async (rating: FlashcardRating) => {
      if (!currentCard || submitting) return;
      setSubmitting(true);
      const elapsedMs = Math.min(600_000, Math.max(100, Date.now() - cardShownAtRef.current));
      try {
        const ok = await onRateCard(currentCard.id, rating, elapsedMs);
        if (!ok) return;
        setReviewedInSession((n) => n + 1);
        if (currentIndex + 1 >= totalCards) {
          setSessionCompleted(true);
        } else {
          setCurrentIndex((idx) => idx + 1);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [currentCard, submitting, onRateCard, currentIndex, totalCards],
  );

  // Keyboard shortcuts: Space to flip, H for hint, 1/2/3/4 for rating when flipped
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!currentCard || sessionCompleted) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'h' || e.key === 'H') {
        if (currentCard.hint) {
          e.preventDefault();
          setShowHint((h) => !h);
        }
      } else if (flipped) {
        if (e.key === '1') {
          e.preventDefault();
          void handleSubmitRating('again');
        } else if (e.key === '2') {
          e.preventDefault();
          void handleSubmitRating('hard');
        } else if (e.key === '3') {
          e.preventDefault();
          void handleSubmitRating('good');
        } else if (e.key === '4') {
          e.preventDefault();
          void handleSubmitRating('easy');
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, sessionCompleted, flipped, handleSubmitRating]);

  if (sessionCompleted || totalCards === 0) {
    return (
      <Card className="border-emerald-500/30 bg-emerald-500/5">
        <CardContent className="flex flex-col items-center justify-center py-14 text-center">
          <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="size-8" />
          </div>
          <h2 className="text-xl font-bold">
            {sessionCompleted
              ? isBn
                ? 'রিভিউ সেশন সম্পন্ন হয়েছে!'
                : 'Review Session Complete!'
              : isBn
                ? 'এই ফিল্টারে কোনো কার্ড বাকি নেই'
                : 'You Are All Caught Up!'}
          </h2>
          <p className="mt-2 max-w-md text-sm text-[var(--muted-foreground)]">
            {sessionCompleted
              ? isBn
                ? `আপনি এই সেশনে ${reviewedInSession}টি ফ্ল্যাশকার্ড সফলভাবে রিভিউ করেছেন। SM-2 সময়সূচী অনুযায়ী পরবর্তী তারিখ নির্ধারিত হয়েছে।`
                : `You reviewed ${reviewedInSession} flashcard${reviewedInSession === 1 ? '' : 's'} with SM-2 intervals saved cleanly.`
              : isBn
                ? 'নির্বাচিত ফিল্টারে কোনো ফ্ল্যাশকার্ড পাওয়া যায়নি। অন্য ডেক বা "সব কার্ড" ফিল্টার নির্বাচন করুন।'
                : 'No flashcards matched the current queue filter. Switch filter to Upcoming/All or create a new deck.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button
              variant="outline"
              onClick={() => {
                setSessionCompleted(false);
                setReviewedInSession(0);
                setCurrentIndex(0);
                onReloadQueue();
              }}
            >
              <RotateCcw className="size-4" />
              <span>{isBn ? 'কিউ রিফ্রেশ করুন' : 'Refresh Queue'}</span>
            </Button>
            <Button onClick={onExitStage}>
              <Sparkles className="size-4" />
              <span>{isBn ? 'ড্যাশবোর্ডে ফিরে যান' : 'Back to Overview'}</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const progressPercent = Math.round(((currentIndex + (flipped ? 0.5 : 0)) / totalCards) * 100);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Stage Top Bar & Progress */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Badge variant="accent">
              {deckTitle || (isBn ? 'সকল ডেক' : 'All Due Decks')}
            </Badge>
            <Badge variant="outline">{queueFilter.toUpperCase()}</Badge>
          </div>
          <div className="flex items-center gap-3 font-medium text-[var(--muted-foreground)]">
            <span>
              {isBn
                ? `কার্ড ${currentIndex + 1} / ${totalCards}`
                : `Card ${currentIndex + 1} of ${totalCards}`}
            </span>
            <Button variant="ghost" size="sm" onClick={onExitStage} className="h-7 px-2 text-xs">
              {isBn ? 'বন্ধ করুন' : 'Exit Stage'}
            </Button>
          </div>
        </div>
        <Progress value={progressPercent} />
      </div>

      {/* 3D Flip Card Stage */}
      <div
        className="flashcard-scene cursor-pointer select-none"
        onClick={() => setFlipped((f) => !f)}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
          if (Math.abs(endX - touchStartXRef.current) > 36) {
            setFlipped((f) => !f);
          }
          touchStartXRef.current = null;
        }}
        role="button"
        tabIndex={0}
        aria-label={flipped ? 'Flashcard answer side. Press Space to flip.' : 'Flashcard prompt side. Press Space to flip.'}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            setFlipped((f) => !f);
          }
        }}
      >
        <div className={cn('flashcard-card min-h-[320px]', flipped && 'is-flipped')}>
          {/* FRONT FACE */}
          <Card className="flashcard-face flashcard-face-front flex min-h-[320px] flex-col justify-between border-2 border-[var(--border)] shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between border-b border-[var(--border)] py-3">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{isBn ? 'প্রশ্ন' : 'PROMPT'}</Badge>
                <Badge variant="outline" className="text-[11px]">
                  {currentCard?.masteryState}
                </Badge>
              </div>
              <span className="text-xs text-[var(--muted-foreground)]">
                EF {currentCard?.easeFactor.toFixed(2)} · Reps {currentCard?.repetitions}
              </span>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
              <p className="text-xl font-semibold leading-relaxed sm:text-2xl">
                {currentCard?.front}
              </p>

              {currentCard?.hint && showHint ? (
                <div className="mt-5 max-w-lg rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <span className="font-semibold">Hint: </span>
                  {currentCard.hint}
                </div>
              ) : null}
            </CardContent>

            <CardFooter className="flex items-center justify-between border-t border-[var(--border)] py-3 text-xs text-[var(--muted-foreground)]">
              <div className="flex items-center gap-2">
                {currentCard?.hint ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowHint((h) => !h);
                    }}
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <HelpCircle className="size-3.5" />
                    <span>{showHint ? 'Hide Hint (H)' : 'Show Hint (H)'}</span>
                  </Button>
                ) : (
                  <span>{isBn ? 'সক্রিয় স্মরণ পরীক্ষা' : 'Active recall check'}</span>
                )}
              </div>
              <span className="flex items-center gap-1.5 font-medium text-[var(--primary)]">
                <Eye className="size-3.5" />
                {isBn ? 'উত্তর দেখতে ক্লিক / Space চাপুন' : 'Tap card or press Space to reveal'}
              </span>
            </CardFooter>
          </Card>

          {/* BACK FACE */}
          <Card className="flashcard-face flashcard-face-back absolute inset-0 flex min-h-[320px] flex-col justify-between border-2 border-[var(--primary)]/50 bg-[var(--accent)]/20 shadow-md">
            <CardHeader className="flex flex-row items-center justify-between border-b border-[var(--border)] py-3">
              <Badge variant="default">{isBn ? 'উত্তর' : 'ANSWER'}</Badge>
              <span className="text-xs text-[var(--muted-foreground)]">
                {isBn ? 'নিচে আত্ম-মূল্যায়ন করুন' : 'Rate recall accuracy below'}
              </span>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
              <p className="text-xs font-medium text-[var(--muted-foreground)]">
                {currentCard?.front}
              </p>
              <div className="my-3 h-px w-16 bg-[var(--border)]" />
              <p className="text-lg font-semibold leading-relaxed text-[var(--foreground)] sm:text-xl">
                {currentCard?.back}
              </p>
            </CardContent>

            <CardFooter className="justify-center border-t border-[var(--border)] py-3 text-xs text-[var(--muted-foreground)]">
              {isBn ? 'Space চেপে আবার সামনে ফিরুন' : 'Press Space to flip back'}
            </CardFooter>
          </Card>
        </div>
      </div>

      {/* SM-2 Rating Controls + Shortcuts Legend */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm">
              {flipped
                ? isBn
                  ? 'মনে রাখার মান অনুযায়ী রেটিং দিন'
                  : 'How well did you recall this card?'
                : isBn
                  ? 'আগে নিজে উত্তর ভাবুন, তারপর কার্ড উল্টান'
                  : 'Recall the answer mentally, then flip the card'}
            </CardTitle>
            <CardDescription className="flex items-center gap-1 text-[11px]">
              <Keyboard className="size-3.5" />
              <span>Space = Flip · H = Hint · 1–4 = Rate</span>
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {!flipped ? (
            <Button className="w-full" size="lg" onClick={() => setFlipped(true)}>
              <Eye className="size-4" />
              <span>{isBn ? 'উত্তর দেখান (Space)' : 'Show Answer (Space)'}</span>
            </Button>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {RATING_CONFIG.map((cfg) => (
                <button
                  key={cfg.rating}
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitRating(cfg.rating)}
                  className={cn(
                    'flex flex-col items-center justify-center rounded-xl border px-3 py-3 text-center transition-colors disabled:opacity-50',
                    cfg.className,
                  )}
                >
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    {submitting ? <Loader2 className="size-3.5 animate-spin" /> : null}
                    <span>{isBn ? cfg.labelBn : cfg.labelEn}</span>
                    <span className="rounded border border-current/30 px-1 text-[10px]">
                      {cfg.shortcut}
                    </span>
                  </div>
                  <span className="mt-1 text-[11px] opacity-85">
                    Next: {intervals[cfg.rating]}
                  </span>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
