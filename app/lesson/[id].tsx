import { useState, useCallback, useEffect, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, TextInput, Alert, Keyboard, Platform, ActivityIndicator, BackHandler, Modal, type ScrollViewInstance } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import * as FileSystem from 'expo-file-system/legacy';
import { useCourseStore, useAuthStore } from '@/store';
import { useQuiz, useExercise, useCoins, useScreenProtection, useChatBlocks, usePlaybackActive } from '@/hooks';
import { quizApi, exerciseApi, progressApi, weeklyStreakApi, mediaApi, lessonApi, feedbackApi, leaderboardApi, coursesApi, lessonChatApi, lessonHelpApi, codoScriptsApi, cloudFrontCookieHeader, type LessonReviewsData, type LessonChatMessage } from '@/api';
import { StorageService, DownloadService, XPService, XP_REWARDS, seedHelpCache, stopCodoVoice } from '@/services';
import { userScopedKey } from '@/services/storage.service';
import type { ApiError } from '@/api/client';
import { VideoPlayer } from '@/components/lesson/VideoPlayer';
import { PdfViewer } from '@/components/lesson/PdfViewer';
import { CoinsModal } from '@/components/common/CoinsModal';
import { LiveIcon } from '@/components/live/LiveIcons';
import { CoinRewardToast } from '@/components/common/CoinRewardToast';
import { celebrate } from '@/components/fun';
import { CodoHelpButton, CodoAnswerCard } from '@/components/lesson/CodoHelp';
import { CodoPromptModal } from '@/components/lesson/CodoPromptModal';
import { QuizDonePopup } from '@/components/lesson/QuizDonePopup';
import { LessonLeaderboardModal } from '@/components/lesson/LessonLeaderboardModal';
import { getWatchlist, setWatchlist } from '@/utils/watchlist.util';
import { serverMessage } from '@/utils/apiErrors';
import { ChatMessageMenu, type MenuTarget } from '@/components/chat/ChatMessageMenu';
import { ChatRulesNotice } from '@/components/chat/ChatRulesNotice';
import { getPlayCache, setPlayCache, getHlsAuthCache, setHlsAuthCache, type PlayData } from '@/utils/playCache.util';
import { LightColors as Colors, Spacing, Typography, FontWeight, Radius, type Theme, useAppTheme, useThemedStyles } from '@/theme';

// 'asknow' is the lesson Q&A tab (desktop calls it "AskNow"). Renamed from the
// earlier 'doubts' key so the tab, deep-link, and empty-state all read "AskNow".
type Tab = 'notes' | 'quiz' | 'exercise' | 'streak' | 'rate' | 'asknow';

// The signed "play" data cache (45-min TTL) now lives in a shared util module
// (@/utils/playCache.util) so the global Refresh can clear it. See getPlayCache /
// setPlayCache / clearPlayCache. PlayData is imported from there too.

// Lesson IDs for which Codo's "take a quiz?" nudge has ALREADY been shown this
// app session. Module-scoped so it survives the lesson screen remounting (e.g.
// navigating forward to the next lesson, then pressing back to this one). This
// prevents Codo from re-asking on a lesson the user already answered/declined
// when they simply revisit it. It resets on app restart — a genuine fresh
// re-watch to 90% in a new session will prompt again.
const _codoPromptedLessons = new Set<string>();

/** Quiz end: the score opens by itself this long after a CORRECT last answer (same as website/desktop). */
const QUIZ_AUTO_SCORE_MS = 2000;
/** Quiz end: how long the "Quiz complete!" popup shows before Codo's thank-you card. */
const QUIZ_DONE_POPUP_MS = 2500;

/**
 * Message when an Exercise / Streak answer could not be graded. The server's
 * "checker busy" text (503 AI_UNAVAILABLE) is shown as-is; anything else
 * (timeout, 504, no internet) gets a generic try-again line.
 */
function gradingErrorMessage(e: unknown): string {
  const err = e as ApiError | undefined;
  if (err?.code === 'AI_UNAVAILABLE' && err.message) return err.message;
  return "Couldn't check your answer right now. Please try again in a minute.";
}

