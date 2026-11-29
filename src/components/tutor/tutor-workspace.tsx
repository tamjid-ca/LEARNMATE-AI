'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Check,
  Compass,
  FileText,
  Loader2,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { EducationLabelDefinition } from '@/config/education-presets';
import { useEducationLabels } from '@/hooks/use-education-labels';
import { useUIPreferences } from '@/components/providers/app-providers';
import { AIChatContainer } from '@/components/ai-elements/chat';
import { AIConfirmation } from '@/components/ai-elements/confirmation';
import { AIMessageItem } from '@/components/ai-elements/message';
import { AIMessageScroller } from '@/components/ai-elements/message-scroller';
import { AIPromptInput } from '@/components/ai-elements/prompt-input';
import { ToolActivityList } from '@/components/ai-elements/tool';
import type {
  AICitationSource,
  AIMessageView,
  AIModelOption,
  AIToolActivity,
  UserHarnessSettingsView,
} from '@/components/ai-elements/types';
import { HarnessSettingsSheet } from '@/components/tutor/harness-settings-sheet';
import { InlineAlert } from '@/components/shared/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { notify } from '@/lib/ui/toast';
import type { ExplanationDepth, SupportedLanguage } from '@/types/domain';

interface SubjectOption {
  id: string;
  code: string;
  name: string;
  nameBn?: string;
}

interface ChapterOption {
  id: string;
  subjectId: string;
  chapterNumber: number;
  title: string;
  titleBn?: string;
}

interface TopicOption {
  id: string;
  subjectId: string;
  chapterId: string;
  code: string;
  title: string;
  titleBn?: string;
  description?: string;
}

interface UploadedDocOption {
  id: string;
  title: string;
  originalFilename: string;
  processingStatus: string;
}

interface ConversationItem {
  id: string;
  title: string;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  uploadedMaterialId?: string;
  language: SupportedLanguage;
  explanationDepth: ExplanationDepth;
  customSystemPrompt?: string;
  messageCount: number;
  updatedAt: string;
}

interface ApiBannerError {
  status: number;
  code?: string;
  message: string;
}

const DEFAULT_HARNESS_SETTINGS: UserHarnessSettingsView = {
  mode: 'general_tutor',
  preferredLanguage: 'en',
  explanationDepth: 'intermediate',
  responseFormat: 'structured',
  enableWebSearch: false,
  useUploadedDocs: true,
  citationStyle: 'inline',
  learningObjectives: [],
};

const QUICK_STARTER_PROMPTS = [
  'Explain the core intuition and formulas step by step.',
  'Walk through a worked exam-style problem with full reasoning.',
  'List common mistakes and key definitions to memorize.',
  'Create 3 quick self-check questions and wait for my answer.',
];

async function parseErrorRes(res: Response, fallback: string): Promise<ApiBannerError> {
  try {
    const json = (await res.json()) as { error?: { code?: string; message?: string } };
    if (res.status === 401) {
      return {
        status: 401,
        code: json.error?.code ?? 'UNAUTHORIZED',
        message: 'Sign in required to access your saved AI Tutor conversations.',
      };
    }
    return {
      status: res.status,
      code: json.error?.code,
      message: json.error?.message || fallback,
    };
  } catch {
    return {
      status: res.status,
      message: res.status === 401 ? 'Please sign in to continue.' : fallback,
    };
  }
}

