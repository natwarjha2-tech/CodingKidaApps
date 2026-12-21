import { useId, useMemo, useState, type ReactNode } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { studentApi } from '@/api';
import { useOpenLesson } from '@/hooks';
import { medalIcon } from '@/utils/activityCard.util';
import { LightColors as Colors, type Theme, useAppTheme, useThemedStyles } from '@/theme';

/**
 * Student Progress — same page as the website (codingkeda app/my/progress/page.tsx):
 * 1) How am I doing? (score ring + rating), 2) Skills, 3) What to do next,
 * 4) Mastery overview, 5) Course mastery (per lesson). Same data, wording and colours.
 * Data: GET /api/student/progress.
 */

type ProgressTab = 'overview' | 'improve' | 'detail';

type QuizS = { total: number; attempted: number; correct: number; accuracy: number | null };
type ExS = { total: number; attempted: number; passed: number; rate?: number };
type Lesson = { id: string; title: string; completed: boolean; quiz: QuizS; exercise: ExS; achievements?: { badgeType: string; title: string }[] };
type Course = {
  id: string; title: string; totalLessons: number; lessonsCompleted: number; progressPercent: number;
  quiz: QuizS; exercise: ExS; modules: { id: string; title: string; lessons: Lesson[] }[];
};
type Data = {
  success?: boolean;
  overallRating: number; overallScore: number; totalLessonsCompleted: number; totalLessons: number;
  ratingBreakdown?: {
    quiz: { rating: number; accuracy: number; totalQuizzes: number; attempted: number; correct: number };
    exercise: { rating: number; passRate: number; totalExercises: number; attempted: number; passed: number };
  };
  courses: Course[];
};

// Mastery levels (Khan Academy style), worked out per lesson from real data — same rules as the website.
type Level = 'mastered' | 'proficient' | 'familiar' | 'none';
const LEVEL_KEYS: Level[] = ['mastered', 'proficient', 'familiar', 'none'];
const LEVELS: Record<Level, { label: string; color: string }> = {
  mastered: { label: 'Mastered', color: '#16A34A' },
  proficient: { label: 'Proficient', color: '#7C3AED' },
  familiar: { label: 'Familiar', color: '#B45309' },
  none: { label: 'Not started', color: '#475569' },
};
function levelOf(l: Lesson): Level {
  const quizOk = l.quiz.total === 0 || (l.quiz.attempted > 0 && (l.quiz.accuracy ?? 0) >= 80);
  const exOk = l.exercise.total === 0 || l.exercise.passed >= l.exercise.total;
  const practiced = l.quiz.attempted > 0 || l.exercise.attempted > 0;
  if (l.completed && quizOk && exOk) return 'mastered';
  if (l.completed && ((l.quiz.total === 0 || (l.quiz.accuracy ?? 0) >= 60) || l.exercise.passed > 0)) return 'proficient';
  if (l.completed || practiced) return 'familiar';
  return 'none';
}

const perf = (s: number) => (s >= 90 ? { l: 'Outstanding', e: '🏆' } : s >= 75 ? { l: 'Excellent', e: '🌟' } : s >= 50 ? { l: 'Doing Well', e: '💪' } : s >= 25 ? { l: 'Getting Started', e: '🚀' } : { l: 'Just Beginning', e: '🌱' });
const courseEmoji = (t: string) => (/java(?!script)/i.test(t) ? '☕' : /python/i.test(t) ? '🐍' : /^c\b|c programming/i.test(t) ? '©️' : /dsa|algorithm/i.test(t) ? '🧩' : /web|html|react/i.test(t) ? '🌐' : /robot/i.test(t) ? '🤖' : /\bai\b|artificial/i.test(t) ? '🧠' : '📘');

type Step = { kind: 'quiz' | 'exercise' | 'continue'; text: string; sub: string; courseId: string; lessonId: string; prio: number };
const STEP_STYLE: Record<Step['kind'], { e: string; c: string }> = {
  quiz: { e: '📝', c: '#8b5cf6' },
  exercise: { e: '💻', c: '#0E7490' },
  continue: { e: '▶️', c: '#16A34A' },
};