export default function LessonScreen() {
  const TH = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  // resume=1: opened from the dashboard's Continue Learning "Resume" button.
  const { id, tab, resume } = useLocalSearchParams<{ id: string; tab?: string; resume?: string }>();
  // #1107: no screenshots / screen recording of paid lesson content.
  useScreenProtection('lesson');
  // False while another page is open on top (e.g. the code editor) or the app is in
  // the background: the video pauses and Codo's voice stops.
  const playbackActive = usePlaybackActive();
  const { activeCourse, activeLesson, activeModule, lessonContext } = useCourseStore();
  const setActiveLesson = useCourseStore((s) => s.setActiveLesson);
  const xpUserId = useAuthStore((s) => s.user?.id);
  const currentUserEmail = useAuthStore((s) => s.user?.email);
  // Initial tab honours a ?tab= deep-link (e.g. from a lesson_question /
  // lesson_answer notification → jump straight to the AskNow chat). Accept both
  // 'asknow' and the legacy 'doubts' param so older notification links still work.
  const [activeTab, setActiveTab] = useState<Tab>(
    tab === 'asknow' || tab === 'doubts' ? 'asknow' : 'notes'
  );
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [currentQuizIndex, setCurrentQuizIndex] = useState(0);
  const [quizScore, setQuizScore] = useState({ correct: 0, total: 0 });
  // quizCompleted = every question answered (saved, counts as attempted).
  // quizFinished = the student opened their score ("See my score", or 2 s after a correct
  // last answer) — so the last question shows its result and Codo help first, like the others.
  const [quizCompleted, setQuizCompleted] = useState(false);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizDonePopup, setQuizDonePopup] = useState(false);
  const [quizCoins, setQuizCoins] = useState(0);
  const quizScoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [quizAttemptedBefore, setQuizAttemptedBefore] = useState(false);
  const [exerciseAttemptedBefore, setExerciseAttemptedBefore] = useState(false);
  // Expanded full-screen quiz view (same content, Close returns to inline tab).
  const [quizExpanded, setQuizExpanded] = useState(false);
  // Lesson leaderboard (🏆 under the video): quiz + coding-exercise boards for THIS lesson.
  const [lessonBoardOpen, setLessonBoardOpen] = useState(false);
  // Once the student manually closes the expanded quiz, don't auto-reopen it
  // for this tab visit (so Close actually stays closed).
  const quizAutoOpenedRef = useRef(false);
  const [exerciseAnswers, setExerciseAnswers] = useState<Record<string, string>>({});
  const [exerciseResults, setExerciseResults] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  // Coin reward toast (after quiz awards coins — mirrors desktop)
  const [coinToast, setCoinToast] = useState<{ coins: number; badge?: string; rank?: number } | null>(null);
  // Exercise rank (course-level) — shown after a submission (mirrors desktop)
  const [exerciseRank, setExerciseRank] = useState<{ rank: number; totalStudents: number; score: number } | null>(null);
  const [exerciseRankLoading, setExerciseRankLoading] = useState(false);
  const [exerciseRankLoaded, setExerciseRankLoaded] = useState(false);

  const lessonId = activeLesson?.id ?? id;
  const courseId = lessonContext?.courseId ?? '';
  const queryClient = useQueryClient();
  // Chat: students this student hid, the ⋮ menu of a message, and messages already reported by me
  // (hidden from my screen after reporting).
  const { blockedIds, block: hideUser } = useChatBlocks();
  const [menuTarget, setMenuTarget] = useState<MenuTarget | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());
  const [lessonCompleted, setLessonCompleted] = useState(false);

  // ── Codo "lesson complete → take a quiz?" nudge ──────────────────────────
  // Fixed Codo lines (same for everyone, DB-backed, no AI). Fetched once.
  const [codoScripts, setCodoScripts] = useState<Record<string, string>>({});
  // The quiz-offer popup (shown when the student tries to LEAVE after watching
  // ≥90%, if they haven't done/attempted the quiz yet).
  const [showQuizPrompt, setShowQuizPrompt] = useState(false);
  // The thank-you popup (shown once the quiz is completed).
  const [showQuizThanks, setShowQuizThanks] = useState(false);
  // Guards so each popup nags at most once per lesson visit.
  const quizPromptShownRef = useRef(false);
  const quizThanksShownRef = useRef(false);
  // When the user is leaving and we intercept to show the prompt, we hold the
  // navigation action here so "Not now" can resume it.
  const pendingLeaveRef = useRef<null | (() => void)>(null);

  // Video engagement: like/dislike reactions + view count (mirrors desktop)
  const [likes, setLikes] = useState(0);
  const [dislikes, setDislikes] = useState(0);
  const [views, setViews] = useState(0);
  const [userReaction, setUserReaction] = useState<'like' | 'dislike' | null>(null);
  const viewRecorded = useRef(false);

  // Per-lesson rating (Rate tab) — mirrors desktop
  const [lessonRating, setLessonRating] = useState(0);
  const [rateFeedback, setRateFeedback] = useState('');
  const [rateSubmitting, setRateSubmitting] = useState(false);
  const [rateMessage, setRateMessage] = useState<{ text: string; success: boolean } | null>(null);
  const [reviewsData, setReviewsData] = useState<LessonReviewsData | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  // Whether THIS user has already rated the current lesson. A lesson may be
  // rated only ONCE — this locks the Rate tab (matches desktop). Detected by
  // comparing the current user's email local-part to each review's studentName.
  const [lessonAlreadyRated, setLessonAlreadyRated] = useState(false);

  // Doubts / Q&A group chat (mirrors desktop lesson-chat). Enrolled students ask
  // doubts; the course instructor replies. RN has no EventSource, so live updates
  // use polling on the server's `after` cursor while the Doubts tab is open.
  const [chatMessages, setChatMessages] = useState<LessonChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatIsInstructor, setChatIsInstructor] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  // Who answers a student's question: Codo first (+ teacher notified) or the teacher only.
  const [askTo, setAskTo] = useState<'codo' | 'teacher'>('codo');
  const [teacherSentNote, setTeacherSentNote] = useState(false);
  const [chatRefreshing, setChatRefreshing] = useState(false);
  // Tracks whether history has been loaded for this lesson (so opening the tab
  // loads once). State, not ref, so the load effect reacts correctly.
  const [chatLoaded, setChatLoaded] = useState(false);
  // Why the discussion could not be loaded (e.g. "Your parent has turned chat
  // off..."), shown under the list like the website. Empty = no problem.
  const [chatError, setChatError] = useState('');
  const chatSeenIdsRef = useRef<Record<string, true>>({}); // de-dupe by message id
  const chatCursorRef = useRef<string | null>(null);       // newest createdAt seen

  // Invalidate dashboard when leaving lesson — so lastWatched card updates instantly
  useEffect(() => {
    return () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    };
  }, []);

  // Load XP state for the current user (frontend gamification)
  useEffect(() => {
    if (xpUserId) XPService.init(xpUserId);
  }, [xpUserId]);

  // Coins
  const { data: coinsData } = useCoins();
  const totalCoins = coinsData?.totalCoins ?? 0;
  const [coinsModalVisible, setCoinsModalVisible] = useState(false);

  const scrollViewRef = useRef<ScrollViewInstance>(null);
  // Dedicated scroll ref for the AskNow message list (its own bounded, scrollable
  // area so a long conversation scrolls independently and the composer stays
  // pinned/visible below it).
  const chatScrollRef = useRef<ScrollViewInstance>(null);

  // Track keyboard visibility — collapse video when keyboard is open (like YouTube)
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  // Keyboard height — used to pad the scroll area so the AskNow composer is
  // lifted ABOVE the keyboard (visible while typing, even after a long chat).
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardVisible(true);
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 60);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
    });
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  // PDF Viewer
  const [pdfViewerVisible, setPdfViewerVisible] = useState(false);
  // The URL currently shown in the PDF viewer. Defaults to the lesson notes, but
  // a study-material row can open its own signed URL here before showing.
  const [pdfViewerUrl, setPdfViewerUrl] = useState<string | null>(null);

  // Module notes file — comes from the course response (materials are signed
  // up front by the backend). Under Notes we show the SINGLE module file whose
  // title/filename ends with the literal text "ppt" (naming convention marking
  // "this is the lesson notes to show"), e.g. "Module4-ppt.pdf".
  const notesMaterial = (() => {
    const mats = activeModule?.materials ?? [];
    const endsWithPpt = (s?: string) =>
      /ppt$/i.test((s || '').replace(/\.[^.]+$/, '').trim());
    return mats.find((m) => endsWithPpt(m.title)) ?? null;
  })();

  // Download status
  const [videoDownloaded, setVideoDownloaded] = useState(false);
  const [pdfDownloaded, setPdfDownloaded] = useState(false);
  const [savedToWatchlist, setSavedToWatchlist] = useState(false);

  // Selected video quality (from the player) — download uses exactly this quality.
  const [selectedQuality, setSelectedQuality] = useState('Original');
  const [selectedVideoUrl, setSelectedVideoUrl] = useState<string | null>(null);

  // "Sign on play": the course response no longer carries signed video/quality
  // URLs (signed on demand to keep course-open fast). Fetch this lesson's signed
  // playable data when the screen opens, and use it for the player.
  // Raw state is tagged with the lesson it belongs to. `playData` is DERIVED:
  //   • a cached entry for the current lesson is read synchronously during
  //     render, so a prefetched "Next" lesson has its data in the FIRST frame;
  //   • otherwise the fetched state is used only if it's for this lesson.
  // This guarantees the previous lesson's data is never shown for even one
  // render after navigation (which used to start the old/MP4 source briefly).
  const [playState, setPlayData_] = useState<{ lessonId: string; data: PlayData } | null>(null);
  const setPlayData = (data: PlayData | null) =>
    setPlayData_(data && lessonId ? { lessonId, data } : null);
  const playData: PlayData | null =
    (lessonId ? getPlayCache(lessonId) : null)
    ?? (playState && playState.lessonId === lessonId ? playState.data : null);

  useEffect(() => {
    let cancelled = false;
    if (!lessonId) return;

    // 45-min cache (shared util so Refresh can clear it): presigned S3 URLs are
    // valid 60 min, so reusing within 45 min is safe (15-min buffer) and lets
    // re-opening the same lesson replay instantly without another signing call.
    // (Already used synchronously above — nothing to fetch.)
    if (getPlayCache(lessonId)) return;

    coursesApi
      .getLessonPlay(lessonId)
      .then((res) => {
        if (cancelled || !res?.success || !res.lesson) return;
        const data: PlayData = {
          videoUrl: res.lesson.videoUrl || '',
          qualityUrls: res.lesson.qualityUrls || {},
          hlsQualities: res.lesson.hlsQualities || [],
          notes: res.lesson.notes,
          mediaId: res.lesson.mediaId ?? null,
          hlsMasterUrl: res.lesson.hlsMasterUrl ?? null,
          hlsStatus: res.lesson.hlsStatus ?? 'none',
        };
        // Only cache a FULLY-READY response. If the lesson has a video but its
        // qualities aren't ready yet (still processing on the server), caching
        // here would pin an empty-qualities response for 45 min — so re-opening
        // (even as another user, since this cache is device-wide and keyed by
        // lessonId only) would keep showing no qualities. Skip caching in that
        // case so the next open re-fetches and picks up the finished qualities.
        // An HLS-ready lesson has NO MP4 qualities by design, so it is not
        // "still processing" — it must be cached (else Next-lesson prefetch
        // would never work for HLS-only videos).
        const hlsReady = data.hlsStatus === 'ready' && !!data.hlsMasterUrl;
        const videoStillProcessing =
          !!data.videoUrl && Object.keys(data.qualityUrls).length === 0 && !hlsReady;
        if (!videoStillProcessing) {
          setPlayCache(lessonId, data);
        }
        setPlayData(data);
      })
      .catch((err: { status?: number }) => {
        if (cancelled || !courseId) return;
        // Lesson removed (404): the player can never load, so show this course's
        // lesson list instead. Offline (no HTTP status) does the same only when
        // opened from Resume; otherwise the screen keeps its offline behaviour.
        if (err?.status === 404 || (err?.status === undefined && resume === '1')) {
          router.dismissTo(`/course/${courseId}`);
        }
      });
    return () => { cancelled = true; };
  }, [lessonId]);

  // Prefetch the NEXT lesson's signed play URL into the cache once THIS lesson's
  // play data has loaded — so hitting "Next" opens instantly. Uses the WHOLE
  // course sequence (activeCourse.modules flattened) so it also prefetches the
  // next module's first lesson when the current one is a module's last lesson.
  // Only the tiny signed URL (never the video bytes), only if not already warm.
  // Fires ~4s after play data lands so it never competes with the current load.
  useEffect(() => {
    if (!playData) return;
    // Build the course-wide ordered lesson sequence; fall back to the single
    // active module if the full course isn't available.
    const seq = (activeCourse?.modules?.length
      ? activeCourse.modules.flatMap((m) => m.lessons ?? [])
      : (activeModule?.lessons ?? []));
    if (!seq.length) return;
    const idx = seq.findIndex((l) => l.id === lessonId);
    const next = idx >= 0 ? seq[idx + 1] : null;
    if (!next) return;

    // Warm the next lesson's CloudFront cookies (/hls-auth) — runs only
    // for HLS-ready lessons and never touches the lesson being watched.
    const warmAuth = (data: PlayData) => {
      if (data.hlsStatus !== 'ready' || !data.hlsMasterUrl) return;
      if (getHlsAuthCache(next.id)) return; // already warm
      coursesApi
        .getLessonHlsAuth(next.id)
        .then((r) => {
          if (r?.success && r.hlsReady && r.masterUrl && r.cookies) {
            setHlsAuthCache(next.id, { masterUrl: r.masterUrl, cookies: r.cookies });
          }
        })
        .catch(() => {});
    };

    const warmedPlay = getPlayCache(next.id);
    if (warmedPlay) {
      // Play data already cached — just make sure the cookies are warm too.
      const t0 = setTimeout(() => warmAuth(warmedPlay), 4000);
      return () => clearTimeout(t0);
    }

    const t = setTimeout(() => {
      coursesApi
        .getLessonPlay(next.id)
        .then((res) => {
          if (!res?.success || !res.lesson) return;
          const data: PlayData = {
            videoUrl: res.lesson.videoUrl || '',
            qualityUrls: res.lesson.qualityUrls || {},
            hlsQualities: res.lesson.hlsQualities || [],
            notes: res.lesson.notes,
            mediaId: res.lesson.mediaId ?? null,
            hlsMasterUrl: res.lesson.hlsMasterUrl ?? null,
            hlsStatus: res.lesson.hlsStatus ?? 'none',
          };
          // Don't warm the cache with a still-processing response — same
          // reasoning as the main fetch above (HLS-ready is NOT processing).
          const hlsReady = data.hlsStatus === 'ready' && !!data.hlsMasterUrl;
          const videoStillProcessing =
            !!data.videoUrl && Object.keys(data.qualityUrls).length === 0 && !hlsReady;
          if (!videoStillProcessing) {
            setPlayCache(next.id, data);
            warmAuth(data);
          }
        })
        .catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, [playData, activeCourse, activeModule, lessonId]);

  // Playable source: prefer the freshly-signed play data, fall back to whatever
  // the lesson object had (keeps old cached content / free previews working).
  const playVideoUrl = playData?.videoUrl || activeLesson?.videoUrl || '';
  const playQualityUrls = (playData && Object.keys(playData.qualityUrls).length > 0)
    ? playData.qualityUrls
    : activeLesson?.qualityUrls;
  const playHlsQualities = (playData && playData.hlsQualities.length > 0)
    ? playData.hlsQualities
    : activeLesson?.hlsQualities;

  // ── HLS (adaptive) playback via CloudFront signed cookies ──────────────────
  // When the server reports HLS is ready (play data carries a CloudFront master
  // URL + hlsStatus 'ready'), fetch the short-lived signed cookies that
  // authorize the whole hls/<mediaId>/* prefix, then hand the master .m3u8 +
  // a Cookie header to the player. ExoPlayer (react-native-video on Android)
  // forwards source.headers on every manifest + segment request, so one header
  // authorizes the entire adaptive stream. If anything is missing/unready, we
  // leave hlsSource null and the player falls back to the MP4 qualityUrls.
  // Tagged with the lesson + master it belongs to, so a stale source from the
  // previous lesson (or the render before the auth effect runs) is never used.
  const [hlsSourceState, setHlsSource] = useState<{ url: string; cookieHeader: string; lessonId: string } | null>(null);
  // True once hls-auth has settled (either with cookies or confirmed no-HLS).
  // Used to hold the video source until we know whether to play HLS or MP4,
  // eliminating the wasted MP4 load attempt that happens when HLS auth is still
  // in flight — without this, the player starts loading the signed MP4 URL,
  // then immediately remounts to load the HLS master URL (~1s later), which the
  // user sees as 2-3 load attempts / spinning before the video plays.
  // Which lesson's auth attempt has finished (success OR failure). Comparing it
  // to the CURRENT lessonId — instead of a plain boolean — closes the one-render
  // gap where the play data has arrived but the auth effect hasn't reset the
  // flag yet: in that render a stale `true` used to hand the player the MP4 URL
  // (load 1), then the reset showed the spinner (load 2), then HLS (load 3).
  const [hlsAuthDoneFor, setHlsAuthDoneFor] = useState<string | null>(null);
  // Does the current lesson's play data expect HLS?
  const expectsHls = !!playData && playData.hlsStatus === 'ready' && !!playData.hlsMasterUrl;

  // Warm cookies are read SYNCHRONOUSLY during render, so a prefetched next
  // lesson gets its HLS source in the very first render — no MP4 attempt and no
  // effect round-trip.
  const warmAuth = expectsHls ? getHlsAuthCache(lessonId) : null;
  const warmCookieHeader = warmAuth ? cloudFrontCookieHeader(warmAuth.cookies) : '';

  const hlsSource: { url: string; cookieHeader: string } | null =
    (hlsSourceState && hlsSourceState.lessonId === lessonId)
      ? { url: hlsSourceState.url, cookieHeader: hlsSourceState.cookieHeader }
      : (warmAuth && warmCookieHeader)
        ? { url: warmAuth.masterUrl, cookieHeader: warmCookieHeader }
        : null;

  // Player may start only when we KNOW the source for the current lesson:
  //   • play data present, and
  //   • no HLS expected (MP4 lesson), or HLS source ready, or the auth attempt
  //     for THIS lesson has finished (success or failure → MP4 fallback).
  const hlsAuthResolved = !!playData && (
    !expectsHls || !!hlsSource || hlsAuthDoneFor === lessonId
  );

  useEffect(() => {
    let cancelled = false;
    if (!lessonId || !playData) return;
    if (!expectsHls) return;          // MP4 lesson — nothing to fetch
    if (getHlsAuthCache(lessonId)) {  // warm — already resolved during render
      setHlsAuthDoneFor(lessonId);
      return;
    }

    coursesApi
      .getLessonHlsAuth(lessonId)
      .then((res) => {
        if (cancelled) return;
        if (res?.success && res.hlsReady && res.masterUrl && res.cookies) {
          const cookieHeader = cloudFrontCookieHeader(res.cookies);
          if (cookieHeader) {
            setHlsAuthCache(lessonId, { masterUrl: res.masterUrl, cookies: res.cookies });
            setHlsSource({ url: res.masterUrl, cookieHeader, lessonId });
          }
        }
        // Settled either way — let the player start (HLS, or MP4 fallback).
        setHlsAuthDoneFor(lessonId);
      })
      .catch(() => {
        if (!cancelled) setHlsAuthDoneFor(lessonId); // non-fatal — MP4 fallback
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId, playData?.hlsStatus, playData?.hlsMasterUrl]);

  // ── Next lesson (continuous across modules) — for the "Next Lesson" button ──
  // Build the course-wide ordered sequence and find the lesson right after this
  // one, along with the module it belongs to (so we can set it active correctly).
  const nextLessonInfo = (() => {
    const mods = activeCourse?.modules ?? (activeModule ? [activeModule] : []);
    if (!mods.length) return null;
    const flat: { lesson: any; module: any }[] = [];
    for (const m of mods) for (const l of (m.lessons ?? [])) flat.push({ lesson: l, module: m });
    const idx = flat.findIndex((x) => x.lesson.id === lessonId);
    if (idx < 0 || idx + 1 >= flat.length) return null; // last lesson of the course
    return flat[idx + 1];
  })();

  // Holds the latest Codo "take a quiz?" gate so goToNextLesson (defined before
  // the gate) can call it without a use-before-declaration issue.
  const quizNudgeRef = useRef<((proceed: () => void) => boolean) | null>(null);

  const goToNextLesson = useCallback(() => {
    if (!nextLessonInfo) return;
    const { lesson, module } = nextLessonInfo;
    // The actual navigation to the next lesson.
    const go = () => {
      // Set the next lesson active (so the reused screen has full context), then
      // navigate. Its play URL was prefetched, so it opens near-instantly.
      setActiveLesson(lesson, module, lessonContext?.courseId ?? '', lessonContext?.courseTitle ?? '');
      router.push(`/lesson/${lesson.id}`);
    };
    // If the current lesson is ≥90% watched with an unattempted quiz, Codo asks
    // first; "Not now" runs `go`. Otherwise navigate immediately.
    if (quizNudgeRef.current && quizNudgeRef.current(go)) return;
    go();
  }, [nextLessonInfo, setActiveLesson, lessonContext]);

  // Check download status on mount
  useEffect(() => {
    if (lessonId) {
      DownloadService.isDownloaded(lessonId, 'video').then(setVideoDownloaded);
      DownloadService.isDownloaded(lessonId, 'pdf').then(setPdfDownloaded);
      // Check watchlist (user-scoped)
      getWatchlist().then((items) => {
        setSavedToWatchlist(items.some((i) => i.lessonId === lessonId));
      });
    }
  }, [lessonId]);

  const { data: quizData } = useQuiz(lessonId);
  const { data: exerciseData } = useExercise(lessonId);

  // Check if quiz was previously attempted for this lesson (user-scoped key so
  // different users on the same device don't share attempted/completed state).
  useEffect(() => {
    if (!lessonId) return;
    // RESET per-lesson state first — the screen is reused across lessons, so
    // without this the previous lesson's "attempted" (true) leaks into a new
    // lesson and wrongly suppresses Codo's quiz nudge. Mirrors the desktop fix.
    setQuizAttemptedBefore(false);
    setQuizCompleted(false);
    setQuizFinished(false);
    setQuizDonePopup(false);
    setQuizCoins(0);
    if (quizScoreTimerRef.current) { clearTimeout(quizScoreTimerRef.current); quizScoreTimerRef.current = null; }
    quizPromptShownRef.current = false;
    quizThanksShownRef.current = false;
    userScopedKey('ck_quiz_attempted_lessons').then((key) =>
      StorageService.getObject<string[]>(key).then((attempted) => {
        if (attempted && attempted.includes(lessonId)) {
          setQuizAttemptedBefore(true);
        }
      })
    );
  }, [lessonId]);

  // Backend is the source of truth for "already attempted" — the QuizAttempt
  // table persists across app reinstalls/updates (local storage doesn't). OR it
  // with the local flag so we never lose attempted state. When the backend says
  // attempted, also seed the local cache so offline reads stay consistent.
  useEffect(() => {
    if (lessonId && quizData?.attempted) {
      setQuizAttemptedBefore(true);
      userScopedKey('ck_quiz_attempted_lessons').then(async (key) => {
        const attempted = (await StorageService.getObject<string[]>(key)) ?? [];
        if (!attempted.includes(lessonId)) {
          attempted.push(lessonId);
          await StorageService.setObject(key, attempted);
        }
      });
    }
  }, [lessonId, quizData?.attempted]);

  // Exercise "already attempted" — same local-storage pattern as quiz.
  // Reset on lesson change, then check the stored set.
  useEffect(() => {
    if (!lessonId) return;
    setExerciseAttemptedBefore(false);
    userScopedKey('ck_exercise_attempted_lessons').then((key) =>
      StorageService.getObject<string[]>(key).then((attempted) => {
        if (attempted && attempted.includes(lessonId)) {
          setExerciseAttemptedBefore(true);
        }
      })
    );
  }, [lessonId]);

  // Fetch weekly streak for this lesson
  const { data: streakData } = useQuery({
    queryKey: ['streak-lesson', lessonId],
    queryFn: () => weeklyStreakApi.getByLesson(lessonId),
    enabled: !!lessonId,
    staleTime: 1000 * 60 * 10,
  });

  const quizzes = quizData?.quizzes ?? [];

  // Auto-open the full-screen quiz the moment the Quiz tab is active and a quiz
  // exists (so the student doesn't have to tap "Open"). Only auto-opens ONCE
  // per tab visit — if they manually Close, it stays closed. Resets when they
  // leave the quiz tab so re-entering auto-opens again.
  useEffect(() => {
    if (activeTab === 'quiz' && quizzes.length > 0 && !quizCompleted && !quizAutoOpenedRef.current) {
      quizAutoOpenedRef.current = true;
      setQuizExpanded(true);
    }
    if (activeTab !== 'quiz') {
      quizAutoOpenedRef.current = false; // allow auto-open next time they open the tab
    }
  }, [activeTab, quizzes.length, quizCompleted]);

  // Score opened: "Quiz complete!" popup first, then (after a moment) close the
  // full-screen quiz and show Codo's thank-you card — never both at once. Once per lesson.
  useEffect(() => {
    if (!quizFinished || quizThanksShownRef.current) return;
    quizThanksShownRef.current = true;
    setQuizDonePopup(true);
    const t = setTimeout(() => {
      setQuizDonePopup(false);
      setQuizExpanded(false);
      setShowQuizThanks(true);
    }, QUIZ_DONE_POPUP_MS);
    return () => clearTimeout(t);
  }, [quizFinished]);
  // Leaving the screen: drop a pending "show score" timer.
  useEffect(() => () => { if (quizScoreTimerRef.current) clearTimeout(quizScoreTimerRef.current); }, []);

  // Open the score: stop Codo's help voice so it never overlaps the thank-you.
  const finishQuiz = useCallback(() => {
    if (quizScoreTimerRef.current) { clearTimeout(quizScoreTimerRef.current); quizScoreTimerRef.current = null; }
    stopCodoVoice();
    setQuizFinished(true);
  }, []);
  const exercises = exerciseData?.exercises ?? [];
  const streak = streakData?.streak ?? null;

  // Streak answer state
  const [streakAnswer, setStreakAnswer] = useState('');
  const [streakSubmitting, setStreakSubmitting] = useState(false);
  const [streakResult, setStreakResult] = useState<{ passed: boolean; feedback?: string } | null>(null);
  // Submit could not be graded (AI busy / timeout / network). The answer box
  // stays so the student can send the same answer again.
  const [streakError, setStreakError] = useState<string | null>(null);

  // Mark lesson complete when 90%+ video watched
  const handleVideoComplete = useCallback(async () => {
    if (lessonCompleted || !lessonId) return;
    setLessonCompleted(true);
    // Award XP for completing the lesson (once per lesson — anti-farming key)
    const firstTime = XPService.awardXP(`lesson-complete:${lessonId}`, XP_REWARDS.lessonComplete);
    // Confetti only the first time a lesson is finished (not on every rewatch).
    if (firstTime) celebrate('small');
    try {
      await progressApi.markComplete(lessonId);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['course'] });
    } catch {
      // Silently fail - will retry next time
    }
    // NOTE: we no longer show an Alert popup here. The floating "UP NEXT" button
    // (rendered when lessonCompleted && nextLessonInfo) is the single next-lesson
    // prompt — the Alert was a duplicate that popped a few seconds later.
  }, [lessonId, lessonCompleted, queryClient]);

  // Fetch the fixed Codo lines once (DB-backed, no AI). Best-effort — if it
  // fails, the popups just won't show.
  useEffect(() => {
    let cancelled = false;
    codoScriptsApi.get()
      .then((res) => { if (!cancelled && res?.success && res.scripts) setCodoScripts(res.scripts); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Reset the per-lesson nag guards when the lesson changes.
  useEffect(() => {
    quizPromptShownRef.current = false;
    quizThanksShownRef.current = false;
  }, [lessonId]);

  // Shared gate used by the header back arrow and the Android back button.
  // Intercepts leaving the lesson AFTER the student has watched ≥90%
  // (lessonCompleted) and still hasn't done/attempted the quiz.
  // If we haven't nagged yet → show Codo's prompt and return true (caller should
  // NOT proceed; "Not now" runs `proceed`). Otherwise returns false (caller proceeds).
  // (The old 'beforeRemove' listener was removed: that navigation event no longer
  // exists in this Expo Router version, so it never fired.)
  const maybeShowQuizNudge = useCallback((proceed: () => void): boolean => {
    const quizDone = quizCompleted || quizAttemptedBefore;
    // Already prompted for THIS lesson this session (even if the screen was
    // remounted via forward+back navigation) → never re-ask. This is the fix
    // for Codo re-appearing when you go to the next lesson and press back.
    if (lessonId && _codoPromptedLessons.has(lessonId)) return false;
    if (!lessonCompleted || quizDone || quizPromptShownRef.current || quizzes.length === 0) {
      return false;
    }
    quizPromptShownRef.current = true;
    if (lessonId) _codoPromptedLessons.add(lessonId); // remember for this session
    pendingLeaveRef.current = proceed;
    setShowQuizPrompt(true);
    return true;
  }, [lessonId, lessonCompleted, quizCompleted, quizAttemptedBefore, quizzes.length]);

  // Keep the ref in sync so goToNextLesson (defined earlier) can use the gate.
  useEffect(() => { quizNudgeRef.current = maybeShowQuizNudge; }, [maybeShowQuizNudge]);

  // Hardware back (Android): same gate before leaving the lesson screen.
  useEffect(() => {
    const onHardwareBack = () => maybeShowQuizNudge(() => router.back());
    const sub = BackHandler.addEventListener('hardwareBackPress', onHardwareBack);
    return () => sub.remove();
  }, [maybeShowQuizNudge]);

  // Load like/dislike/view counts + user's current reaction (mirrors desktop)
  useEffect(() => {
    if (!lessonId) return;
    viewRecorded.current = false;
    let cancelled = false;
    lessonApi.getReactions(lessonId)
      .then((data) => {
        if (cancelled || !data?.success) return;
        setLikes(data.likes || 0);
        setDislikes(data.dislikes || 0);
        setViews(data.views || 0);
        setUserReaction(data.userReaction ?? null);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [lessonId]);

  // Toggle like/dislike reaction
  const handleReact = useCallback(async (type: 'like' | 'dislike') => {
    if (!lessonId) return;
    try {
      const data = await lessonApi.react(lessonId, type);
      if (data?.success) {
        setLikes(data.likes || 0);
        setDislikes(data.dislikes || 0);
        setUserReaction(data.userReaction ?? null);
      }
    } catch {
      // Silent — reaction failure must not disrupt lesson
    }
  }, [lessonId]);

  // Record a view after ~30s watch time (fired once per lesson open)
  const handleViewCounted = useCallback(() => {
    if (viewRecorded.current || !lessonId) return;
    viewRecorded.current = true;
    setViews((v) => v + 1); // optimistic
    lessonApi.recordView(lessonId).catch(() => {});
  }, [lessonId]);

  // Award XP once when the lesson is ~80% watched (mirrors desktop lessonWatch80)
  const handleVideoProgress = useCallback((percent: number) => {
    if (percent >= 80 && lessonId) {
      XPService.awardXP(`lesson-watch:${lessonId}`, XP_REWARDS.lessonWatch80);
    }
  }, [lessonId]);

  // Load lesson reviews (called when Rate tab opens)
  const loadLessonReviews = useCallback(async () => {
    if (!lessonId) return;
    setReviewsLoading(true);
    try {
      const data = await feedbackApi.getLessonReviews(lessonId);
      if (data?.success) {
        setReviewsData(data);
        // One-rating-per-lesson: the lesson-feedback API exposes each review's
        // studentName (email local-part). Match it (case-insensitive) against the
        // current user to detect an existing rating and lock the form. The backend
        // stores every submission, so the client enforces the single-rating rule.
        const myName = (currentUserEmail || '').split('@')[0].toLowerCase();
        if (data.myRating) {
          // Newer server: it tells us this student's own rating directly.
          setLessonAlreadyRated(true);
          setLessonRating(data.myRating.rating || 0);
          setRateFeedback(data.myRating.feedback || '');
        } else if (myName && Array.isArray(data.reviews)) {
          const mine = data.reviews.find(
            (r) => (r.studentName || '').toLowerCase() === myName
          );
          if (mine) {
            setLessonAlreadyRated(true);
            setLessonRating(mine.rating || 0);
            setRateFeedback(mine.feedback || '');
          }
        }
      }
    } catch {
      // Silent — reviews are non-critical
    } finally {
      setReviewsLoading(false);
    }
  }, [lessonId, currentUserEmail]);

  // Reset the rating lock + form when switching to a different lesson so the
  // per-lesson state doesn't leak across lessons in the reused screen.
  useEffect(() => {
    setLessonAlreadyRated(false);
    setLessonRating(0);
    setRateFeedback('');
    setRateMessage(null);
    setReviewsData(null);
  }, [lessonId]);

  // Load reviews the first time the Rate tab is opened
  useEffect(() => {
    if (activeTab === 'rate' && !reviewsData && !reviewsLoading) {
      loadLessonReviews();
    }
  }, [activeTab, reviewsData, reviewsLoading, loadLessonReviews]);



  // Submit lesson rating (mirrors desktop wording/behaviour)
  const handleSubmitLessonRating = useCallback(async () => {
    if (lessonAlreadyRated) {
      setRateMessage({ text: "You've already rated this lesson.", success: true });
      return;
    }
    if (lessonRating === 0) {
      setRateMessage({ text: 'Please select a star rating', success: false });
      return;
    }
    setRateSubmitting(true);
    setRateMessage(null);
    try {
      const data = await feedbackApi.submit({
        rating: lessonRating,
        feedback: rateFeedback.trim(),
        lessonId,
        lessonTitle: activeLesson?.title ?? '',
      });
      if (data?.success) {
        setRateMessage({ text: '🎉 Thank you! Your rating has been submitted.', success: true });
        // Lock the form — one rating per lesson (keep the rating shown read-only).
        setLessonAlreadyRated(true);
        // Refresh the reviews list in the background — do NOT await, so the
        // success message shows instantly (the reviews query can be slow).
        void loadLessonReviews();
      } else {
        setRateMessage({ text: `❌ ${data?.message || 'Failed'}`, success: false });
      }
    } catch (err: any) {
      setRateMessage({ text: `❌ ${err?.response?.data?.message || 'Network error'}`, success: false });
    } finally {
      setRateSubmitting(false);
    }
  }, [lessonAlreadyRated, lessonRating, rateFeedback, lessonId, activeLesson?.title, loadLessonReviews]);

  // ── Doubts / Q&A group chat ──
  // Append only messages we haven't rendered yet (de-dupe by id), keep the newest
  // createdAt as the polling cursor, and auto-scroll to the latest.
  const appendChatMessages = useCallback((incoming: LessonChatMessage[]) => {
    if (!incoming || incoming.length === 0) return;
    const fresh = incoming.filter((m) => m && m.id && !chatSeenIdsRef.current[m.id]);
    if (fresh.length === 0) return;
    fresh.forEach((m) => { chatSeenIdsRef.current[m.id] = true; });
    const last = fresh[fresh.length - 1];
    if (last?.createdAt) chatCursorRef.current = last.createdAt;
    setChatMessages((prev) => [...prev, ...fresh]);
  }, []);

  // Load chat history once when the Doubts tab is first opened for this lesson.
  const loadLessonChat = useCallback(async () => {
    if (!lessonId || chatLoaded) return;
    setChatLoading(true);
    try {
      const data = await lessonChatApi.getMessages(lessonId);
      if (data?.success) {
        setChatIsInstructor(!!data.isInstructor);
        chatSeenIdsRef.current = {};
        chatCursorRef.current = null;
        setChatMessages([]);
        appendChatMessages(data.messages || []);
        setChatLoaded(true);
        setChatError('');
      }
    } catch (e) {
      // Same words as the website: the server's reason, else a generic line.
      setChatError(serverMessage(e, 'Could not load the discussion.'));
    } finally {
      setChatLoading(false);
    }
  }, [lessonId, chatLoaded, appendChatMessages]);

  // Open the Doubts tab → load history once. After a failure (chatError) it does
  // NOT retry by itself: the student taps Refresh, which clears the error and
  // lets this run again.
  useEffect(() => {
    if (activeTab === 'asknow' && !chatLoaded && !chatLoading && !chatError) {
      loadLessonChat();
    }
  }, [activeTab, chatLoaded, chatLoading, chatError, loadLessonChat]);

  // Arriving via a lesson_answer notification (?tab=doubts): if history is
  // already loaded for this lesson, fetch just the newer messages once so the
  // instructor's fresh reply appears immediately (no polling needed).
  useEffect(() => {
    if ((tab === 'asknow' || tab === 'doubts') && chatLoaded) {
      refreshLessonChat();
    }
    // Only when the deep-link param or lesson changes — not on every refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, lessonId, chatLoaded]);

  // No background polling (keeps backend/data cost minimal). New messages are
  // fetched ON DEMAND only: when the Doubts tab opens, after you send, on
  // pull-to-refresh / the Refresh button, and when arriving via a notification
  // tap (which re-fetches on navigation). Fetches only messages newer than the
  // cursor so a refresh is cheap.
  const refreshLessonChat = useCallback(async () => {
    if (!lessonId) return;
    // History never loaded (it failed): clearing the error lets the load effect
    // above try the full load again.
    if (!chatLoaded) { setChatError(''); return; }
    setChatRefreshing(true);
    try {
      const after = chatCursorRef.current || undefined;
      const data = await lessonChatApi.getMessages(lessonId, after);
      if (data?.success) {
        appendChatMessages(data.messages || []);
        setChatError('');
      }
    } catch (e) {
      setChatError(serverMessage(e, 'Could not load the discussion.'));
    } finally {
      setChatRefreshing(false);
    }
  }, [lessonId, chatLoaded, appendChatMessages]);

  // "Codo is typing…" while we wait for the auto-generated AI reply after a send.
  const [chatAwaitingAi, setChatAwaitingAi] = useState(false);

  // Keep the AskNow message list pinned to the newest message: when the chat
  // grows or "Codo is typing…" toggles, scroll the INNER chat list to the
  // bottom. The list is its own bounded scroll area, so this never shifts the
  // composer off-screen.
  useEffect(() => {
    if (activeTab !== 'asknow') return;
    const t = setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 120);
    return () => clearTimeout(t);
  }, [chatMessages.length, chatAwaitingAi, activeTab]);

  // After a student sends a message, the backend auto-generates a Codo (AI)
  // answer asynchronously (desktop receives it over SSE). React Native has no
  // EventSource, so we POLL for newer-than-cursor messages a few times until the
  // AI reply arrives (or we give up). This replicates desktop's "Codo answers
  // instantly after you ask" without a persistent stream.
  const pollForReplies = useCallback(async () => {
    if (!lessonId) return;
    setChatAwaitingAi(true);
    let gotAi = false;
    // ~ up to 15s: 1s, then 2s intervals. AI generation usually lands in <10s.
    const delays = [1000, 2000, 2000, 2000, 2000, 3000, 3000];
    try {
      for (const d of delays) {
        await new Promise((r) => setTimeout(r, d));
        const after = chatCursorRef.current || undefined;
        let data;
        try {
          data = await lessonChatApi.getMessages(lessonId, after);
        } catch {
          continue; // transient — keep polling
        }
        const fresh = data?.success ? (data.messages || []) : [];
        if (fresh.length > 0) {
          appendChatMessages(fresh);
          if (fresh.some((m) => m.senderRole === 'ai' || m.senderRole === 'instructor')) {
            gotAi = true;
            break; // Codo (or the instructor) replied — stop polling
          }
        }
      }
    } finally {
      setChatAwaitingAi(false);
    }
    return gotAi;
  }, [lessonId, appendChatMessages]);

  // Send a doubt/message; optimistic-render via the returned message (poll
  // de-dupes), then poll for Codo's auto-generated AI reply (mirrors desktop).
  const handleSendChat = useCallback(async () => {
    const text = chatInput.trim();
    if (!text || !lessonId || chatSending) return;
    setChatSending(true);
    // The instructor's own replies never go to Codo.
    const to = chatIsInstructor ? 'codo' : askTo;
    try {
      const data = await lessonChatApi.send(lessonId, text, to);
      if (data?.success && data.message && typeof data.message !== 'string') {
        setChatInput('');
        appendChatMessages([data.message]);
        if (to === 'teacher' && !chatIsInstructor) {
          // No Codo answer is coming; the teacher replies later (the student gets a notification).
          setTeacherSentNote(true);
        } else {
          // Fetch Codo's AI answer that the server generates after the question.
          void pollForReplies();
        }
      } else {
        Alert.alert('Error', (typeof data?.message === 'string' && data.message) || 'Failed to send. Please try again.');
      }
    } catch (e) {
      // The server's own reason when it answered (chat turned off by a parent,
      // sending too fast, ...); "Network error" only when it never answered.
      Alert.alert('Error', serverMessage(e, 'Network error. Please try again.'));
    } finally {
      setChatSending(false);
    }
  }, [chatInput, lessonId, chatSending, appendChatMessages, pollForReplies, chatIsInstructor, askTo]);

  // "Connect with our Expert" — escalate under a Codo (AI) answer. Notifies the
  // instructor and posts a confirmation into the thread (mirrors desktop).
  const [chatEscalating, setChatEscalating] = useState(false);
  const [chatEscalated, setChatEscalated] = useState(false);
  const handleConnectExpert = useCallback(async () => {
    if (!lessonId || chatEscalating || chatEscalated) return;
    setChatEscalating(true);
    try {
      const data = await lessonChatApi.escalate(lessonId);
      if (data?.success) {
        setChatEscalated(true);
        if (data.message && typeof data.message !== 'string') {
          appendChatMessages([data.message]);
        }
      } else {
        Alert.alert('Error', (typeof data?.message === 'string' && data.message) || 'Could not connect right now. Please try again.');
      }
    } catch (e) {
      Alert.alert('Error', serverMessage(e, 'Network error. Please try again.'));
    } finally {
      setChatEscalating(false);
    }
  }, [lessonId, chatEscalating, chatEscalated, appendChatMessages]);

  // Reset chat state when switching lessons so a stale thread never lingers.
  useEffect(() => {
    setChatLoaded(false);
    setChatError('');
    chatSeenIdsRef.current = {};
    chatCursorRef.current = null;
    setChatMessages([]);
    setChatIsInstructor(false);
    setChatInput('');
    setChatEscalated(false);
  }, [lessonId]);

  // Save to Watchlist (user-scoped)
  const saveToWatchlist = async () => {
    const existing = await getWatchlist();
    const alreadySaved = existing.some(item => item.lessonId === lessonId);
    if (alreadySaved) {
      Alert.alert('Already Saved', 'This lesson is already in your watchlist.');
      return;
    }
    const newItem = {
      lessonId,
      lessonTitle: activeLesson?.title ?? 'Lesson',
      moduleTitle: activeModule?.title ?? '',
      courseId: lessonContext?.courseId ?? '',
      courseTitle: lessonContext?.courseTitle ?? '',
      savedAt: new Date().toISOString(),
    };
    await setWatchlist([...existing, newItem]);
    setSavedToWatchlist(true);
    Alert.alert('Saved!', 'Lesson added to your watchlist.');
  };

  // Download Video (with signed URL)
  const downloadVideo = async () => {
    // The playable URL now comes from the "sign on play" fetch (playVideoUrl),
    // not activeLesson.videoUrl (which is empty under sign-on-play). Use the
    // currently-selected quality if the user switched, else the resolved play URL.
    const baseUrl = playVideoUrl || activeLesson?.videoUrl || '';
    if (!baseUrl && !hlsSource) {
      Alert.alert('Error', 'No video available to download.');
      return;
    }
    if (videoDownloaded) {
      Alert.alert('Already Downloaded', 'This video is already saved for offline viewing.');
      return;
    }

    // ── HLS lesson: download the segments of the quality being watched ──────
    // (No MP4 exists for HLS-only videos.) Variants are ranked best→lowest by
    // bandwidth, so index = position of the chosen quality in the ladder
    // (720p=0, 480p=1, 360p=2). "Auto" downloads the smallest (360p) to save space.
    if (hlsSource) {
      try {
        const ladder = (playHlsQualities && playHlsQualities.length > 0)
          ? playHlsQualities
          : ['720p', '480p', '360p'];
        const picked = ladder.indexOf(selectedQuality);
        const qualityIndex = picked >= 0 ? picked : ladder.length - 1;
        const qualityLabel = picked >= 0 ? selectedQuality : ladder[ladder.length - 1];
        await DownloadService.downloadHls({
          lessonId,
          lessonTitle: activeLesson?.title ?? 'Lesson',
          moduleTitle: activeModule?.title ?? '',
          courseId: lessonContext?.courseId ?? '',
          courseTitle: lessonContext?.courseTitle ?? '',
          masterUrl: hlsSource.url,
          cookieHeader: hlsSource.cookieHeader,
          qualityIndex,
          qualityLabel,
          // Shown only once the daily limit has allowed this download.
          onClaimed: () => Alert.alert('Downloading...', `Video download started (${qualityLabel}). Keep the app open until it finishes.`),
        });
        setVideoDownloaded(true);
        Alert.alert('Success! ✅', `Video downloaded for offline viewing (${qualityLabel}, 30 days).`);
      } catch (err: any) {
        Alert.alert('Download Failed', err?.message || 'Please check your internet and try again.');
      }
      return;
    }

    try {
      // Download the quality the user currently selected in the player (mirrors
      // desktop). Falls back to the resolved play URL if no quality was switched.
      const dlUrl = selectedVideoUrl || baseUrl;
      await DownloadService.download({
        lessonId,
        lessonTitle: activeLesson?.title ?? 'Lesson',
        moduleTitle: activeModule?.title ?? '',
        courseId: lessonContext?.courseId ?? '',
        courseTitle: lessonContext?.courseTitle ?? '',
        type: 'video',
        url: dlUrl,
        quality: selectedQuality,
        // Shown only once the daily limit has allowed this download.
        onClaimed: () => Alert.alert('Downloading...', `Video download started${selectedQuality !== 'Original' ? ` (${selectedQuality})` : ''}.`),
      });
      setVideoDownloaded(true);
      Alert.alert('Success! ✅', `Video downloaded for offline viewing (${selectedQuality}, 30 days).`);
    } catch (err: any) {
      Alert.alert('Download Failed', err?.message || 'Please check your internet and try again.');
    }
  };

  // Notes PDF helpers
  const isPdfUrl = activeLesson?.notes?.startsWith('http');

  const viewPdf = (url?: string) => {
    setPdfViewerUrl(url ?? activeLesson?.notes ?? null);
    setPdfViewerVisible(true);
  };

  const downloadPdf = async () => {
    if (!activeLesson?.notes) return;
    if (pdfDownloaded) {
      Alert.alert('Already Downloaded', 'PDF notes already saved for offline reading.');
      return;
    }
    try {
      Alert.alert('Downloading...', 'PDF download started.');
      await DownloadService.download({
        lessonId,
        lessonTitle: activeLesson?.title ?? 'Lesson',
        moduleTitle: activeModule?.title ?? '',
        courseId: lessonContext?.courseId ?? '',
        courseTitle: lessonContext?.courseTitle ?? '',
        type: 'pdf',
        url: activeLesson.notes,
      });
      setPdfDownloaded(true);
      Alert.alert('Success! ✅', 'PDF notes downloaded for offline reading (30 days).');
    } catch (err: any) {
      Alert.alert('Download Failed', err?.message || 'Please check your internet and try again.');
    }
  };

  // Background cache-warm for a quiz's Codo help (hint + answer). Fetches both
  // stages; if the server pre-computed audio, seed the voice cache so playback
  // is instant with no second /api/tts call. Silent + best-effort.
  const prefetchQuizHelp = useCallback(async (quizId: string) => {
    const stages: Array<'answer'> = ['answer']; // hint stage removed
    for (const stage of stages) {
      try {
        const data = await lessonHelpApi.getHelp({ kind: 'quiz', quizId, stage });
        if (data?.success && data.help) {
          // Cache the FULL response (text + sources + voice) in memory so the
          // Codo tap renders instantly with NO backend call. seedHelpCache also
          // seeds the voice cache from data.audio.
          seedHelpCache('quiz', quizId, stage, {
            help: data.help,
            source: data.source,
            sources: data.sources,
            audio: data.audio ?? null,
          });
        }
      } catch {
        // best-effort prefetch — ignore
      }
    }
  }, []);

  const handleQuizSubmit = async () => {
    if (selectedOption === null || quizzes.length === 0) return;
    setQuizSubmitted(true);
    const currentQuiz = quizzes[currentQuizIndex];
    const isCorrect = selectedOption === currentQuiz.answer;

    // Wrong answer → warm Codo's help cache in the BACKGROUND (hint + answer)
    // so when the student taps Codo it's instant. Cached items return at once;
    // uncached ones generate (and store) now instead of on tap. Best-effort:
    // silent, never blocks the UI, never throws. Mirrors desktop prefetch.
    if (!isCorrect && currentQuiz?.id) {
      void prefetchQuizHelp(currentQuiz.id);
    }

    // Track score
    setQuizScore(prev => ({
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1,
    }));

    // Award XP per correct answer (unique key per quiz question)
    if (isCorrect) {
      XPService.awardXP(`quiz-correct:${currentQuiz.id}`, XP_REWARDS.quizCorrect);
    }

    // Check if this is last question. The quiz is complete (saved) now; the score opens
    // when the student taps "See my score" — or by itself after a CORRECT last answer,
    // so a WRONG last answer still shows Codo's help first (same as website/desktop).
    if (currentQuizIndex === quizzes.length - 1) {
      setQuizCompleted(true);
      if (isCorrect) quizScoreTimerRef.current = setTimeout(finishQuiz, QUIZ_AUTO_SCORE_MS);
      // Award XP for completing the quiz (once per lesson quiz)
      XPService.awardXP(`quiz-complete:${lessonId}`, XP_REWARDS.quizComplete);
      // Mark lesson quiz as attempted (prevents future coin rewards) — user-scoped
      if (!quizAttemptedBefore) {
        const key = await userScopedKey('ck_quiz_attempted_lessons');
        const attempted = await StorageService.getObject<string[]>(key) ?? [];
        if (!attempted.includes(lessonId)) {
          attempted.push(lessonId);
          await StorageService.setObject(key, attempted);
        }
      }
    }

    // Submit to backend (only awards coins on first attempt — backend enforces this)
    if (courseId && currentQuiz) {
      try {
        const res = await quizApi.submitAttempt({
          quizId: currentQuiz.id,
          selected: selectedOption,
          courseId,
          lessonId,
        });
        // Instantly refresh coins if awarded + show reward toast (mirrors desktop)
        if (res.coinsAwarded && res.coinsAwarded > 0) {
          queryClient.invalidateQueries({ queryKey: ['coins'] });
          setCoinToast({ coins: res.coinsAwarded, badge: res.badge, rank: res.rank });
          setQuizCoins((c) => c + (res.coinsAwarded ?? 0)); // shown in the "Quiz complete!" popup
        }
      } catch {}
    }
  };

  // Fetch course-level exercise rank (mirrors desktop fetchAndShowExerciseRank)
  const fetchExerciseRank = useCallback(async () => {
    if (!courseId) return;
    setExerciseRankLoading(true);
    setExerciseRankLoaded(true);
    try {
      const data = await leaderboardApi.get(courseId);
      if (data?.success && data.currentUserRank) {
        const r = data.currentUserRank;
        setExerciseRank({ rank: r.rank, totalStudents: r.totalStudents, score: r.score });
      } else {
        setExerciseRank(null);
      }
    } catch {
      // Silent — rank is non-critical
    } finally {
      setExerciseRankLoading(false);
    }
  }, [courseId]);

  const handleExerciseSubmit = async (exercise: any) => {
    const answer = exerciseAnswers[exercise.id] || '';
    if (!answer.trim()) {
      Alert.alert('Error', 'Please type your answer first.');
      return;
    }
    setSubmitting(true);
    setExerciseResults(prev => ({ ...prev, [exercise.id]: '' }));
    try {
      const res = await exerciseApi.submitAttempt({
        exerciseId: exercise.id,
        code: answer,
        courseId,
      });
      if (res.passed) {
        setExerciseResults(prev => ({ ...prev, [exercise.id]: '✅ Correct Answer! Well done!' }));
        XPService.awardXP(`exercise-complete:${exercise.id}`, XP_REWARDS.exerciseComplete);
        // Mark this lesson's exercise as attempted (local storage, same as quiz)
        if (!exerciseAttemptedBefore) {
          setExerciseAttemptedBefore(true);
          userScopedKey('ck_exercise_attempted_lessons').then(async (key) => {
            const attempted = (await StorageService.getObject<string[]>(key)) ?? [];
            if (!attempted.includes(lessonId)) {
              attempted.push(lessonId);
              await StorageService.setObject(key, attempted);
            }
          });
        }
      } else {
        setExerciseResults(prev => ({ ...prev, [exercise.id]: `❌ Incorrect Answer: ${res.message || 'Try Again'}` }));
      }
    } catch (e) {
      // Not graded (AI busy / timeout / network) — nothing was saved, no XP.
      setExerciseResults(prev => ({ ...prev, [exercise.id]: `⚠️ ${gradingErrorMessage(e)}` }));
    } finally {
      setSubmitting(false);
      fetchExerciseRank(); // show/refresh exercise rank after submission
    }
  };

  const handleStreakSubmit = async () => {
    if (!streakAnswer.trim() || !streak) return;
    setStreakSubmitting(true);
    setStreakError(null);
    try {
      const res = await weeklyStreakApi.submit(streak.id, streakAnswer.trim());
      setStreakResult({ passed: res.passed, feedback: res.feedback });
    } catch (e) {
      // Not graded — keep the answer box so the same answer can be sent again.
      setStreakError(gradingErrorMessage(e));
    } finally {
      setStreakSubmitting(false);
    }
  };

  const TABS: { key: Tab; label: string }[] = [
    { key: 'notes', label: '📊 PPT' },
    { key: 'quiz', label: '🧠 Quiz' },
    { key: 'exercise', label: '💻 Exercise' },
    ...(streak ? [{ key: 'streak' as Tab, label: '🔥 Streak' }] : []),
    { key: 'asknow', label: '💬 AskNow' },
    { key: 'rate', label: '⭐ Rate' },
  ];

  // The quiz body (questions, options, submit, Codo help, next). Defined once
  // and rendered BOTH inline (quiz tab) and inside the full-screen Modal so the
  // state is shared — closing the overlay shows the same progress inline.
  const quizBody = quizzes.length > 0 ? (
    <View>
      {/* Previously attempted warning */}
      {quizAttemptedBefore && !quizFinished && (
        <View style={[styles.result, { backgroundColor: Colors.warningLight, borderColor: Colors.warning, marginBottom: 12, marginTop: 0 }]}>
          <Text style={[styles.resultText, { color: Colors.warning, fontWeight: '800' }]}>
            ⚠️ You attempted this quiz before. Try again only for Practice.
          </Text>
          <Text style={{ color: Colors.muted, fontSize: 12, marginTop: 4 }}>No coins or leaderboard changes on re-attempts.</Text>
        </View>
      )}

      {quizFinished ? (
        <View style={[styles.result, styles.resultCorrect, { marginBottom: 16, marginTop: 0 }]}>
          <Text style={[styles.resultText, { fontWeight: '800', fontSize: 15 }]}>
            🎉 You completed this quiz with {quizScore.correct}/{quizzes.length} Correct
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.quizCounter}>
            Question {currentQuizIndex + 1} of {quizzes.length}
          </Text>
          <Text style={styles.question}>{quizzes[currentQuizIndex].question}</Text>
          {quizzes[currentQuizIndex].options.map((opt, i) => {
            let bg: string = Colors.card;
            let border: string = Colors.border;
            if (quizSubmitted) {
              if (i === quizzes[currentQuizIndex].answer) { bg = Colors.successLight; border = Colors.success; }
              else if (i === selectedOption) { bg = Colors.dangerLight; border = Colors.danger; }
            } else if (i === selectedOption) {
              bg = Colors.primaryLight; border = Colors.primary;
            }
            return (
              <TouchableOpacity
                key={i}
                style={[styles.option, { backgroundColor: bg, borderColor: border }]}
                onPress={() => !quizSubmitted && setSelectedOption(i)}
                disabled={quizSubmitted}
              >
                <Text style={styles.optionLetter}>{['A','B','C','D'][i]}</Text>
                <Text style={styles.optionText}>{opt}</Text>
              </TouchableOpacity>
            );
          })}

          {!quizSubmitted ? (
            <TouchableOpacity
              style={[styles.submitBtn, selectedOption === null && styles.submitBtnDisabled]}
              onPress={handleQuizSubmit}
              disabled={selectedOption === null}
            >
              <Text style={styles.submitBtnText}>Check Answer</Text>
            </TouchableOpacity>
          ) : null}

          {quizSubmitted && selectedOption !== quizzes[currentQuizIndex].answer && (
            <CodoHelpButton
              key={'codo-quiz-' + quizzes[currentQuizIndex].id}
              kind="quiz"
              quizId={quizzes[currentQuizIndex].id}
              onOpenPdf={viewPdf}
            />
          )}

          {quizSubmitted ? (
            <View>
              <View style={[
                styles.result,
                selectedOption === quizzes[currentQuizIndex].answer ? styles.resultCorrect : styles.resultWrong,
              ]}>
                <Text style={styles.resultText}>
                  {selectedOption === quizzes[currentQuizIndex].answer ? '🎉 Correct!' : '❌ Incorrect.'}
                </Text>
              </View>

              {currentQuizIndex < quizzes.length - 1 && (
                <TouchableOpacity
                  style={[styles.submitBtn, { marginTop: 12, backgroundColor: Colors.success }]}
                  onPress={() => {
                    stopCodoVoice();
                    setCurrentQuizIndex(currentQuizIndex + 1);
                    setSelectedOption(null);
                    setQuizSubmitted(false);
                  }}
                >
                  <Text style={styles.submitBtnText}>Next Question →</Text>
                </TouchableOpacity>
              )}
              {currentQuizIndex === quizzes.length - 1 && (
                <TouchableOpacity
                  style={[styles.submitBtn, styles.scoreBtn]}
                  onPress={finishQuiz}
                >
                  <Text style={[styles.submitBtnText, styles.scoreBtnText]}>See my score 🏁</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : null}
        </>
      )}
    </View>
  ) : (
    <Text style={styles.emptyText}>Quiz coming soon for this lesson.</Text>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => { if (!maybeShowQuizNudge(() => router.back())) router.back(); }}>
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.lessonTitle} numberOfLines={1}>
          {activeLesson?.title ?? 'Lesson'}
        </Text>
      </View>

      {/* Video Player — collapses when keyboard is open for more scroll space */}
      {!keyboardVisible && (
        <VideoPlayer
          // Hold the video source until hls-auth has settled. Without this,
          // the player loads the signed MP4 URL first, then remounts ~1s later
          // when hls-auth resolves with the HLS master — the user sees 2-3
          // loading attempts. Once hlsAuthResolved=true we pass either the HLS
          // source (via hlsMasterUrl/hlsCookieHeader) or the MP4 URL — one
          // clean load, never two.
          videoUrl={hlsAuthResolved ? playVideoUrl : ''}
          title={activeLesson?.title}
          qualityUrls={hlsAuthResolved ? playQualityUrls : undefined}
          onQualityChange={(q, url) => { setSelectedQuality(q); setSelectedVideoUrl(url); }}
          hlsQualities={playHlsQualities}
          hlsMasterUrl={hlsSource?.url}
          hlsCookieHeader={hlsSource?.cookieHeader}
          onComplete={handleVideoComplete}
          onViewCounted={handleViewCounted}
          onProgress={handleVideoProgress}
          // Show spinner while: play data not fetched yet OR hls-auth still in
          // flight (hlsAuthResolved=false means we're deliberately holding the
          // source to avoid the wasted MP4 load).
          loading={!playData || !hlsAuthResolved}
          // Pause while the full-screen quiz / leaderboard is open, another page is on
          // top, or the app is in the background; resumes when that ends.
          // Also stays paused while "Quiz complete!" and Codo's quiz cards (thank-you /
          // "take the quiz?") are showing, so the video never plays under Codo's voice.
          paused={quizExpanded || quizDonePopup || showQuizThanks || showQuizPrompt || lessonBoardOpen || !playbackActive}
          // One row under the video: likes / views | Quality | save / download / coins.
          // Equal-width cells, each an icon above a short label (same as the tab row):
          // [👍|👎 Likes] [👁 Views] [⚙ Quality] [🏆 Ranks] [🔖 Save] [⬇ Download]
          leading={(
            <>
              {/* Like | Dislike as ONE up/down control (YouTube style) */}
              <View style={styles.actionBtn}>
                <View style={styles.likePill}>
                  <TouchableOpacity
                    style={styles.likeHalf}
                    onPress={() => handleReact('like')}
                    accessibilityLabel={`Like, ${likes}`}
                    hitSlop={{ top: 6, bottom: 14, left: 6, right: 2 }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.likeIcon, userReaction === 'like' && styles.likeIconOn]}>👍</Text>
                  </TouchableOpacity>
                  <View style={styles.likeDivider} />
                  <TouchableOpacity
                    style={styles.likeHalf}
                    onPress={() => handleReact('dislike')}
                    accessibilityLabel={`Dislike, ${dislikes}`}
                    hitSlop={{ top: 6, bottom: 14, left: 2, right: 6 }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.likeIcon, userReaction === 'dislike' && styles.likeIconOn]}>👎</Text>
                  </TouchableOpacity>
                </View>
                <Text
                  style={[styles.actionLabel, userReaction === 'like' && { color: Colors.success }, userReaction === 'dislike' && { color: Colors.danger }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {likes} {likes === 1 ? 'Like' : 'Likes'}
                </Text>
              </View>
              <View style={styles.actionBtn} accessibilityLabel={`${views} views`}>
                <View style={styles.actionIconBox}><Text style={styles.actionIcon}>👁️</Text></View>
                <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit>
                  {views} {views === 1 ? 'View' : 'Views'}
                </Text>
              </View>
            </>
          )}
          trailing={(
            <>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => setLessonBoardOpen(true)}
                hitSlop={6}
                accessibilityLabel="Lesson leaderboard"
              >
                <View style={styles.actionIconBox}><Text style={styles.actionIcon}>🏆</Text></View>
                <Text style={styles.actionLabel} numberOfLines={1}>Ranks</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionBtn} onPress={saveToWatchlist} hitSlop={6}>
                <View style={styles.actionIconBox}>
                  <LiveIcon
                    name={savedToWatchlist ? 'bookmarkFilled' : 'bookmark'}
                    size={20}
                    color={savedToWatchlist ? Colors.primary : '#fff'}
                  />
                </View>
                <Text style={[styles.actionLabel, savedToWatchlist && { color: Colors.primary }]} numberOfLines={1}>
                  {savedToWatchlist ? 'Saved' : 'Save'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionBtn} onPress={downloadVideo} hitSlop={6}>
                <View style={styles.actionIconBox}>
                  <LiveIcon
                    name={videoDownloaded ? 'downloadDone' : 'download'}
                    size={20}
                    color={videoDownloaded ? Colors.success : '#fff'}
                  />
                </View>
                <Text style={[styles.actionLabel, videoDownloaded && { color: Colors.success }]} numberOfLines={1} adjustsFontSizeToFit>
                  {videoDownloaded ? 'Offline' : 'Download'}
                </Text>
              </TouchableOpacity>
            </>
          )}
        />
      )}

      {/* Next Lesson button — continuous across modules (mirrors desktop). Only
          shown AFTER the video has finished (lessonCompleted) and when there is a
          next lesson. Its play URL is prefetched, so it opens near-instantly. */}
      {!keyboardVisible && lessonCompleted && nextLessonInfo ? (
        <TouchableOpacity style={styles.nextBtn} onPress={goToNextLesson} activeOpacity={0.85}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.nextBtnLabel}>UP NEXT</Text>
            <Text style={styles.nextBtnTitle} numberOfLines={1}>{nextLessonInfo.lesson.title}</Text>
          </View>
          <Text style={styles.nextBtnArrow}>Next ▶</Text>
        </TouchableOpacity>
      ) : null}

      {/* Tabs — all on one screen (no sideways scrolling, so "Rate" is never cut off):
          equal-width tabs, icon above a short label, like a bottom tab bar. */}
      <View style={styles.tabsWrap}>
        <View style={styles.tabs}>
          {TABS.map((tab) => {
            const [icon, ...rest] = tab.label.split(' ');
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tab, activeTab === tab.key && styles.tabActive]}
                onPress={() => setActiveTab(tab.key)}
                activeOpacity={0.7}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === tab.key }}
              >
                <Text style={styles.tabIcon}>{icon}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>
                  {rest.join(' ')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Tab Content */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.tabContent}
        contentContainerStyle={{ paddingBottom: keyboardVisible ? keyboardHeight + 24 : 0 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >

        {/* PPT Tab — shows the single module study file (name ends with "ppt"). */}
        {activeTab === 'notes' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>📊 Module PPT</Text>
            {notesMaterial ? (
              <View>
                <Text style={styles.notesText}>Study material (PPT) is available for this module.</Text>
                <View style={styles.pdfBtnRow}>
                  <TouchableOpacity style={styles.pdfBtn} onPress={() => viewPdf(notesMaterial.fileUrl)}>
                    <Text style={styles.pdfBtnText}>📊 View PPT</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <Text style={styles.emptyText}>No PPT available for this module yet.</Text>
            )}
          </View>
        )}

        {/* Quiz Tab */}
        {activeTab === 'quiz' && (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={styles.cardTitle}>🧠 Quiz</Text>
              {quizzes.length > 0 && (
                <TouchableOpacity
                  onPress={() => setQuizExpanded(true)}
                  style={{ backgroundColor: TH.bg('rgba(108,71,255,0.15)'), borderWidth: 1, borderColor: TH.line('rgba(108,71,255,0.35)'), borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 }}
                  activeOpacity={0.7}
                >
                  <Text style={{ color: Colors.primary, fontSize: 13, fontWeight: '700' }}>⤢ Open</Text>
                </TouchableOpacity>
              )}
            </View>
            {/* When expanded, the body renders inside the Modal below instead. */}
            {!quizExpanded && quizBody}
          </View>
        )}

        {/* Exercise Tab */}
        {activeTab === 'exercise' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>💻 Practice Exercise</Text>
            {/* Already attempted warning — same pattern as quiz */}
            {(exerciseAttemptedBefore || exercises.some((e) => e.attempted)) && exercises.length > 0 && (
              <View style={[styles.result, { backgroundColor: Colors.warningLight, borderColor: Colors.warning, marginBottom: 12, marginTop: 0 }]}>
                <Text style={[styles.resultText, { color: Colors.warning, fontWeight: '800' }]}>
                  ⚠️ You attempted this exercise before. Try again only for Practice.
                </Text>
                <Text style={{ color: Colors.muted, fontSize: 12, marginTop: 4 }}>No coins or achievements on re-attempts.</Text>
              </View>
            )}
            {exercises.length > 0 ? exercises.map((ex, exIndex) => ex.type === 'coding' ? (
              // Coding exercise → opens the full Code Editor (desktop parity:
              // "Practice in Code Editor →" + the same editor features).
              <View key={ex.id} style={styles.exerciseBlock}>
                {exercises.length > 1 && (
                  <Text style={styles.exCounter}>EXERCISE {exIndex + 1} OF {exercises.length}</Text>
                )}
                <View style={styles.codingTitleRow}>
                  <Text style={[styles.question, { flex: 1, marginBottom: 0 }]}>{ex.title || 'Coding Exercise'}</Text>
                  {(() => {
                    const d = (ex.difficulty || 'medium').toLowerCase();
                    const c = d === 'easy' ? '#22c55e' : d === 'hard' ? '#ef4444' : '#f59e0b';
                    return (
                      <View style={[styles.codingDiff, { backgroundColor: c + '20', borderColor: c + '40' }]}>
                        <Text style={[styles.codingDiffText, { color: c }]}>{d}</Text>
                      </View>
                    );
                  })()}
                </View>
                <ExerciseDoneNote solved={ex.solved} attempted={ex.attempted} />
                <Text style={styles.codingDesc}>{ex.description}</Text>
                {!!ex.hints?.length && (
                  <View style={styles.codingHint}>
                    <Text style={styles.codingHintText}>💡 {ex.hints.join(' | ')}</Text>
                  </View>
                )}
                <TouchableOpacity
                  style={styles.codingOpenBtn}
                  activeOpacity={0.85}
                  onPress={() => router.push({
                    pathname: '/coding/[exerciseId]',
                    params: { exerciseId: ex.id, lessonId, courseId },
                  } as any)}
                >
                  <Text style={styles.codingOpenText}>💻 Practice in Code Editor →</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View key={ex.id} style={styles.exerciseBlock}>
                <ExerciseDoneNote solved={ex.solved} attempted={ex.attempted} />
                <Text style={styles.question}>{ex.description}</Text>
                <TextInput
                  style={styles.codeInput}
                  placeholder="Type your answer here..."
                  placeholderTextColor={Colors.muted}
                  value={exerciseAnswers[ex.id] || ''}
                  onChangeText={(text) => setExerciseAnswers(prev => ({ ...prev, [ex.id]: text }))}
                  multiline
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
                  onPress={() => handleExerciseSubmit(ex)}
                  disabled={submitting}
                >
                  <Text style={styles.submitBtnText}>{submitting ? 'Evaluating...' : 'Submit Answer'}</Text>
                </TouchableOpacity>

                {/* Codo "Stuck? Can I help?" — hint then answer (Hindi + voice) */}
                <CodoHelpButton kind="exercise" exerciseId={ex.id} onOpenPdf={viewPdf} />

                {exerciseResults[ex.id] ? (
                  <View style={[styles.result, exerciseResults[ex.id].startsWith('✅') ? styles.resultCorrect : exerciseResults[ex.id].startsWith('⚠️') ? styles.resultWarn : styles.resultWrong, { marginTop: 12 }]}>
                    <Text style={[styles.resultText, { fontWeight: '800' }]}>
                      {exerciseResults[ex.id]}
                    </Text>
                  </View>
                ) : null}
              </View>
            )) : (
              <Text style={styles.emptyText}>Exercise coming soon for this lesson.</Text>
            )}

            {/* Exercise Rank — shown after a submission (mirrors desktop) */}
            {exerciseRankLoaded && (
              <View style={styles.exRankBox}>
                {exerciseRankLoading ? (
                  <Text style={styles.exRankLoading}>Loading rank...</Text>
                ) : exerciseRank ? (
                  <View style={{ alignItems: 'center' }}>
                    <Text style={styles.exRankBolt}>⚡</Text>
                    <Text style={styles.exRankLabel}>Your Exercise Rank</Text>
                    <Text style={styles.exRankValue}>#{exerciseRank.rank}</Text>
                    <Text style={styles.exRankMeta}>
                      out of {exerciseRank.totalStudents} students · Score: {exerciseRank.score}%
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.exRankEmpty}>Complete more exercises to see your rank!</Text>
                )}
              </View>
            )}
          </View>
        )}

        {/* Streak Tab */}
        {activeTab === 'streak' && streak && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>🔥 Weekly Streak Challenge</Text>
            <View style={styles.streakWeekBadge}>
              <Text style={styles.streakWeekText}>Week {streak.weekNumber}</Text>
            </View>
            <Text style={styles.question}>{streak.title}</Text>
            {streak.description ? (
              <Text style={styles.notesText}>{streak.description}</Text>
            ) : null}
            <View style={styles.streakProblemBox}>
              <Text style={styles.streakProblemLabel}>Problem:</Text>
              <Text style={styles.streakProblemText}>{streak.problem}</Text>
            </View>
            
            {!streakResult ? (
              <View>
                <Text style={styles.codeLabel}>Your Answer:</Text>
                <TextInput
                  style={styles.codeInput}
                  placeholder="Write your answer here..."
                  placeholderTextColor={Colors.muted}
                  value={streakAnswer}
                  onChangeText={setStreakAnswer}
                  multiline
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={[styles.submitBtn, (streakSubmitting || !streakAnswer.trim()) && styles.submitBtnDisabled]}
                  onPress={handleStreakSubmit}
                  disabled={streakSubmitting || !streakAnswer.trim()}
                >
                  <Text style={styles.submitBtnText}>
                    {streakSubmitting ? 'Checking...' : 'Submit Answer'}
                  </Text>
                </TouchableOpacity>
                {streakError ? (
                  <View style={[styles.result, styles.resultWarn, { marginTop: 12 }]}>
                    <Text style={styles.resultText}>⚠️ {streakError}</Text>
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={[
                styles.result,
                streakResult.passed ? styles.resultCorrect : styles.resultWrong,
              ]}>
                <Text style={styles.resultText}>
                  {streakResult.passed ? '🎉 Streak Complete! Well done!' : '❌ Not quite right.'}
                </Text>
                {streakResult.feedback ? (
                  <Text style={[styles.notesText, { marginTop: 8 }]}>{streakResult.feedback}</Text>
                ) : null}
              </View>
            )}
          </View>
        )}

        {/* AskNow Tab — lesson Q&A chat with Codo + instructor (mirrors desktop) */}
        {activeTab === 'asknow' && (
          <View style={styles.card}>
            <View style={styles.chatHeaderRow}>
              <Text style={[styles.cardTitle, { marginBottom: 0, flex: 1 }]}>
                💬 AskNow
                {chatIsInstructor ? <Text style={styles.chatRoleTag}>  (you are the instructor)</Text> : null}
              </Text>
              <TouchableOpacity
                style={styles.chatRefreshBtn}
                onPress={refreshLessonChat}
                disabled={chatRefreshing}
                activeOpacity={0.7}
              >
                <Text style={styles.chatRefreshBtnText}>{chatRefreshing ? '…' : '↻ Refresh'}</Text>
              </TouchableOpacity>
            </View>

            {chatLoading ? (
              <Text style={[styles.emptyText, { paddingVertical: 16 }]}>Loading discussion…</Text>
            ) : chatMessages.length === 0 ? (
              // Like the website: when the discussion could not be loaded the
              // reason is shown (below) instead of the "ask a question" hint.
              chatError ? null : (
                <Text style={[styles.emptyText, { paddingVertical: 16 }]}>
                  {chatIsInstructor
                    ? "No questions yet. Students' questions will appear here."
                    : 'Ask a question about this lesson. Choose Codo + Teacher for an instant answer from your course material, or Teacher only to ask your teacher directly. Everyone enrolled can see the discussion.'}
                </Text>
              )
            ) : (
              <ScrollView
                ref={chatScrollRef}
                style={styles.chatScroll}
                contentContainerStyle={styles.chatList}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator
              >
                {chatMessages.filter((m) => !blockedIds.has(m.senderId) && !reportedIds.has(m.id)).map((m) => {
                  const isAi = m.senderRole === 'ai';
                  const isInstructor = m.senderRole === 'instructor';
                  const mine = !!m.isMine;
                  // Codo (AI) answers render as a rich card with voice, like desktop.
                  if (isAi) {
                    // "Connect with our Expert" shows under Codo answers, but NOT on
                    // the confirmation message, and not for the instructor's view
                    // (mirrors desktop showExpertBtn logic).
                    const isConfirmation = /has been notified|asked to connect with our expert/i.test(m.text || '');
                    const showExpertBtn = !isConfirmation && !chatIsInstructor;
                    return (
                      <View key={m.id} style={styles.chatRow}>
                        <View style={{ flex: 1 }}>
                          <CodoAnswerCard text={m.text} onOpenPdf={viewPdf} />
                          {showExpertBtn && (
                            <TouchableOpacity
                              style={[styles.expertBtn, chatEscalated && styles.expertBtnDone]}
                              onPress={handleConnectExpert}
                              disabled={chatEscalating || chatEscalated}
                              activeOpacity={0.7}
                            >
                              <Text style={styles.expertBtnText}>
                                {chatEscalated
                                  ? '✓ Expert notified'
                                  : chatEscalating
                                  ? 'Connecting…'
                                  : '🎓 Connect with our Expert'}
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    );
                  }
                  return (
                    <View
                      key={m.id}
                      style={[styles.chatRow, mine && styles.chatRowMine]}
                    >
                      <View
                        style={[
                          styles.chatAvatar,
                          isInstructor ? styles.chatAvatarInstructor : mine ? styles.chatAvatarMine : styles.chatAvatarOther,
                        ]}
                      >
                        <Text style={styles.chatAvatarText}>
                          {isInstructor ? 'IN' : (m.senderName ? m.senderName.charAt(0).toUpperCase() : 'U')}
                        </Text>
                      </View>
                      <View style={styles.chatBubbleWrap}>
                        <Text style={[styles.chatWho, mine && styles.chatWhoMine]}>
                          {(m.senderName || 'User') + (isInstructor ? ' · Instructor' : '')}
                        </Text>
                        <View style={[styles.chatBubble, mine ? styles.chatBubbleMine : styles.chatBubbleOther]}>
                          <Text style={[styles.chatBubbleText, m.removed && styles.chatRemovedText]}>{m.text}</Text>
                        </View>
                        {!mine && !m.removed && (
                          <TouchableOpacity
                            onPress={() => setMenuTarget({ kind: 'lesson', messageId: m.id, senderId: m.senderId, senderName: m.senderName || 'User', canHide: !isInstructor })}
                            hitSlop={10}
                            accessibilityLabel="Message options"
                          >
                            <Text style={styles.reportLink}>⋮</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })}

                {/* Codo is composing an answer (polled, since RN has no SSE).
                    Inside the scroll area so it stays with the latest messages. */}
                {chatAwaitingAi && (
                  <View style={styles.chatTypingRow}>
                    <ActivityIndicator size="small" color={Colors.purple} />
                    <Text style={styles.chatTypingText}>  Codo is typing…</Text>
                  </View>
                )}
              </ScrollView>
            )}

            {chatError ? <Text style={styles.chatError}>{chatError}</Text> : null}

            {/* Composer — pinned directly below the (independently scrollable)
                message list, so it's always visible even in a long chat. */}
            <ChatRulesNotice />

            {/* Who should answer? (like Udemy Q&A vs. an AI assistant): Codo answers in
                seconds from the course material and the teacher can add more; or the
                question goes straight to the teacher. */}
            {!chatIsInstructor && (
              <View style={styles.askToWrap}>
                <Text style={styles.askToLabel}>Who should answer?</Text>
                <View style={styles.askToRow}>
                  {([
                    { key: 'codo', icon: '🤖', title: 'Codo + Teacher', sub: 'Codo answers now' },
                    { key: 'teacher', icon: '👩‍🏫', title: 'Teacher only', sub: 'Teacher replies later' },
                  ] as const).map((o) => {
                    const on = askTo === o.key;
                    return (
                      <TouchableOpacity
                        key={o.key}
                        style={[styles.askToOpt, on && styles.askToOptOn]}
                        onPress={() => { setAskTo(o.key); setTeacherSentNote(false); }}
                        activeOpacity={0.8}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={styles.askToIcon}>{o.icon}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.askToTitle, on && styles.askToTitleOn]} numberOfLines={1}>{o.title}</Text>
                          <Text style={styles.askToSub} numberOfLines={1}>{o.sub}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {teacherSentNote && askTo === 'teacher' && (
                  <Text style={styles.askToSent}>✓ Sent to your teacher. You’ll get a notification when they reply.</Text>
                )}
              </View>
            )}

            <View style={styles.chatComposer}>
              <TextInput
                style={styles.chatInput}
                placeholder={chatIsInstructor ? 'Reply to your students…' : askTo === 'teacher' ? 'Write your question for the teacher…' : 'Ask Codo a question about this lesson…'}
                placeholderTextColor={Colors.muted}
                value={chatInput}
                onChangeText={setChatInput}
                multiline
                autoCapitalize="sentences"
                editable={!chatSending}
                // When the box is tapped, lift it (and the latest messages)
                // above the keyboard by scrolling the tab area to the bottom.
                onFocus={() => {
                  setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 350);
                }}
              />
              <TouchableOpacity
                style={[styles.chatSendBtn, (chatSending || !chatInput.trim()) && styles.chatSendBtnDisabled]}
                onPress={handleSendChat}
                disabled={chatSending || !chatInput.trim()}
                activeOpacity={0.7}
              >
                <Text style={styles.chatSendBtnText}>{chatSending ? '…' : 'Send'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Rate Tab — per-lesson rating + reviews (mirrors desktop) */}
        {activeTab === 'rate' && (
          <View style={styles.card}>
            {/* Once rated, the title no longer asks "Rate this Lesson". */}
            <Text style={styles.cardTitle}>{lessonAlreadyRated ? '⭐ Your rating' : '⭐ Rate this Lesson'}</Text>
            {lessonAlreadyRated && lessonRating > 0 && (
              <Text style={[styles.rateStar, styles.rateStarActive, { fontSize: 22, marginBottom: 4 }]}>
                {'★'.repeat(lessonRating)}{'☆'.repeat(5 - lessonRating)}
              </Text>
            )}

            {/* "How helpful?" prompt — hidden once the user has already rated
                (mirrors desktop _lockLessonRateForm). */}
            {!lessonAlreadyRated && (
              <Text style={styles.ratePrompt}>How helpful was this lesson?</Text>
            )}

            {/* Stars — only shown when NOT yet rated. Once rated, the stars are
                removed too (per request) and we show only the thank-you note. */}
            {!lessonAlreadyRated && (
              <View style={styles.rateStarsRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity key={star} onPress={() => setLessonRating(star)} activeOpacity={0.6}>
                    <Text style={[styles.rateStar, star <= lessonRating && styles.rateStarActive]}>
                      {star <= lessonRating ? '★' : '☆'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Already rated → show ONLY the thank-you note (no prompt, no stars,
                no comment box, no Submit). Otherwise show stars + comment + Submit. */}
            {lessonAlreadyRated ? (
              // Just submitted → the thank-you; a rating from before → "already rated".
              <Text style={[styles.rateMessage, { color: rateMessage?.success ? Colors.success : Colors.purple, marginTop: 4 }]}>
                {rateMessage?.success ? rateMessage.text : "✓ You've already rated this lesson. Thanks for your feedback!"}
              </Text>
            ) : (
              <>
                <TextInput
                  style={styles.rateFeedbackInput}
                  placeholder="Share your feedback (optional)"
                  placeholderTextColor={Colors.muted}
                  value={rateFeedback}
                  onChangeText={setRateFeedback}
                  multiline
                  autoCapitalize="sentences"
                />
                <TouchableOpacity
                  style={[styles.submitBtn, rateSubmitting && styles.submitBtnDisabled]}
                  onPress={handleSubmitLessonRating}
                  disabled={rateSubmitting}
                >
                  <Text style={styles.submitBtnText}>{rateSubmitting ? 'Submitting...' : 'Submit'}</Text>
                </TouchableOpacity>
                {rateMessage && (
                  <Text style={[styles.rateMessage, { color: rateMessage.success ? Colors.success : Colors.danger }]}>
                    {rateMessage.text}
                  </Text>
                )}
              </>
            )}

            {/* Reviews summary + list */}
            {reviewsLoading ? (
              <Text style={[styles.emptyText, { paddingVertical: 16 }]}>Loading reviews...</Text>
            ) : reviewsData && reviewsData.totalReviews > 0 ? (
              <View style={styles.rateReviewsSection}>
                <View style={styles.rateSummaryRow}>
                  <View style={styles.rateAvgBox}>
                    <Text style={styles.rateAvgValue}>{reviewsData.avgRating}</Text>
                    <Text style={styles.rateAvgLabel}>
                      {reviewsData.totalReviews} review{reviewsData.totalReviews > 1 ? 's' : ''}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    {[5, 4, 3, 2, 1].map((s) => {
                      const count = reviewsData.ratingCounts[s] || 0;
                      const pct = reviewsData.totalReviews > 0 ? Math.round((count / reviewsData.totalReviews) * 100) : 0;
                      return (
                        <View key={s} style={styles.rateBarRow}>
                          <Text style={styles.rateBarLabel}>{s}★</Text>
                          <View style={styles.rateBarBg}>
                            <View style={[styles.rateBarFill, { width: `${pct}%` }]} />
                          </View>
                          <Text style={styles.rateBarCount}>{count}</Text>
                        </View>
                      );
                    })}
                  </View>
                </View>

                <Text style={styles.rateReviewsTitle}>Student Reviews</Text>
                {reviewsData.reviews.slice(0, 10).map((r, idx) => (
                  <View key={idx} style={styles.rateReviewItem}>
                    <View style={styles.rateReviewHeader}>
                      <Text style={styles.rateReviewName}>{r.studentName || 'Student'}</Text>
                      <Text style={styles.rateReviewDate}>
                        {r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}
                      </Text>
                    </View>
                    <Text style={styles.rateReviewStars}>
                      {Array.from({ length: 5 }, (_, i) => (i < r.rating ? '★' : '☆')).join('')}
                    </Text>
                    {r.feedback ? <Text style={styles.rateReviewText}>{r.feedback}</Text> : null}
                  </View>
                ))}
              </View>
            ) : (
              <Text style={[styles.emptyText, { paddingVertical: 16 }]}>No reviews yet. Be the first to rate!</Text>
            )}
          </View>
        )}

        <View style={{ height: Spacing.xxxl }} />
      </ScrollView>

      {/* Coin reward toast (after quiz coins awarded) */}
      <CoinRewardToast
        visible={coinToast !== null}
        coins={coinToast?.coins ?? 0}
        badge={coinToast?.badge}
        rank={coinToast?.rank}
        onHide={() => setCoinToast(null)}
      />

      {/* Coins Modal */}
      <CoinsModal visible={coinsModalVisible} onClose={() => setCoinsModalVisible(false)} />

      {/* PDF Viewer Modal — shows the currently-selected URL (lesson notes or a
          module study-material file) */}
      <PdfViewer
        visible={pdfViewerVisible}
        pdfUrl={pdfViewerUrl ?? activeLesson?.notes ?? ''}
        onClose={() => setPdfViewerVisible(false)}
      />

      {/* Full-screen Quiz overlay — SAME quiz body as the inline tab (shared
          state), with a Close button that returns to the normal inline view. */}
      <Modal
        visible={quizExpanded}
        animationType="slide"
        onRequestClose={() => { stopCodoVoice(); setQuizExpanded(false); }}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bg }}>
          <View style={styles.header}>
            <Text style={[styles.lessonTitle, { flex: 1 }]} numberOfLines={1}>🧠 Quiz</Text>
            <TouchableOpacity onPress={() => { stopCodoVoice(); setQuizExpanded(false); }}>
              <Text style={{ color: Colors.danger, fontSize: Typography.sm, fontWeight: FontWeight.bold }}>✕ Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: Spacing.xl }}>
            {quizBody}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Codo "you finished the lesson — take a quiz?" nudge. Shown when the
          student tries to leave after watching ≥90% and hasn't done the quiz.
          Accept → jump to the Quiz tab + stay. Not now → resume leaving. */}
      <CodoPromptModal
        visible={showQuizPrompt}
        message={codoScripts.lesson_complete_prompt || ''}
        acceptLabel="Take the Quiz 📝"
        onAccept={() => {
          setShowQuizPrompt(false);
          pendingLeaveRef.current = null; // cancel the hold — we're staying
          setActiveTab('quiz');
        }}
        rejectLabel="Not now"
        onReject={() => {
          setShowQuizPrompt(false);
          const leave = pendingLeaveRef.current;
          pendingLeaveRef.current = null;
          if (leave) leave(); // resume the navigation we intercepted
        }}
      />

      <ChatMessageMenu
        target={menuTarget}
        onClose={() => setMenuTarget(null)}
        onReported={(id) => setReportedIds((prev) => new Set(prev).add(id))}
        onHide={hideUser}
      />
      <LessonLeaderboardModal
        visible={lessonBoardOpen}
        lessonId={String(lessonId ?? '')}
        lessonTitle={activeLesson?.title}
        onClose={() => setLessonBoardOpen(false)}
      />

      {/* "Quiz complete!" popup, then (after QUIZ_DONE_POPUP_MS) Codo's thank-you below. */}
      <QuizDonePopup visible={quizDonePopup} correct={quizScore.correct} total={quizzes.length} coins={quizCoins} />

      {/* Codo thank-you after the quiz is completed. Single dismiss button. */}
      <CodoPromptModal
        visible={showQuizThanks}
        message={codoScripts.quiz_complete_thanks || ''}
        rejectLabel="Yay! 🎉"
        onReject={() => setShowQuizThanks(false)}
      />
    </SafeAreaView>
  );
}

/** Per-exercise note, like the quiz's "attempted before": solved → green, tried → amber.
 *  The student can still try again (practice only, no coins). */
function ExerciseDoneNote({ solved, attempted }: { solved?: boolean; attempted?: boolean }) {
  const TH = useAppTheme();
  if (!solved && !attempted) return null;
  const c = solved ? TH.colors.success : TH.colors.warning;
  return (
    <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c + '1F', borderColor: c + '66', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 8 }}>
      <Text style={{ color: c, fontSize: 12.5, fontWeight: '800' }}>
        {solved ? '✅ Already solved — you can try again for practice' : '📝 Already attempted — try again to solve it'}
      </Text>
    </View>
  );
}

const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  backText: { color: Colors.primary, fontSize: 20, fontWeight: FontWeight.semibold },
  lessonTitle: { flex: 1, color: Colors.ink, fontSize: Typography.base, fontWeight: FontWeight.bold },
  // Coding exercise card (opens the Code Editor screen)
  exCounter: { color: Colors.purple, fontSize: 12, fontWeight: '800', letterSpacing: 0.5, marginBottom: 8 },
  codingTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  codingDiff: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  codingDiffText: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  codingDesc: { color: Colors.text, fontSize: 15, lineHeight: 22, marginBottom: 10 },
  codingHint: { backgroundColor: t.bg('rgba(245,158,11,0.08)'), borderWidth: 1, borderColor: t.line('rgba(245,158,11,0.25)'), borderRadius: 10, padding: 10, marginBottom: 10 },
  codingHintText: { color: t.fg('#B45309'), fontSize: 14, lineHeight: 20 },
  codingOpenBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 4, borderBottomColor: t.line('#4B2BD6') },
  codingOpenText: { color: t.fg('#fff'), fontSize: 15, fontWeight: '800' },
  actionBar: {
    flexDirection: 'row', justifyContent: 'space-around',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border,
    backgroundColor: Colors.bg,
  },
  // One row under the video: six equal-width cells, icon (24px box) above a label.
  likePill: {
    height: 24, flexDirection: 'row', alignItems: 'center', borderRadius: 12,
    backgroundColor: t.bg('rgba(15,23,42,0.096)'), borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.12)'),
  },
  likeHalf: { height: 22, justifyContent: 'center', paddingHorizontal: 7 },
  likeDivider: { width: 1, height: 14, backgroundColor: t.bg('rgba(15,23,42,0.12)') },
  likeIcon: { fontSize: 13, opacity: 0.75 },
  likeIconOn: { opacity: 1 },
  actionBtn: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3 },
  actionIconBox: { height: 24, justifyContent: 'center', alignItems: 'center' },
  actionIcon: { fontSize: 17 },
  actionLabel: { color: Colors.muted, fontSize: 11, fontWeight: '600' },

  // Engagement bar (like / dislike / views)
  engagementBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: Spacing.xl, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg,
  },
  engBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    backgroundColor: t.bg('rgba(15,23,42,0.06)'), borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.12)'),
  },
  engBtnLike: { backgroundColor: t.bg('rgba(34,197,94,0.15)'), borderColor: t.line('rgba(34,197,94,0.5)') },
  engBtnDislike: { backgroundColor: t.bg('rgba(239,68,68,0.15)'), borderColor: t.line('rgba(239,68,68,0.5)') },
  engIcon: { fontSize: 15 },
  engCount: { color: t.fg('#1E2233'), fontSize: 13, fontWeight: '700' },
  engViews: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },

  // "Next Lesson" button (continuous across modules — industry-standard "up next")
  nextBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    marginHorizontal: Spacing.xl, marginVertical: 10,
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: Radius.lg,
    backgroundColor: t.bg('rgba(99,102,241,0.15)'),
    borderWidth: 1, borderColor: t.line('rgba(99,102,241,0.5)'),
  },
  nextBtnLabel: {
    color: Colors.muted, fontSize: 11.5, fontWeight: '700',
    letterSpacing: 1, marginBottom: 2,
  },
  nextBtnTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700' },
  nextBtnArrow: { color: t.fg('#4F46E5'), fontSize: 15, fontWeight: '800' },

  // Rate tab
  ratePrompt: { color: t.fg('rgba(30,34,51,0.7)'), fontSize: 15, textAlign: 'center', marginBottom: 8 },
  rateStarsRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 16 },
  rateStar: { fontSize: 34, color: t.fg('rgba(30,34,51,0.3)') },
  rateStarActive: { color: t.fg('#B45309') },
  rateFeedbackInput: {
    width: '100%', backgroundColor: t.bg('rgba(15,23,42,0.048)'),
    borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.12)'), borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, color: t.fg('#1E2233'), fontSize: 15,
    textAlignVertical: 'top', marginBottom: 14, minHeight: 80,
  },
  rateFeedbackInputLocked: { opacity: 0.6 },
  rateLockedBtn: { backgroundColor: t.bg('rgba(15,23,42,0.12)') },
  rateMessage: { marginTop: 12, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  rateReviewsSection: { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 16, marginTop: 16 },
  rateSummaryRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 16 },
  rateAvgBox: { alignItems: 'center' },
  rateAvgValue: { fontSize: 30, fontWeight: '800', color: t.fg('#B45309'), marginBottom: 2 },
  rateAvgLabel: { fontSize: 12, color: Colors.muted },
  rateBarRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 },
  rateBarLabel: { fontSize: 11.5, color: Colors.muted, width: 18 },
  rateBarBg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: t.bg('rgba(15,23,42,0.096)'), overflow: 'hidden' },
  rateBarFill: { height: 5, borderRadius: 3, backgroundColor: t.bg('#fbbf24') },
  rateBarCount: { fontSize: 11.5, color: Colors.muted, width: 18, textAlign: 'right' },
  rateReviewsTitle: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '700', marginBottom: 10 },
  rateReviewItem: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.line('rgba(15,23,42,0.048)') },
  rateReviewHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  rateReviewName: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '600' },
  rateReviewDate: { color: Colors.muted, fontSize: 12 },
  rateReviewStars: { color: t.fg('#B45309'), fontSize: 13, marginBottom: 3 },
  rateReviewText: { color: t.fg('rgba(30,34,51,0.6)'), fontSize: 13, lineHeight: 19 },

  // Doubts / Q&A chat
  chatHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: Spacing.lg },
  chatRefreshBtn: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 9,
    backgroundColor: t.bg('rgba(108,71,255,0.12)'), borderWidth: 1, borderColor: t.line('rgba(108,71,255,0.25)'),
  },
  chatRefreshBtnText: { color: Colors.purple, fontSize: 13, fontWeight: '700' },
  chatRoleTag: { color: Colors.muted, fontSize: 12, fontWeight: '500' },
  // Bounded, independently-scrollable message list so a long conversation
  // scrolls inside this box and the composer below it stays visible.
  chatScroll: { maxHeight: 360, marginBottom: 12 },
  chatList: { gap: 12, paddingBottom: 4 },
  chatRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  chatRowMine: { flexDirection: 'row-reverse' },
  chatAvatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  chatAvatarInstructor: { backgroundColor: t.bg('#f59e0b') },
  chatAvatarMine: { backgroundColor: t.bg('#10b981') },
  chatAvatarOther: { backgroundColor: Colors.primary },
  chatAvatarText: { color: t.fg('#fff'), fontSize: 12, fontWeight: '700' },
  chatBubbleWrap: { maxWidth: '78%' },
  chatWho: { fontSize: 12, color: Colors.muted, marginBottom: 3 },
  chatWhoMine: { textAlign: 'right' },
  chatBubble: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1 },
  chatBubbleOther: { backgroundColor: t.bg('rgba(15,23,42,0.048)'), borderColor: Colors.border },
  chatBubbleMine: { backgroundColor: t.bg('rgba(108,71,255,0.15)'), borderColor: t.line('rgba(108,71,255,0.3)') },
  chatBubbleText: { color: Colors.text, fontSize: 14.5, lineHeight: 21 },
  chatError: { color: Colors.warning, fontSize: Typography.sm, marginTop: 8 },
  // "Who should answer?" picker (Codo + Teacher / Teacher only)
  askToWrap: { marginTop: 10 },
  askToLabel: { color: Colors.muted, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  askToRow: { flexDirection: 'row', gap: 8 },
  askToOpt: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 1.5,
    borderColor: Colors.border, backgroundColor: t.bg('#FFFFFF'),
  },
  askToOptOn: { borderColor: Colors.primary, backgroundColor: t.bg('rgba(108,71,255,0.10)') },
  askToIcon: { fontSize: 20 },
  askToTitle: { color: Colors.ink, fontSize: 13, fontWeight: '800' },
  askToTitleOn: { color: Colors.primary },
  askToSub: { color: Colors.muted, fontSize: 11.5, marginTop: 1 },
  askToSent: { color: Colors.success, fontSize: 12.5, fontWeight: '700', marginTop: 8 },
  chatComposer: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 8,
    borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 12,
  },
  chatRemovedText: { fontStyle: 'italic', opacity: 0.6 },
  chatInput: {
    flex: 1, backgroundColor: t.bg('rgba(15,23,42,0.048)'),
    borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.12)'), borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10, color: t.fg('#1E2233'), fontSize: 15,
    maxHeight: 100, textAlignVertical: 'top',
  },
  chatSendBtn: {
    backgroundColor: Colors.primary, borderRadius: 12,
    paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center', justifyContent: 'center',
  },
  chatSendBtnDisabled: { opacity: 0.5 },
  chatSendBtnText: { color: Colors.white, fontSize: 15, fontWeight: '700' },

  // "Connect with our Expert" button under Codo AI answers
  expertBtn: {
    alignSelf: 'flex-start', marginTop: 8,
    backgroundColor: t.bg('rgba(245,158,11,0.12)'), borderWidth: 1, borderColor: t.line('rgba(245,158,11,0.35)'),
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6,
  },
  expertBtnDone: { backgroundColor: t.bg('rgba(34,197,94,0.12)'), borderColor: t.line('rgba(34,197,94,0.4)') },
  expertBtnText: { color: Colors.coin, fontSize: 13, fontWeight: '700' },

  // "Codo is typing…" indicator while polling for the AI reply
  chatTypingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4 },
  chatTypingText: { color: Colors.muted, fontSize: 14, fontStyle: 'italic' },

  // Exercise rank
  exRankBox: {
    marginTop: 20, padding: 16, borderRadius: 12,
    backgroundColor: t.bg('rgba(34,197,94,0.08)'), borderWidth: 1, borderColor: t.line('rgba(34,197,94,0.2)'),
  },
  exRankLoading: { color: Colors.muted, fontSize: 14, textAlign: 'center' },
  exRankEmpty: { color: Colors.muted, fontSize: 14, textAlign: 'center' },
  exRankBolt: { fontSize: 22, marginBottom: 4 },
  exRankLabel: { color: t.fg('#1E2233'), fontSize: 14, fontWeight: '700' },
  exRankValue: { color: Colors.success, fontSize: 26, fontWeight: '800', marginVertical: 4 },
  exRankMeta: { color: Colors.muted, fontSize: 13 },
  tabsWrap: {
    borderBottomWidth: 1, borderBottomColor: Colors.border,
    backgroundColor: Colors.cardAlt,
  },
  // Row of tabs with equal spacing on a single line. Each tab sizes to its
  // label (no flex:1 / minWidth), so the emoji+text never wraps to two lines.
  tabs: { flexDirection: 'row', alignItems: 'stretch', paddingHorizontal: 4 },
  tab: { flex: 1, minWidth: 0, paddingTop: 7, paddingBottom: 6, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabIcon: { fontSize: 16, lineHeight: 20 },
  tabActive: { borderBottomWidth: 2, borderBottomColor: Colors.primary },
  tabText: { color: Colors.muted, fontSize: 12, fontWeight: FontWeight.semibold, textAlign: 'center', marginTop: 1 },
  tabTextActive: { color: Colors.primary, fontWeight: FontWeight.bold },
  tabContent: { flex: 1 },
  reportLink: { color: Colors.muted, fontSize: 18, fontWeight: '800', lineHeight: 18, marginTop: 4, marginLeft: 4, paddingHorizontal: 6 },
  card: {
    margin: Spacing.xl, backgroundColor: Colors.card,
    borderRadius: Radius.lg, padding: Spacing.lg,
    borderWidth: 1, borderColor: Colors.border,
  },
  cardTitle: { color: Colors.ink, fontSize: Typography.md, fontWeight: FontWeight.bold, marginBottom: Spacing.lg },
  notesText: { color: Colors.text, fontSize: Typography.sm, lineHeight: 22 },
  emptyText: { color: Colors.muted, fontSize: Typography.sm, textAlign: 'center', paddingVertical: Spacing.xxxl },
  quizCounter: { color: Colors.muted, fontSize: Typography.xs, fontWeight: FontWeight.semibold, marginBottom: Spacing.md },
  question: { color: Colors.ink, fontSize: Typography.base, fontWeight: FontWeight.semibold, marginBottom: Spacing.lg, lineHeight: 22 },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderRadius: Radius.md, padding: Spacing.md,
    marginBottom: Spacing.sm, borderWidth: 1,
  },
  optionLetter: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: Colors.bg, color: Colors.ink,
    fontSize: Typography.sm, fontWeight: FontWeight.bold,
    textAlign: 'center', lineHeight: 28,
  },
  optionText: { flex: 1, color: Colors.ink, fontSize: Typography.sm },
  submitBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    padding: Spacing.md, alignItems: 'center', marginTop: Spacing.md,
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitBtnText: { color: Colors.white, fontSize: Typography.base, fontWeight: FontWeight.bold },
  // "See my score 🏁" (same amber → orange button as the website and desktop).
  scoreBtn: { marginTop: 12, backgroundColor: t.bg('#f59e0b') },
  scoreBtnText: { color: t.fg('#431407'), fontWeight: FontWeight.extrabold },
  result: { borderRadius: Radius.md, padding: Spacing.md, marginTop: Spacing.md, borderWidth: 1 },
  resultCorrect: { backgroundColor: Colors.successLight, borderColor: Colors.success },
  resultWrong: { backgroundColor: Colors.dangerLight, borderColor: Colors.danger },
  resultWarn: { backgroundColor: Colors.warningLight, borderColor: Colors.warning },
  resultText: { color: Colors.ink, fontSize: Typography.sm, fontWeight: FontWeight.semibold },
  exerciseBlock: { marginBottom: Spacing.xl },
  hint: {
    backgroundColor: Colors.warningLight, borderRadius: Radius.sm,
    padding: Spacing.md, marginBottom: Spacing.md,
  },
  hintText: { color: Colors.warning, fontSize: Typography.sm },
  codeLabel: { color: Colors.muted, fontSize: Typography.xs, fontWeight: FontWeight.bold, marginBottom: Spacing.sm },
  codeInput: {
    backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md, padding: Spacing.md, color: Colors.purple,
    fontSize: Typography.sm, fontFamily: 'monospace', minHeight: 120,
    textAlignVertical: 'top',
  },
  hwBlock: { marginBottom: Spacing.lg, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  hwHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm },
  diffBadge: { borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 2 },
  diffText: { fontSize: Typography.xs, fontWeight: FontWeight.bold, textTransform: 'capitalize' },
  hwNote: { color: Colors.muted, fontSize: Typography.xs, textAlign: 'center', marginTop: Spacing.md },
  streakWeekBadge: { alignSelf: 'flex-start', backgroundColor: Colors.dangerLight, borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 4, marginBottom: Spacing.md },
  streakWeekText: { color: Colors.danger, fontSize: Typography.xs, fontWeight: FontWeight.bold },
  streakProblemBox: { backgroundColor: t.bg('rgba(15,23,42,0.036)'), borderRadius: Radius.md, padding: Spacing.md, marginVertical: Spacing.md, borderWidth: 1, borderColor: Colors.border },
  streakProblemLabel: { color: Colors.warning, fontSize: Typography.xs, fontWeight: FontWeight.bold, marginBottom: Spacing.sm },
  streakProblemText: { color: Colors.text, fontSize: Typography.sm, lineHeight: 22 },
  pdfBtnRow: { flexDirection: 'row', gap: 12, marginTop: 16 },
  pdfBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.primaryLight, borderRadius: Radius.md,
    paddingHorizontal: 16, paddingVertical: 12,
    borderWidth: 1, borderColor: Colors.primary,
  },
  pdfBtnDownload: {
    backgroundColor: Colors.successLight, borderColor: Colors.success,
  },
  pdfBtnText: { color: Colors.primary, fontSize: Typography.sm, fontWeight: FontWeight.bold },
  pdfBtnTextDownload: { color: Colors.success },

  // Module study-material rows (Notes tab)
  materialRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: t.bg('rgba(15,23,42,0.048)'),
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: 14, paddingVertical: 12,
  },
  materialTitle: { color: t.fg('#1E2233'), fontSize: Typography.sm, fontWeight: FontWeight.bold },
  materialMeta: { color: Colors.muted, fontSize: Typography.xs, marginTop: 2 },
  materialBtn: {
    backgroundColor: Colors.primaryLight, borderRadius: Radius.sm,
    paddingHorizontal: 14, paddingVertical: 8,
    borderWidth: 1, borderColor: Colors.primary,
  },
  materialBtnText: { color: Colors.primary, fontSize: Typography.xs, fontWeight: FontWeight.bold },
});
};