export function TutorWorkspace() {
  const { language: uiLanguage } = useUIPreferences();
  const isBn = uiLanguage === 'bn';
  const searchParams = useSearchParams();
  const urlTopicId = searchParams.get('topicId') ?? '';
  const urlSubjectId = searchParams.get('subjectId') ?? '';

  // Data collections
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [chapters, setChapters] = useState<ChapterOption[]>([]);
  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [labelDefs, setLabelDefs] = useState<EducationLabelDefinition[] | undefined>(undefined);
  const [documents, setDocuments] = useState<UploadedDocOption[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);

  // Harness settings
  const [harnessSettings, setHarnessSettings] =
    useState<UserHarnessSettingsView>(DEFAULT_HARNESS_SETTINGS);
  const [permittedModels, setPermittedModels] = useState<AIModelOption[]>([]);
  const [allowUserModelOverride, setAllowUserModelOverride] = useState(true);

  // Active conversation & thread state
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessageView[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Context binding state
  const [selectedSubjectId, setSelectedSubjectId] = useState(urlSubjectId);
  const [selectedChapterId, setSelectedChapterId] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState(urlTopicId);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [chatLanguage, setChatLanguage] = useState<SupportedLanguage>('en');
  const [depth, setDepth] = useState<ExplanationDepth>('intermediate');
  const [responseStyle, setResponseStyle] = useState('explanation');
  const [customSystemPrompt, setCustomSystemPrompt] = useState('');
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [useUploadedDocs, setUseUploadedDocs] = useState(true);

  // UI controls
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileConvOpen, setMobileConvOpen] = useState(false);
  const [contextDialogOpen, setContextDialogOpen] = useState(false);
  const [savingContext, setSavingContext] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingConv, setDeletingConv] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Composer & live streaming state
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingContent, setStreamingContent] = useState<string | null>(null);
  const [livePhase, setLivePhase] = useState<string | null>(null);
  const [liveActivities, setLiveActivities] = useState<AIToolActivity[]>([]);
  const [liveSources, setLiveSources] = useState<AICitationSource[]>([]);
  const [apiError, setApiError] = useState<ApiBannerError | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const { getLabel } = useEducationLabels(labelDefs);

  const loadWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    setApiError(null);
    try {
      const [currRes, convRes, docRes, harnessRes] = await Promise.all([
        fetch('/api/v1/curriculum?limit=100', { credentials: 'include' }),
        fetch('/api/v1/tutor/conversations', { credentials: 'include' }),
        fetch('/api/v1/documents', { credentials: 'include' }),
        fetch('/api/v1/ai/harness-settings', { credentials: 'include' }),
      ]);

      if (!currRes.ok) {
        setApiError(await parseErrorRes(currRes, 'Unable to load syllabus context.'));
      } else {
        const currJson = (await currRes.json()) as {
          success?: boolean;
          data?: {
            subjects?: SubjectOption[];
            chapters?: ChapterOption[];
            topics?: TopicOption[];
            labels?: EducationLabelDefinition[];
          };
        };
        if (currJson.success && currJson.data) {
          const loadedTopics = currJson.data.topics ?? [];
          setSubjects(currJson.data.subjects ?? []);
          setChapters(currJson.data.chapters ?? []);
          setTopics(loadedTopics);
          if (currJson.data.labels) setLabelDefs(currJson.data.labels);

          if (urlTopicId) {
            const matched = loadedTopics.find((t) => t.id === urlTopicId);
            if (matched) {
              setSelectedTopicId(matched.id);
              setSelectedSubjectId(matched.subjectId);
              setSelectedChapterId(matched.chapterId);
            }
          } else if (urlSubjectId) {
            setSelectedSubjectId(urlSubjectId);
          }
        }
      }

      if (docRes.ok) {
        const docJson = (await docRes.json()) as {
          success?: boolean;
          data?: { documents?: UploadedDocOption[] };
        };
        if (docJson.success && Array.isArray(docJson.data?.documents)) {
          setDocuments(docJson.data.documents.filter((d) => d.processingStatus === 'ready'));
        }
      }

      if (harnessRes.ok) {
        const harnessJson = (await harnessRes.json()) as {
          success?: boolean;
          data?: {
            settings?: UserHarnessSettingsView;
            permittedModels?: AIModelOption[];
            allowUserModelOverride?: boolean;
          };
        };
        if (harnessJson.success && harnessJson.data?.settings) {
          const hs = harnessJson.data.settings;
          setHarnessSettings(hs);
          setWebSearchEnabled(hs.enableWebSearch);
          setUseUploadedDocs(hs.useUploadedDocs);
          setChatLanguage(hs.preferredLanguage);
          setDepth(hs.explanationDepth);
          setPermittedModels(harnessJson.data.permittedModels ?? []);
          setAllowUserModelOverride(harnessJson.data.allowUserModelOverride !== false);
        }
      }

      if (!convRes.ok) {
        if (currRes.ok) {
          setApiError(await parseErrorRes(convRes, 'Unable to load saved conversations.'));
        }
      } else {
        const convJson = (await convRes.json()) as {
          success?: boolean;
          data?: { conversations?: ConversationItem[] };
        };
        if (convJson.success) {
          const list = convJson.data?.conversations ?? [];
          setConversations(list);
          // When navigating cleanly with a URL topicId, start a fresh scoped session unless same topic selected
          if (!urlTopicId && list[0]) {
            setActiveConversationId((prev) => prev ?? list[0]!.id);
          }
        }
      }
    } catch {
      setApiError({
        status: 503,
        message: 'Network error connecting to AI Tutor workspace. Please retry.',
      });
    } finally {
      setLoadingWorkspace(false);
    }
  }, [urlSubjectId, urlTopicId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const loadConversationMessages = useCallback(
    async (convId: string) => {
      setLoadingMessages(true);
      setApiError(null);
      try {
        const res = await fetch(`/api/v1/tutor/conversations/${convId}`, {
          credentials: 'include',
        });
        if (!res.ok) {
          setApiError(await parseErrorRes(res, 'Unable to load conversation messages.'));
          return;
        }
        const json = (await res.json()) as {
          success?: boolean;
          data?: { conversation: ConversationItem; messages: AIMessageView[] };
        };
        if (json.success && json.data) {
          const conv = json.data.conversation;
          setMessages(json.data.messages ?? []);
          setChatLanguage(conv.language ?? 'en');
          setDepth(conv.explanationDepth ?? 'intermediate');
          setCustomSystemPrompt(conv.customSystemPrompt ?? '');
          setSelectedDocId(conv.uploadedMaterialId ?? '');
          if (conv.topicId) {
            setSelectedTopicId(conv.topicId);
            const matched = topics.find((t) => t.id === conv.topicId);
            setSelectedSubjectId(conv.subjectId ?? matched?.subjectId ?? '');
            setSelectedChapterId(conv.chapterId ?? matched?.chapterId ?? '');
          } else {
            setSelectedTopicId('');
            setSelectedSubjectId(conv.subjectId ?? '');
            setSelectedChapterId(conv.chapterId ?? '');
          }
        }
      } catch {
        setApiError({ status: 503, message: 'Network error while fetching thread messages.' });
      } finally {
        setLoadingMessages(false);
      }
    },
    [topics],
  );

  useEffect(() => {
    if (activeConversationId) {
      void loadConversationMessages(activeConversationId);
    } else {
      setMessages([]);
    }
  }, [activeConversationId, loadConversationMessages]);

  const filteredChapters = useMemo(() => {
    if (!selectedSubjectId) return chapters;
    return chapters.filter((c) => c.subjectId === selectedSubjectId);
  }, [chapters, selectedSubjectId]);

  const filteredTopics = useMemo(() => {
    return topics.filter((t) => {
      if (selectedSubjectId && t.subjectId !== selectedSubjectId) return false;
      if (selectedChapterId && t.chapterId !== selectedChapterId) return false;
      return true;
    });
  }, [topics, selectedSubjectId, selectedChapterId]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? null,
    [subjects, selectedSubjectId],
  );
  const activeTopic = useMemo(
    () => topics.find((t) => t.id === selectedTopicId) ?? null,
    [topics, selectedTopicId],
  );
  const activeDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId],
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const lastAssistantIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'assistant') return i;
    }
    return -1;
  }, [messages]);

  function handleNewChat() {
    setActiveConversationId(null);
    setMessages([]);
    setApiError(null);
    setMobileConvOpen(false);
  }

  async function handleSaveContext() {
    if (!activeConversationId) {
      setContextDialogOpen(false);
      notify.success(isBn ? 'টিউটর প্রসঙ্গ নির্বাচন করা হয়েছে।' : 'Tutor context ready for your next message.');
      return;
    }
    setSavingContext(true);
    try {
      const res = await fetch(`/api/v1/tutor/conversations/${activeConversationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          subjectId: selectedSubjectId || null,
          chapterId: selectedChapterId || null,
          topicId: selectedTopicId || null,
          uploadedMaterialId: selectedDocId || null,
          language: chatLanguage,
          explanationDepth: depth,
          customSystemPrompt: customSystemPrompt.trim() || null,
        }),
      });
      if (!res.ok) {
        const parsedErr = await parseErrorRes(res, 'Could not update session context.');
        notify.error(parsedErr.message);
        return;
      }
      const json = (await res.json()) as { data?: { conversation?: ConversationItem } };
      if (json.data?.conversation) {
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConversationId ? json.data!.conversation! : c)),
        );
      }
      setContextDialogOpen(false);
      notify.success(isBn ? 'টিউটর সেশন আপডেট হয়েছে।' : 'Tutor context updated.');
    } catch (err) {
      notify.error(err, 'Network error saving session context.');
    } finally {
      setSavingContext(false);
    }
  }

  async function handleRenameConversation(convId: string) {
    const title = renameDraft.trim();
    if (title.length < 2) return;
    try {
      const res = await fetch(`/api/v1/tutor/conversations/${convId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ title }),
      });
      if (!res.ok) {
        const errInfo = await parseErrorRes(res, 'Failed to rename conversation.');
        notify.error(errInfo.message);
        return;
      }
      const json = (await res.json()) as { data: { conversation: ConversationItem } };
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? json.data.conversation : c)),
      );
      setRenamingId(null);
      notify.success(isBn ? 'শিরোনাম আপডেট হয়েছে।' : 'Conversation renamed.');
    } catch (err) {
      notify.error(err, 'Network error renaming conversation.');
    }
  }

  async function handleDeleteConversation() {
    if (!pendingDeleteId) return;
    const convId = pendingDeleteId;
    setDeletingConv(true);
    try {
      const res = await fetch(`/api/v1/tutor/conversations/${convId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const errInfo = await parseErrorRes(res, 'Could not delete conversation.');
        notify.error(errInfo.message);
        return;
      }
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) {
        setActiveConversationId(null);
        setMessages([]);
      }
      setPendingDeleteId(null);
      notify.success(isBn ? 'কথোপকথন মুছে ফেলা হয়েছে।' : 'Conversation deleted.');
    } catch (err) {
      notify.error(err, 'Network error deleting conversation.');
    } finally {
      setDeletingConv(false);
    }
  }

  async function handleCopyMessage(content: string, messageId: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(messageId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify.error('Clipboard permission unavailable.');
    }
  }

  async function handleFeedback(
    messageId: string,
    rating: 'helpful' | 'unhelpful' | 'flagged',
  ) {
    try {
      const res = await fetch(`/api/v1/tutor/messages/${messageId}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ feedbackRating: rating }),
      });
      if (!res.ok) {
        const errInfo = await parseErrorRes(res, 'Could not submit feedback.');
        notify.error(errInfo.message);
        return;
      }
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, feedbackRating: rating } : m)),
      );
      notify.success(
        rating === 'flagged'
          ? isBn
            ? 'যাচাইয়ের জন্য রিপোর্ট করা হয়েছে।'
            : 'Response flagged for review.'
          : isBn
            ? 'মতামতের জন্য ধন্যবাদ!'
            : 'Feedback recorded.',
      );
    } catch (err) {
      notify.error(err, 'Network error recording feedback.');
    }
  }

  function handleStopGeneration() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setSending(false);
    setLivePhase(null);
    if (streamingContent && streamingContent.trim()) {
      const partial: AIMessageView = {
        id: `partial-${Date.now()}`,
        role: 'assistant',
        content: streamingContent,
        isDocumentGrounded: Boolean(selectedDocId && useUploadedDocs),
        sourceReferences: liveSources,
        toolActivitySummary: liveActivities,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, partial]);
    }
    setStreamingContent(null);
    notify.info(isBn ? 'উত্তর তৈরি থামানো হয়েছে।' : 'Response generation stopped.');
  }

  async function submitPrompt(overridePrompt?: string, isRegenerate = false) {
    const content = (overridePrompt ?? promptInput).trim();
    if (!content || sending) return;

    setApiError(null);
    setSending(true);
    setStreamingContent('');
    setLivePhase(isBn ? 'প্রেক্ষাপট প্রস্তুত হচ্ছে...' : 'Preparing context...');
    setLiveActivities([]);
    setLiveSources([]);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (!isRegenerate) {
      setPromptInput('');
      const optimisticUser: AIMessageView = {
        id: `temp-u-${Date.now()}`,
        role: 'user',
        content,
        isDocumentGrounded: Boolean(selectedDocId && useUploadedDocs),
        sourceReferences: [],
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);
    }

    try {
      let targetConvId = activeConversationId;
      if (!targetConvId) {
        const createRes = await fetch('/api/v1/tutor/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          signal: controller.signal,
          body: JSON.stringify({
            ...(selectedSubjectId ? { subjectId: selectedSubjectId } : {}),
            ...(selectedChapterId ? { chapterId: selectedChapterId } : {}),
            ...(selectedTopicId ? { topicId: selectedTopicId } : {}),
            ...(selectedDocId ? { uploadedMaterialId: selectedDocId } : {}),
            language: chatLanguage,
            explanationDepth: depth,
            ...(customSystemPrompt.trim() ? { customSystemPrompt: customSystemPrompt.trim() } : {}),
          }),
        });
        if (!createRes.ok) {
          const errInfo = await parseErrorRes(createRes, 'Unable to start tutor session.');
          setApiError(errInfo);
          notify.error(errInfo.message);
          setStreamingContent(null);
          return;
        }
        const createJson = (await createRes.json()) as {
          data: { conversation: ConversationItem };
        };
        targetConvId = createJson.data.conversation.id;
        setActiveConversationId(targetConvId);
        setConversations((prev) => [createJson.data.conversation, ...prev]);
      }

      const msgRes = await fetch(`/api/v1/tutor/conversations/${targetConvId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({
          content,
          subjectId: selectedSubjectId || null,
          chapterId: selectedChapterId || null,
          topicId: selectedTopicId || null,
          uploadedMaterialId: selectedDocId || null,
          language: chatLanguage,
          explanationDepth: depth,
          customSystemPrompt: customSystemPrompt.trim() || null,
          overrideModelId: harnessSettings.preferredModelId ?? null,
          enableWebSearch: webSearchEnabled,
          useUploadedDocs,
          regenerate: isRegenerate,
          responseStyle,
          stream: true,
        }),
      });

      if (!msgRes.ok) {
        const errInfo = await parseErrorRes(msgRes, 'AI Tutor failed to answer this question.');
        setApiError(errInfo);
        notify.error(errInfo.message);
        setStreamingContent(null);
        return;
      }

      if (!msgRes.body) {
        await loadConversationMessages(targetConvId);
        setStreamingContent(null);
        return;
      }

      const reader = msgRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assembledText = '';
      let finalSources: AICitationSource[] = [];
      const collectedTools: AIToolActivity[] = [];
      let doneConv: ConversationItem | undefined;
      let doneAssistant: AIMessageView | undefined;
      let doneUser: AIMessageView | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const frame of events) {
          const line = frame
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (!line) continue;
          const jsonStr = line.replace(/^data:\s*/, '').trim();
          if (!jsonStr) continue;
          try {
            const evt = JSON.parse(jsonStr) as {
              type?: string;
              label?: string;
              activity?: AIToolActivity;
              sources?: AICitationSource[];
              chunk?: string;
              done?: boolean;
              conversation?: ConversationItem;
              userMessage?: AIMessageView;
              assistantMessage?: AIMessageView;
            };
            if (evt.type === 'phase' && evt.label) {
              setLivePhase(evt.label);
            } else if (evt.type === 'tool' && evt.activity) {
              collectedTools.push(evt.activity);
              setLiveActivities([...collectedTools]);
            } else if (evt.type === 'sources' && Array.isArray(evt.sources)) {
              finalSources = evt.sources;
              setLiveSources(evt.sources);
            } else if (evt.chunk) {
              assembledText += evt.chunk;
              setStreamingContent(assembledText);
            }
            if (evt.done || evt.type === 'done') {
              doneConv = evt.conversation;
              doneAssistant = evt.assistantMessage;
              doneUser = evt.userMessage;
            }
          } catch {
            // Skip malformed partial frame
          }
        }
      }

      setStreamingContent(null);
      setLivePhase(null);

      if (doneAssistant) {
        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => !m.id.startsWith('temp-u-'));
          const nextList = isRegenerate
            ? withoutTemp.filter((_, i) => i !== withoutTemp.length - 1 || withoutTemp[i]?.role !== 'assistant')
            : doneUser
              ? [...withoutTemp, doneUser]
              : prev;
          return [...nextList, doneAssistant!];
        });
      } else {
        await loadConversationMessages(targetConvId);
      }

      if (doneConv) {
        setConversations((prev) =>
          [doneConv!, ...prev.filter((c) => c.id !== doneConv!.id)],
        );
      } else if (finalSources.length > 0) {
        setLiveSources(finalSources);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setApiError({
          status: 503,
          message: 'Connection interrupted while streaming response. Please try again.',
        });
        notify.error(err, 'Streaming failed.');
      }
      setStreamingContent(null);
      setLivePhase(null);
    } finally {
      abortControllerRef.current = null;
      setSending(false);
    }
  }

  function handleRegenerateLatest() {
    if (lastAssistantIndex < 0 || sending) return;
    for (let i = lastAssistantIndex - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'user') {
        void submitPrompt(messages[i]!.content, true);
        return;
      }
    }
  }

  function renderConversationListContent() {
    return (
      <div className="flex h-full flex-col">
        <div className="space-y-2.5 border-b border-[var(--border)] p-3">
          <Button className="w-full justify-start gap-2" size="sm" onClick={handleNewChat}>
            <Plus className="size-4" />
            <span>{isBn ? 'নতুন সেশন' : 'New Tutor Chat'}</span>
          </Button>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-[var(--muted-foreground)]" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isBn ? 'সেশন খুঁজুন...' : 'Search conversations...'}
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {filteredConversations.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-[var(--muted-foreground)]">
              {isBn ? 'এখনো কোনো সেশন নেই।' : 'No saved sessions yet.'}
            </p>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = conv.id === activeConversationId;
              const isRenaming = renamingId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                    isSelected
                      ? 'bg-[var(--primary)]/12 font-medium text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {isRenaming ? (
                    <div className="flex flex-1 items-center gap-1">
                      <Input
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleRenameConversation(conv.id);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        className="h-7 text-xs"
                        autoFocus
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        onClick={() => void handleRenameConversation(conv.id)}
                      >
                        <Check className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        onClick={() => setRenamingId(null)}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveConversationId(conv.id);
                          setMobileConvOpen(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <MessageSquare className="size-3.5 shrink-0" />
                        <span className="truncate">{conv.title}</span>
                      </button>

                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6 opacity-0 transition-opacity group-hover:opacity-100"
                        title="Rename"
                        onClick={() => {
                          setRenamingId(conv.id);
                          setRenameDraft(conv.title);
                        }}
                      >
                        <Pencil className="size-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6 text-[var(--muted-foreground)] opacity-0 transition-opacity hover:text-[var(--destructive)] group-hover:opacity-100"
                        title="Delete"
                        onClick={() => setPendingDeleteId(conv.id)}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  const desktopSidebar = desktopSidebarOpen ? (
    <aside className="hidden w-64 shrink-0 border-r border-[var(--border)] bg-[var(--card)]/70 lg:block">
      {renderConversationListContent()}
    </aside>
  ) : null;

  const activeModelLabel = harnessSettings.preferredModelId || 'openrouter/free (Auto)';

  const headerBar = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)]/80 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Sheet open={mobileConvOpen} onOpenChange={setMobileConvOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Conversations">
              <Menu className="size-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Conversations</SheetTitle>
              <SheetDescription>Switch tutor sessions</SheetDescription>
            </SheetHeader>
            {renderConversationListContent()}
          </SheetContent>
        </Sheet>

        <Button
          variant="ghost"
          size="icon"
          className="hidden lg:inline-flex"
          onClick={() => setDesktopSidebarOpen((prev) => !prev)}
          aria-label={desktopSidebarOpen ? 'Hide chat history' : 'Show chat history'}
        >
          {desktopSidebarOpen ? (
            <PanelLeftClose className="size-4" />
          ) : (
            <PanelLeftOpen className="size-4" />
          )}
        </Button>

        <Dialog open={contextDialogOpen} onOpenChange={setContextDialogOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
              <Compass className="size-3.5 text-[var(--primary)]" />
              <span className="max-w-44 truncate">
                {activeTopic
                  ? `${activeSubject ? `${activeSubject.code} · ` : ''}${activeTopic.title}`
                  : activeSubject
                    ? activeSubject.name
                    : isBn
                      ? 'বিষয় ও নোট নির্বাচন'
                      : `Bind ${getLabel('topic')} / Doc`}
              </span>
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {isBn ? 'টিউটর পাঠ্যক্রম ও নোট প্রসঙ্গ' : 'Tutor Syllabus & Document Context'}
              </DialogTitle>
              <DialogDescription>
                {isBn
                  ? 'সরকারি বা কাস্টম বিষয়, অধ্যায়, টপিক এবং আপলোডকৃত ডকুমেন্ট সংযুক্ত করুন।'
                  : 'Bind official or custom curriculum nodes, uploaded study notes, language, and session instructions.'}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-1">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">{getLabel('subject')}</Label>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      setSelectedChapterId('');
                      setSelectedTopicId('');
                    }}
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
                  >
                    <option value="">All {getLabel('subject', 'plural')}</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">{getLabel('chapter')}</Label>
                  <select
                    value={selectedChapterId}
                    onChange={(e) => {
                      setSelectedChapterId(e.target.value);
                      setSelectedTopicId('');
                    }}
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
                  >
                    <option value="">All {getLabel('chapter', 'plural')}</option>
                    {filteredChapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.chapterNumber}. {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{getLabel('topic')}</Label>
                <select
                  value={selectedTopicId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedTopicId(nextId);
                    const matched = topics.find((t) => t.id === nextId);
                    if (matched) {
                      setSelectedSubjectId(matched.subjectId);
                      setSelectedChapterId(matched.chapterId);
                    }
                  }}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
                >
                  <option value="">General Study (No Specific {getLabel('topic')})</option>
                  {filteredTopics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">
                  {isBn ? 'আপলোডকৃত ডকুমেন্ট (RAG)' : 'Attached Uploaded Document (RAG)'}
                </Label>
                <select
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-sm"
                >
                  <option value="">None attached</option>
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title} ({doc.originalFilename})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">
                  {isBn ? 'সেশন ভিত্তিক অতিরিক্ত নির্দেশনা' : 'Session Prompt Override'}
                </Label>
                <Textarea
                  rows={2}
                  value={customSystemPrompt}
                  onChange={(e) => setCustomSystemPrompt(e.target.value)}
                  placeholder="Optional instructions specific to this conversation..."
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setContextDialogOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" disabled={savingContext} onClick={() => void handleSaveContext()}>
                {savingContext ? <Loader2 className="size-3.5 animate-spin" /> : null}
                <span>{isBn ? 'প্রসঙ্গ প্রয়োগ করুন' : 'Apply Context'}</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {activeDoc ? (
          <Badge variant="accent" className="hidden gap-1 sm:inline-flex">
            <FileText className="size-3" />
            <span className="max-w-32 truncate">{activeDoc.title}</span>
          </Badge>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <HarnessSettingsSheet
          settings={harnessSettings}
          permittedModels={permittedModels}
          allowUserModelOverride={allowUserModelOverride}
          subjects={subjects}
          subjectLabel={getLabel('subject')}
          isBn={isBn}
          onSettingsUpdated={(next) => {
            setHarnessSettings(next);
            setWebSearchEnabled(next.enableWebSearch);
            setUseUploadedDocs(next.useUploadedDocs);
            setChatLanguage(next.preferredLanguage);
            setDepth(next.explanationDepth);
          }}
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {apiError ? (
        <InlineAlert
          variant={apiError.status === 401 ? 'warning' : 'destructive'}
          title={
            apiError.status === 401
              ? isBn
                ? 'সাইন ইন প্রয়োজন'
                : 'Authentication Required'
              : isBn
                ? 'টিউটর সংযোগ ত্রুটি'
                : 'AI Tutor Request Issue'
          }
          description={apiError.message}
          action={
            apiError.status === 401 ? (
              <Link href="/login">
                <Button size="sm" variant="default">
                  {isBn ? 'সাইন ইন করুন' : 'Sign In'}
                </Button>
              </Link>
            ) : (
              <Button size="sm" variant="outline" onClick={() => void loadWorkspace()}>
                Retry
              </Button>
            )
          }
        />
      ) : null}

      <AIChatContainer
        sidebar={desktopSidebar}
        header={headerBar}
        composer={
          <AIPromptInput
            value={promptInput}
            onChange={setPromptInput}
            onSubmit={() => void submitPrompt()}
            onStop={handleStopGeneration}
            sending={sending}
            enableWebSearch={webSearchEnabled}
            onToggleWebSearch={() => setWebSearchEnabled((prev) => !prev)}
            useUploadedDocs={useUploadedDocs}
            onToggleUploadedDocs={() => setUseUploadedDocs((prev) => !prev)}
            hasAttachedDoc={Boolean(selectedDocId)}
            responseStyle={responseStyle}
            onChangeResponseStyle={setResponseStyle}
            activeModelLabel={activeModelLabel}
            isBn={isBn}
          />
        }
      >
        <AIMessageScroller dependencyKey={`${messages.length}-${streamingContent ?? ''}-${livePhase ?? ''}`}>
          {loadingWorkspace || loadingMessages ? (
            <div className="space-y-4">
              <Skeleton className="ml-auto h-14 w-2/3 rounded-2xl" />
              <Skeleton className="h-32 w-full rounded-2xl" />
              <Skeleton className="h-24 w-4/5 rounded-2xl" />
            </div>
          ) : messages.length === 0 && streamingContent === null ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="flex size-12 items-center justify-center rounded-2xl bg-[var(--primary)]/12 text-[var(--primary)]">
                <Sparkles className="size-6" />
              </div>
              <h2 className="mt-4 text-xl font-bold tracking-tight">
                {activeTopic
                  ? activeTopic.title
                  : isBn
                    ? 'LearnMate AI সাবজেক্ট টিউটর'
                    : 'LearnMate AI Subject Tutor'}
              </h2>
              <p className="mt-2 max-w-md text-sm text-[var(--muted-foreground)]">
                {isBn
                  ? 'ধাপে ধাপে ব্যাখ্যা, উদাহরণ, ব্যক্তিগত নোট ও যাচাইকৃত ওয়েব উৎসসহ যেকোনো প্রশ্ন করুন।'
                  : 'Ask questions grounded in your syllabus, uploaded study documents, or verified web research with inline citations.'}
              </p>

              <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {QUICK_STARTER_PROMPTS.map((starter, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void submitPrompt(starter)}
                    className="flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-left text-xs transition-colors hover:border-[var(--primary)]/50 hover:bg-[var(--secondary)]/50"
                  >
                    <BookOpen className="mt-0.5 size-3.5 shrink-0 text-[var(--primary)]" />
                    <span>{starter}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg, idx) => (
                <AIMessageItem
                  key={msg.id}
                  message={msg}
                  canRegenerate={idx === lastAssistantIndex && msg.role === 'assistant'}
                  isCopied={copiedId === msg.id}
                  isBn={isBn}
                  onCopy={handleCopyMessage}
                  onRegenerate={handleRegenerateLatest}
                  onFeedback={handleFeedback}
                />
              ))}

              {streamingContent !== null ? (
                <div className="space-y-2.5">
                  {livePhase ? (
                    <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-xs text-[var(--muted-foreground)]">
                      <Loader2 className="size-3.5 animate-spin text-[var(--primary)]" />
                      <span>{livePhase}</span>
                    </div>
                  ) : null}
                  {liveActivities.length > 0 ? (
                    <ToolActivityList activities={liveActivities} isBn={isBn} />
                  ) : null}
                  {streamingContent ? (
                    <AIMessageItem
                      message={{
                        id: 'streaming-draft',
                        role: 'assistant',
                        content: streamingContent,
                        isDocumentGrounded: Boolean(selectedDocId && useUploadedDocs),
                        sourceReferences: liveSources,
                        createdAt: new Date().toISOString(),
                      }}
                      isStreaming
                      isBn={isBn}
                    />
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </AIMessageScroller>
      </AIChatContainer>

      <AIConfirmation
        open={pendingDeleteId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteId(null);
        }}
        destructive
        busy={deletingConv}
        title={isBn ? 'কথোপকথন মুছে ফেলবেন?' : 'Delete this tutor conversation?'}
        description={
          isBn
            ? 'এই সেশনের সমস্ত বার্তা এবং উদ্ধৃতি স্থায়ীভাবে মুছে যাবে।'
            : 'All messages and saved source citations in this thread will be permanently deleted.'
        }
        confirmLabel={isBn ? 'স্থায়ীভাবে মুছুন' : 'Delete Conversation'}
        onConfirm={handleDeleteConversation}
      />
    </div>
  );
}