export default function StudentProgressScreen() {
  const TH = useAppTheme();
  const s = useThemedStyles(makeStyles);
  const Colors = TH.colors;
  const [open, setOpen] = useState<string | null>(null);
  const [progressTab, setProgressTab] = useState<ProgressTab>('overview');
  const openLesson = useOpenLesson();

  const { data, isLoading, error, refetch } = useQuery<Data>({
    queryKey: ['student-progress'],
    queryFn: studentApi.getProgress,
    staleTime: 1000 * 60 * 5,
  });

  // Per-lesson mastery + smart "next steps" (all from real data, same as the website).
  const derived = useMemo(() => {
    if (!data?.courses) return null;
    const totals: Record<Level, number> = { mastered: 0, proficient: 0, familiar: 0, none: 0 };
    const perCourse: Record<string, Record<Level, number>> = {};
    const steps: Step[] = [];
    for (const c of data.courses) {
      const pc: Record<Level, number> = { mastered: 0, proficient: 0, familiar: 0, none: 0 };
      let nextLesson: { l: Lesson; m: string } | null = null;
      for (const m of c.modules || []) for (const l of m.lessons || []) {
        const lv = levelOf(l);
        pc[lv]++; totals[lv]++;
        const at = { courseId: c.id, lessonId: l.id };
        if (l.completed && l.quiz.total > 0 && l.quiz.attempted === 0) steps.push({ kind: 'quiz', text: `Take the quiz: ${l.title}`, sub: `${c.title} · ${m.title}`, ...at, prio: 2 });
        else if (l.quiz.attempted > 0 && (l.quiz.accuracy ?? 0) < 60) steps.push({ kind: 'quiz', text: `Retry the quiz: ${l.title}`, sub: `Scored ${l.quiz.accuracy ?? 0}% — aim for 80%`, ...at, prio: 1 });
        if (l.exercise.attempted > 0 && l.exercise.passed < l.exercise.total) steps.push({ kind: 'exercise', text: `Finish the exercise: ${l.title}`, sub: `${l.exercise.passed}/${l.exercise.total} passed`, ...at, prio: 1 });
        if (!nextLesson && !l.completed) nextLesson = { l, m: m.title };
      }
      perCourse[c.id] = pc;
      if (nextLesson && c.progressPercent > 0 && c.progressPercent < 100) {
        steps.push({ kind: 'continue', text: `Continue: ${nextLesson.l.title}`, sub: `${c.title} · ${nextLesson.m}`, courseId: c.id, lessonId: nextLesson.l.id, prio: 0 });
      }
    }
    steps.sort((a, b) => a.prio - b.prio);
    return { totals, perCourse, steps: steps.slice(0, 5) };
  }, [data]);

  const header = (
    <View style={s.header}>
      <TouchableOpacity onPress={() => router.back()} style={s.backBtn} hitSlop={8}><Text style={s.backText}>←</Text></TouchableOpacity>
      <View style={s.headerIcon}><Text style={{ fontSize: 20 }}>🎓</Text></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.headerTitle}>Student Progress</Text>
        <Text style={s.headerSub} numberOfLines={2}>How you're doing, where to improve, and what to do next</Text>
      </View>
    </View>
  );

  if (isLoading) {
    return (
      <SafeAreaView style={s.container}>
        {header}
        <View style={s.center}><ActivityIndicator color={Colors.primary} size="large" /><Text style={s.muted}>Loading progress data...</Text></View>
      </SafeAreaView>
    );
  }
  if (error || !data || data.success === false || !derived) {
    return (
      <SafeAreaView style={s.container}>
        {header}
        <View style={s.center}>
          <Text style={s.muted}>Failed to load progress.</Text>
          <TouchableOpacity onPress={() => refetch()}><Text style={s.retry}>Retry</Text></TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const score = Math.round(data.overallScore || 0);
  const p = perf(score);
  const lessonPct = data.totalLessons ? Math.round((data.totalLessonsCompleted / data.totalLessons) * 100) : 0;
  const q = data.ratingBreakdown?.quiz, e = data.ratingBreakdown?.exercise;
  const allLessons = LEVEL_KEYS.reduce((a, k) => a + derived.totals[k], 0);

  return (
    <SafeAreaView style={s.container}>
      {header}
      {/* Progress tab bar — 3 fixed tabs, always all visible */}
      {!isLoading && !error && (
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: TH.line('#E6E8F0'), paddingHorizontal: 12, paddingVertical: 6 }}>
          {([
            ['overview', '📊 Overview'],
            ['improve',  '🎯 Improve'],
            ['detail',   '🔍 Course Detail'],
          ] as [ProgressTab, string][]).map(([k, label]) => (
            <TouchableOpacity
              key={k}
              style={{
                flex: 1, alignItems: 'center', paddingVertical: 8,
                borderRadius: 20, borderWidth: 1, marginHorizontal: 3,
                borderColor: progressTab === k ? '#7c3aed' : TH.line('#E6E8F0'),
                backgroundColor: progressTab === k ? '#7c3aed' : TH.bg('#FFFFFF'),
              }}
              onPress={() => setProgressTab(k)}
              activeOpacity={0.8}
            >
              <Text style={{ color: progressTab === k ? '#fff' : TH.fg('#6B7285'), fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>
        {progressTab === 'overview' && <>
        {/* 1. How am I doing? */}
        <View style={s.hero}>
          <GradientBg from={TH.bg('#F3EEFF')} via={TH.bg('#FFFFFF')} to={TH.bg('#EEF5FF')} />
          <View style={s.heroGlow} />
          <View style={{ alignItems: 'center' }}>
            <Ring pct={score} size={150} stroke={12} from="#7A3BFF" to="#DB2777">
              <Text style={s.heroScore}>{score}<Text style={s.heroScorePct}>%</Text></Text>
              <Text style={s.heroScoreLabel}>Learning score</Text>
            </Ring>
          </View>
          <Text style={s.overline}>OVERALL PERFORMANCE</Text>
          <Text style={s.heroTitle}>{p.e} {p.l}</Text>
          <View style={s.row6}><Stars value={data.overallRating} size={18} /><Text style={s.ratingText}>{data.overallRating} / 5</Text></View>
          {score < 75 ? (
            // The next steps are on the "🎯 Improve" tab (not on this page): tap to open it.
            <Text style={s.heroHint} onPress={() => setProgressTab('improve')} suppressHighlighting>
              See the <Text style={{ color: TH.fg('#7c3aed'), fontWeight: '800', textDecorationLine: 'underline' }}>🎯 Improve</Text> tab to raise it 📈
            </Text>
          ) : (
            <Text style={s.heroHint}>Amazing work — keep it up! 🎉</Text>
          )}
          {/* How the learning score is made: average of the three */}
          <View style={s.formula}>
            <Text style={s.formulaOp}>(</Text>
            <Chip text={`📝 Quiz ${q?.accuracy ?? 0}%`} color={TH.fg('#8b5cf6')} ink={TH.fg('#5B21B6')} />
            <Text style={s.formulaOp}>+</Text>
            <Chip text={`💻 Exercises ${e?.passRate ?? 0}%`} color={TH.fg('#0891B2')} ink={TH.fg('#0E7490')} />
            <Text style={s.formulaOp}>+</Text>
            <Chip text={`🎬 Lessons ${lessonPct}%`} color={TH.fg('#16A34A')} ink={TH.fg('#15803D')} />
            <Text style={s.formulaOp}>) ÷ 3 =</Text>
            <Chip text={`${score}%`} color={TH.fg('#DB2777')} ink={TH.fg('#BE185D')} />
          </View>
          <Text style={s.info}>ℹ️ Score = average of quiz accuracy, exercises passed and lessons watched.</Text>
          <View style={s.miniRow}>
            <Mini v={`${data.totalLessonsCompleted}/${data.totalLessons}`} l="Lessons done" c="#16A34A" />
            <Mini v={data.courses.length} l="Courses" c="#7C3AED" />
            <Mini v={derived.totals.mastered} l="Lessons mastered" c="#D97706" />
          </View>
        </View>

        {/* 2. Skills */}
        <Skill emoji="🎬" title="Lessons" color={TH.fg('#16A34A')} pct={lessonPct} main={`${lessonPct}%`} sub={`${data.totalLessonsCompleted} of ${data.totalLessons} watched`} />
        <Skill emoji="📝" title="Quizzes" color={TH.fg('#7C3AED')} pct={q?.accuracy ?? 0} main={`${q?.accuracy ?? 0}%`} sub={`accuracy · ${q?.attempted ?? 0}/${q?.totalQuizzes ?? 0} taken · ${q?.correct ?? 0} correct`} rating={q?.rating} />
        <Skill emoji="💻" title="Exercises" color={TH.fg('#0E7490')} pct={e?.passRate ?? 0} main={`${e?.passRate ?? 0}%`} sub={`pass rate · ${e?.passed ?? 0}/${e?.totalExercises ?? 0} passed`} rating={e?.rating} />
        </>}

        {progressTab === 'improve' && (
        <View style={s.card}>
          <Text style={s.cardTitle}>🎯 What to do next</Text>
          <Text style={s.cardSub}>Small steps that raise your score the fastest</Text>
          {derived.steps.length === 0 ? (
            <View style={s.caughtUp}><Text style={s.caughtUpText}>🎉 Nothing pending — you're all caught up! Explore a new course next.</Text></View>
          ) : derived.steps.map((st, i) => {
            const t = STEP_STYLE[st.kind];
            return (
              <TouchableOpacity key={i} style={s.step} activeOpacity={0.8} onPress={() => openLesson(st.courseId, st.lessonId)}>
                <View style={[s.stepIcon, { backgroundColor: `${t.c}22` }]}><Text style={{ fontSize: 18 }}>{t.e}</Text></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.stepText}>{st.text}</Text>
                  <Text style={s.stepSub}>{st.sub}</Text>
                </View>
                <Text style={s.arrow}>→</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        )}

        {progressTab === 'detail' && (
        <View style={s.card}>
          <Text style={s.cardTitle}>🏅 Mastery overview</Text>
          <Text style={s.cardSub}>Across all {allLessons} lessons in your courses</Text>
          <Stacked counts={derived.totals} h={16} />
          <View style={s.levelGrid}>
            {LEVEL_KEYS.map((k) => (
              <View key={k} style={s.levelBox}>
                <View style={s.row6}><View style={[s.dot, { backgroundColor: LEVELS[k].color }]} /><Text style={s.levelLabel}>{LEVELS[k].label}</Text></View>
                <Text style={s.levelNum}>{derived.totals[k]}</Text>
              </View>
            ))}
          </View>
          <Text style={s.foot}>Mastered = video watched, quiz 80%+ and exercises passed.</Text>
        </View>
        )}

        {progressTab === 'detail' && (
        <View style={s.card}>
          <Text style={[s.cardTitle, { marginBottom: 14 }]}>📚 Course mastery</Text>
          {data.courses.length === 0 ? (
            <View style={s.empty}>
              <Text style={{ fontSize: 36 }}>📚</Text>
              <Text style={s.emptyTitle}>No courses yet</Text>
              <Text style={s.muted}>Enrol in a course to see your progress here.</Text>
            </View>
          ) : data.courses.map((c) => (
            <CourseRow
              key={c.id} c={c} pc={derived.perCourse[c.id]} open={open === c.id}
              onToggle={() => setOpen(open === c.id ? null : c.id)}
              onLesson={(lessonId) => openLesson(c.id, lessonId)}
            />
          ))}
        </View>
        )}

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function CourseRow({ c, pc, open, onToggle, onLesson }: {
  c: Course; pc: Record<Level, number>; open: boolean; onToggle: () => void; onLesson: (lessonId: string) => void;
}) {
  const TH = useAppTheme();
  const s = useThemedStyles(makeStyles);
  const status = c.progressPercent >= 100 ? { l: 'Completed', c: '#16A34A' } : c.progressPercent > 0 ? { l: 'In progress', c: '#7C3AED' } : { l: 'Not started', c: '#6B7285' };
  return (
    <View style={[s.course, open && s.courseOpen]}>
      <TouchableOpacity onPress={onToggle} activeOpacity={0.8} style={s.courseHead}>
        <View style={s.courseTop}>
          <View style={s.courseIcon}><Text style={{ fontSize: 24 }}>{courseEmoji(c.title)}</Text></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.courseTitle}>{c.title}</Text>
            <Text style={s.courseMeta}><Text style={{ color: TH.fg(status.c), fontWeight: '700' }}>{status.l}</Text> · {c.lessonsCompleted}/{c.totalLessons} lessons</Text>
          </View>
          <Ring pct={c.progressPercent} size={52} stroke={5} from="#7A3BFF" to="#0891B2">
            <Text style={s.courseRingText}>{c.progressPercent}%</Text>
          </Ring>
          <Text style={[s.chevron, open && { transform: [{ rotate: '180deg' }] }]}>⌄</Text>
        </View>
        <Stacked counts={pc} h={10} />
        <View style={s.courseStats}>
          <Text style={s.courseStat}>📝 Quiz {c.quiz.attempted ? `${c.quiz.accuracy ?? 0}%` : 'not taken yet'}</Text>
          <Text style={s.courseStat}>💻 Exercises {c.exercise.passed}/{c.exercise.total}</Text>
          <Text style={[s.courseStat, { color: TH.fg('#15803D') }]}>{pc.mastered} mastered</Text>
        </View>
      </TouchableOpacity>

      {open && (
        <View style={s.lessons}>
          {(c.modules || []).map((m) => (
            <View key={m.id} style={{ marginBottom: 12 }}>
              <Text style={s.moduleTitle}>{m.title}</Text>
              {(m.lessons || []).map((l) => {
                const lv = LEVELS[levelOf(l)];
                return (
                  <TouchableOpacity key={l.id} style={s.lesson} activeOpacity={0.8} onPress={() => onLesson(l.id)}>
                    <View style={s.lessonTop}>
                      <Text style={s.lessonTitle}>
                        {l.title}{(l.achievements || []).map((a) => ` ${medalIcon(a.badgeType)}`).join('')}
                      </Text>
                      <View style={[s.pill, { backgroundColor: `${lv.color}22` }]}>
                        <Text style={[s.pillText, { color: TH.fg(lv.color === '#475569' ? '#6B7285' : lv.color) }]}>{lv.label}</Text>
                      </View>
                    </View>
                    {/* Clear status chips: what's done, what's next (no bare "—") */}
                    <View style={s.cells}>
                      {l.completed
                        ? <StatusChip tone="done" text="✓ Video watched" />
                        : <StatusChip tone="todo" text="▶ Video not watched yet" />}
                      {l.quiz.total === 0 ? <StatusChip tone="none" text="No quiz here" />
                        : !l.quiz.attempted ? <StatusChip tone="todo" text="📝 Quiz not taken yet" />
                        : (l.quiz.accuracy ?? 0) >= 80 ? <StatusChip tone="done" text={`✓ Quiz ${l.quiz.accuracy ?? 0}%`} />
                        : <StatusChip tone="warn" text={`📝 Quiz ${l.quiz.accuracy ?? 0}% · try for 80%`} />}
                      {l.exercise.total === 0 ? <StatusChip tone="none" text="No exercise here" />
                        : l.exercise.passed >= l.exercise.total ? <StatusChip tone="done" text={`✓ Exercises ${l.exercise.passed}/${l.exercise.total} solved`} />
                        : l.exercise.attempted > 0 ? <StatusChip tone="warn" text={`💻 Exercises ${l.exercise.passed}/${l.exercise.total} solved`} />
                        : <StatusChip tone="todo" text={`💻 Exercises 0/${l.exercise.total} — not started`} />}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** SVG id-safe unique id (useId gives ":r1:"). */
const useSvgId = (prefix: string) => `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

/** Card background gradient (top-left → bottom-right), like the website's bg-gradient-to-br. */
function GradientBg({ from, via, to }: { from: string; via: string; to: string }) {
  const id = useSvgId('bg');
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={from} /><Stop offset="0.5" stopColor={via} /><Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

function Ring({ pct, size, stroke, from, to, children }: { pct: number; size: number; stroke: number; from: string; to: string; children: ReactNode }) {
  const TH = useAppTheme();
  const s = useThemedStyles(makeStyles);
  const id = useSvgId('ring');
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, pct || 0));
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={from} /><Stop offset="1" stopColor={to} /></LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={TH.bg('#ECE8F5')} strokeWidth={stroke} />
        {value > 0 && (
          <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${c} ${c}`} strokeDashoffset={c - (value / 100) * c} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        )}
      </Svg>
      <View style={[StyleSheet.absoluteFill, s.ringCenter]}>{children}</View>
    </View>
  );
}

function Stars({ value, size }: { value: number; size: number }) {
  const TH = useAppTheme();
  return (
    <Text style={{ fontSize: size }}>
      {[1, 2, 3, 4, 5].map((i) => <Text key={i} style={{ color: i <= Math.round(value || 0) ? '#F59E0B' : TH.fg('rgba(30,34,51,0.15)') }}>★</Text>)}
    </Text>
  );
}

function Chip({ text, color, ink }: { text: string; color: string; ink: string }) {
  const s = useThemedStyles(makeStyles);
  return <View style={[s.chip, { backgroundColor: `${color}26`, borderColor: `${color}4d` }]}><Text style={[s.chipText, { color: ink }]}>{text}</Text></View>;
}

function Mini({ v, l, c }: { v: ReactNode; l: string; c: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={[s.mini, { borderColor: `${c}40`, backgroundColor: `${c}12` }]}>
      <Text style={s.miniValue}>{v}</Text>
      <Text style={s.miniLabel} numberOfLines={1}>{l}</Text>
    </View>
  );
}

function Skill({ emoji, title, color, pct, main, sub, rating }: { emoji: string; title: string; color: string; pct: number; main: string; sub: string; rating?: number }) {
  const s = useThemedStyles(makeStyles);
  const tag = pct >= 80 ? 'Strong' : pct >= 50 ? 'Good' : pct > 0 ? 'Needs practice' : 'Not started';
  return (
    <View style={[s.skill, { borderColor: `${color}35` }]}>
      <Ring pct={pct} size={72} stroke={7} from={color} to={color}><Text style={{ fontSize: 24 }}>{emoji}</Text></Ring>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={s.row6}>
          <Text style={s.skillTitle}>{title}</Text>
          <View style={[s.tag, { backgroundColor: `${color}22` }]}><Text style={[s.tagText, { color }]}>{tag}</Text></View>
        </View>
        <Text style={[s.skillMain, { color }]}>{main}</Text>
        <Text style={s.skillSub}>{sub}</Text>
        {rating != null && <Stars value={rating} size={12} />}
      </View>
    </View>
  );
}

function Stacked({ counts, h }: { counts: Record<Level, number>; h: number }) {
  const s = useThemedStyles(makeStyles);
  const total = LEVEL_KEYS.reduce((a, k) => a + counts[k], 0) || 1;
  return (
    <View style={[s.stacked, { height: h }]}>
      {LEVEL_KEYS.map((k) => counts[k] > 0 && (
        <View key={k} style={{ width: `${(counts[k] / total) * 100}%`, backgroundColor: LEVELS[k].color }} />
      ))}
    </View>
  );
}

/** One status chip on a lesson row: done (green), needs work (amber), to do (grey), not part of this lesson (faint). */
const CHIP_TONES = {
  done: { bg: '#E8F8EE', fg: '#15803D', border: '#BFEBD0' },
  warn: { bg: '#FFF4E0', fg: '#B45309', border: '#FCDDA7' },
  todo: { bg: '#F1F2F7', fg: '#3F4659', border: '#E1E4EC' },
  none: { bg: 'transparent', fg: '#8A90A2', border: '#E1E4EC' },
} as const;
function StatusChip({ tone, text }: { tone: keyof typeof CHIP_TONES; text: string }) {
  const s = useThemedStyles(makeStyles);
  const TH = useAppTheme();
  const c = CHIP_TONES[tone];
  return (
    <View style={[s.statusChip, TH.isDark && tone !== 'none'
      // dark: a faint tint of the chip's own colour, so done / needs work / to do stay easy to tell apart
      ? { backgroundColor: `${c.fg}2e`, borderColor: `${c.fg}66` }
      : { backgroundColor: TH.bg(c.bg), borderColor: TH.line(c.border) }, tone === 'none' && s.statusChipNone]}>
      <Text style={[s.statusChipText, { color: TH.fg(c.fg) }]}>{text}</Text>
    </View>
  );
}

const CARD_BG = '#FFFFFF';
const makeStyles = (t: Theme) => {
  const Colors = t.colors;
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: 16, paddingTop: 4, gap: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 40 },
  muted: { color: t.fg('#6B7285'), fontSize: 14, textAlign: 'center' },
  retry: { color: t.fg('#6D28D9'), fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },
  row6: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },

  // Header (website PageHeader)
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, marginBottom: 12, padding: 12,
    borderRadius: 18, borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.12)'), backgroundColor: t.bg(CARD_BG),
  },
  backBtn: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg('rgba(15,23,42,0.072)') },
  backText: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '700' },
  headerIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg('rgba(139,92,246,0.18)') },
  headerTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  headerSub: { color: t.fg('#6B7285'), fontSize: 12.5, marginTop: 1 },

  // 1. Hero
  hero: {
    overflow: 'hidden', borderRadius: 24, borderWidth: 1, borderColor: t.line('#E4DCFF'),
    padding: 20, gap: 4, backgroundColor: t.bg('#FFFFFF'),
  },
  heroGlow: { position: 'absolute', right: -64, top: -64, width: 256, height: 256, borderRadius: 128, backgroundColor: t.bg('rgba(122,59,255,0.06)') },
  ringCenter: { alignItems: 'center', justifyContent: 'center' },
  heroScore: { color: t.fg('#1E2233'), fontSize: 36, fontWeight: '900' },
  heroScorePct: { color: t.fg('#5C6478'), fontSize: 18, fontWeight: '800' },
  heroScoreLabel: { color: t.fg('#6B7285'), fontSize: 12, fontWeight: '600' },
  overline: { marginTop: 14, color: t.fg('#6D28D9'), fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  heroTitle: { color: t.fg('#1E2233'), fontSize: 26, fontWeight: '900' },
  ratingText: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '800' },
  heroHint: { marginTop: 6, color: t.fg('#3F4659'), fontSize: 14.5 },
  formula: { marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  formulaOp: { color: t.fg('#5C6478'), fontSize: 13, fontWeight: '800' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 13, fontWeight: '800' },
  info: { marginTop: 8, color: t.fg('#5C6478'), fontSize: 13, lineHeight: 18 },
  miniRow: { marginTop: 14, flexDirection: 'row', gap: 10 },
  mini: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 10, alignItems: 'center' },
  miniValue: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800' },
  miniLabel: { color: t.fg('#6B7285'), fontSize: 12 },

  // 2. Skills
  skill: { flexDirection: 'row', alignItems: 'center', gap: 16, borderWidth: 1, borderRadius: 18, padding: 16, backgroundColor: t.bg(CARD_BG) },
  skillTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '800' },
  tag: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 11.5, fontWeight: '800' },
  skillMain: { fontSize: 24, fontWeight: '800' },
  skillSub: { color: t.fg('#5C6478'), fontSize: 13 },

  // Cards
  card: { borderRadius: 18, borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.12)'), backgroundColor: t.bg(CARD_BG), padding: 18 },
  cardTitle: { color: t.fg('#1E2233'), fontSize: 18, fontWeight: '800', marginBottom: 2 },
  cardSub: { color: t.fg('#6B7285'), fontSize: 13, marginBottom: 14 },

  // 3. Next steps
  step: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 8, borderRadius: 12,
    borderWidth: 1, borderColor: t.line('#E6E8F0'), backgroundColor: t.bg('#FFFFFF'),
  },
  stepIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '800' },
  stepSub: { color: t.fg('#6B7285'), fontSize: 12, marginTop: 1 },
  arrow: { color: t.fg('#5C6478'), fontSize: 16 },
  caughtUp: { borderRadius: 12, backgroundColor: t.bg('rgba(16,185,129,0.1)'), padding: 16 },
  caughtUpText: { color: t.fg('#15803D'), fontSize: 14, textAlign: 'center' },

  // 4. Mastery overview
  stacked: { flexDirection: 'row', width: '100%', overflow: 'hidden', borderRadius: 999, backgroundColor: t.bg('rgba(15,23,42,0.072)') },
  levelGrid: { marginTop: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  levelBox: {
    width: '48%', flexGrow: 1, borderRadius: 12, borderWidth: 1, borderColor: t.line('rgba(15,23,42,0.084)'),
    backgroundColor: t.bg('rgba(15,23,42,0.024)'), padding: 12,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  levelLabel: { color: t.fg('#3F4659'), fontSize: 13, fontWeight: '700' },
  levelNum: { color: t.fg('#1E2233'), fontSize: 24, fontWeight: '800', marginTop: 4 },
  foot: { marginTop: 12, color: t.fg('#5C6478'), fontSize: 12, lineHeight: 18 },

  // 5. Course mastery
  empty: { alignItems: 'center', paddingVertical: 24, gap: 6 },
  emptyTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '800' },
  course: { overflow: 'hidden', borderRadius: 18, borderWidth: 1, borderColor: t.line('#E6E8F0'), backgroundColor: t.bg('#FFFFFF'), marginBottom: 12 },
  courseOpen: { borderColor: t.line('rgba(167,139,250,0.3)'), backgroundColor: t.bg('rgba(139,92,246,0.04)') },
  courseHead: { padding: 14, gap: 10 },
  courseTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  courseIcon: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg('rgba(139,92,246,0.15)') },
  courseTitle: { color: t.fg('#1E2233'), fontSize: 15, fontWeight: '800' },
  courseMeta: { color: t.fg('#5C6478'), fontSize: 13, marginTop: 1 },
  courseRingText: { color: t.fg('#1E2233'), fontSize: 13, fontWeight: '800' },
  chevron: { color: t.fg('#6B7285'), fontSize: 20, marginTop: -8 },
  courseStats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2 },
  courseStat: { color: t.fg('#6B7285'), fontSize: 12 },
  lessons: { borderTopWidth: 1, borderTopColor: t.line('rgba(15,23,42,0.072)'), padding: 12 },
  moduleTitle: { color: t.fg('#6D28D9'), fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6, paddingHorizontal: 4 },
  lesson: {
    borderRadius: 14, backgroundColor: t.bg('#F7F8FB'), borderWidth: 1, borderColor: t.line('#ECEEF4'),
    paddingHorizontal: 12, paddingVertical: 11, marginBottom: 8, gap: 8,
  },
  lessonTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lessonTitle: { flex: 1, color: t.fg('#1E2233'), fontSize: 15, fontWeight: '700' },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
  pillText: { fontSize: 12, fontWeight: '800' },
  cells: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  statusChip: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 4, maxWidth: '100%' },
  statusChipNone: { borderStyle: 'dashed' },
  statusChipText: { fontSize: 12.5, fontWeight: '800' },
});
};
