import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { CheeseIcon, ClockIcon } from '@/components/FigmaIcons';
import { BlinkingCursor, Confetti, PeekCard, StatTile, HeaderChip } from '@/components/GameParts';
import { pageHeaderOptions } from '@/components/PageHeader';
import { PressBtn } from '@/components/PressBtn';
import { Button, CheckMark, FooterBar } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fetchTopRat, getBest, recordScore, type TopRat } from '@/lib/games';
import { useSplitStore } from '@/store/useSplitStore';
import { errorHaptic, lightHaptic, selectionHaptic, successHaptic } from '@/utils/haptics';
import { useMyName } from '@/utils/sortPeople';
import { LEVEL_COUNT, PASS_MARK, PER_LEVEL, hasNegatives, levelInfo, makeSet, type Problem } from '@/utils/mathLevels';

// The level path: five to a row, snaking back and forth, dotted between.
const PER_ROW = 5;
const DOT = 48;
const SLOT = DOT + 10;
const ROW_GAP = 26;
const KEY_HEIGHT = 56;
// The track over a set: the bubbles on it, and the cheese at its end.
const RACER = 32;
const TRACK_CHEESE = 30;
// How long a right answer shows green, and a wrong one shows the right answer, before the next problem.
const RIGHT_MS = 250;
const WRONG_MS = 1100;

type Phase = 'pick' | 'play' | 'done';

/** Whole seconds since `from`. */
const secondsSince = (from: number) => Math.floor((Date.now() - from) / 1000);

/**
 * Rat math, behind Home's cheese: Kumon-style sets of ten over 100 levels. The levels are one path, the cheese on
 * the one you're up to; tap any level to see what it is, and play any you've reached. Answers go in on the keypad
 * (each is checked once it has as many digits as the right one), and `PASS_MARK` right unlocks the next level.
 * While you play, a track shows how far you are from the top one of your own rats. Lavender while you play, yellow when you win. Your score on the leaderboard is the highest level you've passed.
 */
export default function MathGameScreen() {
  const [best, setBest] = useState(0);
  const [topRat, setTopRat] = useState<TopRat | null>(null);
  const [level, setLevel] = useState(1);
  const [phase, setPhase] = useState<Phase>('pick');
  const [set, setSet] = useState<Problem[]>([]);
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState('');
  const [results, setResults] = useState<boolean[]>([]);
  const [showing, setShowing] = useState<'right' | 'wrong' | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    void getBest('math').then((b) => { setBest(b); setLevel(Math.min(b + 1, LEVEL_COUNT)); });
    // Without a connection the track is just you and the cheese.
    fetchTopRat('math').then(setTopRat).catch(() => {});
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, []);

  // The clock, while a set is being played.
  useEffect(() => {
    if (phase !== 'play') return;
    const tick = setInterval(() => setSeconds(secondsSince(startedAt)), 250);
    return () => {
      clearInterval(tick);
      // Closed with an answer still showing: it mustn't move the set on after that.
      if (timer.current) clearTimeout(timer.current);
    };
  }, [phase, startedAt]);

  const start = (n: number) => {
    selectionHaptic();
    setLevel(n);
    setSet(makeSet(n));
    setIndex(0);
    setTyped('');
    setResults([]);
    setShowing(null);
    setStartedAt(Date.now());
    setSeconds(0);
    setPhase('play');
  };

  // Out of a level, back to the path.
  const leave = () => { selectionHaptic(); setPhase('pick'); };

  const finish = (all: boolean[]) => {
    setSeconds(secondsSince(startedAt));
    setPhase('done');
    if (all.filter(Boolean).length >= PASS_MARK) {
      successHaptic();
      if (level > best) { setBest(level); void recordScore('math', level); }
    }
  };

  const check = (value: string) => {
    const right = Number(value) === set[index].answer;
    if (right) successHaptic(); else errorHaptic();
    setShowing(right ? 'right' : 'wrong');
    const all = [...results, right];
    setResults(all);
    timer.current = setTimeout(() => {
      setShowing(null);
      setTyped('');
      if (index + 1 >= set.length) finish(all);
      else setIndex(index + 1);
    }, right ? RIGHT_MS : WRONG_MS);
  };

  const press = (key: string) => {
    if (showing) return;
    lightHaptic();
    if (key === 'del') { setTyped((t) => t.slice(0, -1)); return; }
    if (key === '−') { setTyped((t) => (t.startsWith('-') ? t.slice(1) : `-${t}`)); return; }
    const next = typed + key;
    setTyped(next);
    // Checked as soon as it has as many digits as the right answer (a minus goes first, like writing it).
    const digits = (t: string) => t.replace('-', '').length;
    if (digits(next) >= digits(String(set[index].answer))) check(next);
  };

  const unlocked = Math.min(best + 1, LEVEL_COUNT);
  const right = results.filter(Boolean).length;
  const passed = right >= PASS_MARK;
  const last = level >= LEVEL_COUNT;
  const nextLevel = Math.min(level + 1, LEVEL_COUNT);
  const locked = level > unlocked;
  const minus = (n: number | string) => String(n).replace('-', '−');

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={pageHeaderOptions({
        title: phase === 'play' ? `Level ${level}` : 'Rat math', headerTransparent: false, headerStyle: { backgroundColor: C.bg },
        headerRight: phase === 'play' ? () => <HeaderChip label={`${seconds}s`} icon={<ClockIcon size={16} color={C.text} />} /> : undefined,
        headerClose: phase === 'play' ? leave : undefined,
      })} />

      {phase === 'pick' && (
        <>
          {/* The level you've tapped: what it is, over the path. */}
          <View style={s.pickTop}>
            <View style={s.levelCard}>
              <Text style={s.kicker}>Level {level}</Text>
              <Text style={s.levelName} numberOfLines={1} adjustsFontSizeToFit>{levelInfo(level).name}</Text>
              <Text style={s.levelHint}>
                {locked ? `Pass level ${unlocked} to get closer` : `Get ${PASS_MARK} of ${PER_LEVEL} right to pass`}
              </Text>
            </View>
          </View>
          <ScrollView ref={scroll} contentContainerStyle={s.pathWrap} showsVerticalScrollIndicator={false}
            onContentSizeChange={() => {
              // Opens on the row with the cheese.
              const row = Math.floor((unlocked - 1) / PER_ROW);
              scroll.current?.scrollTo({ y: Math.max(0, row * (SLOT + ROW_GAP) - SLOT), animated: false });
            }}>
            <LevelPath best={best} unlocked={unlocked} chosen={level} onChoose={(n) => { selectionHaptic(); setLevel(n); }} />
          </ScrollView>
          <FooterBar>
            <Button variant="primary" label={locked ? 'Locked' : `Play level ${level}`} disabled={locked} onPress={() => start(level)} />
          </FooterBar>
        </>
      )}

      {phase === 'play' && set[index] && (
        <View style={s.play}>
          {/* A new level moves you on with every right answer; one you've passed before can't. */}
          <RaceTrack mine={level > best ? best + right / PER_LEVEL : best} topRat={topRat} />

          <View style={s.problemCard}>
            <View style={s.progress}>
              {set.map((_, i) => (
                <View key={i} style={[s.step,
                  i < results.length && (results[i] ? s.stepRight : s.stepWrong),
                  i === index && results.length === index && s.stepNow]} />
              ))}
            </View>
            <View style={s.problemInner}>
              <Text style={s.problem} adjustsFontSizeToFit numberOfLines={2}>{set[index].text}</Text>
              <View style={[s.answer, showing === 'right' && s.answerRight, showing === 'wrong' && s.answerWrong]}>
                <Text style={s.answerText}>{minus(typed)}</Text>
                {!showing && <BlinkingCursor />}
              </View>
              <Text style={s.correction}>{showing === 'wrong' ? `It’s ${minus(set[index].answer)}` : ' '}</Text>
            </View>
          </View>

          <View style={s.keypad}>
            {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], hasNegatives(set) ? ['−', '0', 'del'] : ['0', 'del']].map((row, r) => (
              <View key={r} style={s.keyRow}>
                {row.map((key) => (
                  <PressBtn key={key} activeOpacity={1} onPress={() => press(key)} accessibilityLabel={key === 'del' ? 'Delete' : key}
                    style={({ pressed }: { pressed: boolean }) => [s.key, row.length === 2 && key === '0' && s.wideKey, pressed && s.keyPressed]}>
                    <Text style={key === 'del' ? s.keyWord : s.keyText}>{key === 'del' ? 'Delete' : key}</Text>
                  </PressBtn>
                ))}
              </View>
            ))}
          </View>
        </View>
      )}

      {phase === 'done' && (
        <>
          <View style={s.result}>
            {passed && <Confetti />}
            <PeekCard bg={passed ? C.yellow : C.purpleBg} cardStyle={s.resultCard}>
              <Text style={s.kicker}>Level {level}</Text>
              <Text style={s.resultTitle} numberOfLines={1} adjustsFontSizeToFit>{passed ? (last ? 'You beat it!' : 'Passed!') : 'Not yet'}</Text>
              <View style={s.tiles}>
                <StatTile bg={passed ? C.yellowSoft : C.purpleSoft} value={`${right}/${PER_LEVEL}`} label="right" />
                <StatTile bg={passed ? C.yellowSoft : C.purpleSoft} value={`${seconds}s`} label="your time" />
              </View>
            </PeekCard>
            {!(passed && last) ? (
              <View style={s.upNext}>
                <View style={s.upNextDot}><Text style={s.dotText}>{passed ? nextLevel : level}</Text></View>
                <View style={s.upNextText}>
                  <Text style={s.upNextLabel}>{passed ? 'Up next' : `${PASS_MARK} right to pass. Try again`}</Text>
                  <Text style={s.upNextName} numberOfLines={1}>{levelInfo(passed ? nextLevel : level).name}</Text>
                </View>
              </View>
            ) : (
              <Text style={s.allDone}>All {LEVEL_COUNT} levels. You’re the big cheese.</Text>
            )}
          </View>
          <FooterBar row>
            <Button variant="secondary" label="Levels" onPress={() => { selectionHaptic(); setLevel(passed ? nextLevel : level); setPhase('pick'); }} />
            <Button variant="primary" label={passed ? (last ? 'Play again' : 'Next level') : 'Try again'} onPress={() => start(passed ? nextLevel : level)} />
          </FooterBar>
        </>
      )}
    </SafeAreaView>
  );
}

/**
 * You and the top one of your own rats on one track, by levels passed, so you can see when you'll go past them. It
 * runs to the next ten levels beyond you both (the cheese), as over all hundred you'd barely move.
 */
function RaceTrack({ mine, topRat }: { mine: number; topRat: TopRat | null }) {
  const myName = useMyName();
  const nickname = useSplitStore((st) => st.friends.find((f) => !!topRat && f.userId === topRat.userId)?.nickname);
  const theirs = topRat?.score ?? 0;
  const end = Math.min(LEVEL_COUNT, (Math.floor(Math.max(mine, theirs) / 10) + 1) * 10);
  const at = (n: number) => `${Math.min(100, (n / end) * 100)}%` as const;
  const name = nickname || topRat?.name;
  return (
    <View>
      <View style={s.track}>
        <View style={s.trackLine} />
        {/* Inset by half a bubble, so one at either end stays on the line. */}
        <View style={s.trackRun}>
          <View style={[s.trackDone, { right: `${100 - Math.min(100, (mine / end) * 100)}%` }]} />
          {topRat && (
            <View style={[s.racer, { left: at(theirs) }]}>
              <View style={theirs > mine && s.racerAhead}><Avatar name={topRat.name} index={1} photoUri={topRat.photoUrl} size={RACER} /></View>
            </View>
          )}
          <View style={[s.racer, { left: at(mine) }]}><Avatar name={myName || 'You'} index={0} size={RACER} /></View>
        </View>
        <View style={s.trackCheese}><CheeseIcon size={TRACK_CHEESE} filled fillColor={C.yellow} color={C.text} /></View>
      </View>
      {topRat && (
        <Text style={s.trackNote} numberOfLines={1}>
          {theirs > mine ? `Top rat: ${name}, level ${theirs}` : theirs === mine ? `You’re level with ${name}, on ${theirs}` : `You’re ahead of ${name}, level ${theirs}`}
        </Text>
      )}
    </View>
  );
}

/**
 * Every level on one path, five to a row, snaking back and forth with dots between: passed levels yellow with a tick,
 * the one you've tapped black, the rest beige. The cheese sits on the level you're up to.
 */
function LevelPath({ best, unlocked, chosen, onChoose }: {
  best: number; unlocked: number; chosen: number; onChoose: (n: number) => void;
}) {
  const rows = Array.from({ length: Math.ceil(LEVEL_COUNT / PER_ROW) }, (_, r) =>
    Array.from({ length: PER_ROW }, (_, i) => r * PER_ROW + i + 1).filter((n) => n <= LEVEL_COUNT));
  return (
    <View>
      {rows.map((row, r) => (
        <View key={r}>
          {r > 0 && <View style={[s.turn, r % 2 === 1 ? s.turnRight : s.turnLeft]}><Dots vertical /></View>}
          <View style={[s.pathRow, r % 2 === 1 && s.pathRowBack]}>
            {row.map((n, i) => (
              <View key={n} style={[s.pathCell, i > 0 && s.pathCellGrow, r % 2 === 1 && s.pathCellBack]}>
                {i > 0 && <Dots />}
                <LevelDot n={n} done={n <= best} here={n === unlocked} chosen={n === chosen} open={n <= unlocked} onPress={() => onChoose(n)} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function LevelDot({ n, done, here, chosen, open, onPress }: {
  n: number; done: boolean; here: boolean; chosen: boolean; open: boolean; onPress: () => void;
}) {
  return (
    <PressBtn activeOpacity={0.7} onPress={onPress} style={s.slot} accessibilityLabel={`Level ${n}`}>
      {chosen && <View style={s.ring} />}
      <View style={[s.dot, done && s.dotDone, chosen && s.dotChosen]}>
        {done && !chosen ? <CheckMark size="medium" /> : <Text style={[s.dotText, chosen && s.dotTextChosen, !open && !chosen && s.dotTextLocked]}>{n}</Text>}
      </View>
      {here && <View style={s.cheese} pointerEvents="none"><CheeseIcon size={30} filled fillColor={C.yellow} color={C.text} /></View>}
    </PressBtn>
  );
}

// The dotted line between two levels: across a row, or down at its end.
function Dots({ vertical }: { vertical?: boolean }) {
  return (
    <View style={vertical ? s.dotsDown : s.dotsAcross}>
      {[0, 1, 2].map((i) => <View key={i} style={s.pathDot} />)}
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  kicker: { ...Type.caption, color: C.text },

  pickTop: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, paddingBottom: Spacing.md },
  levelCard: { backgroundColor: C.purpleBg, borderRadius: Radius.xl, padding: Spacing.xl },
  levelName: { ...Type.h1, color: C.text },
  levelHint: { ...Type.caption, color: C.text },

  pathWrap: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.xl, paddingBottom: Spacing.xl },
  pathRow: { flexDirection: 'row' },
  pathRowBack: { flexDirection: 'row-reverse' },
  // The first level in a row is just its dot; each after it takes an equal share — the dots, then the level.
  pathCell: { flexDirection: 'row', alignItems: 'center' },
  pathCellGrow: { flex: 1 },
  pathCellBack: { flexDirection: 'row-reverse' },
  turn: { height: ROW_GAP, width: SLOT, alignItems: 'center', justifyContent: 'center' },
  turnRight: { alignSelf: 'flex-end' },
  turnLeft: { alignSelf: 'flex-start' },
  dotsAcross: { flex: 1, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' },
  dotsDown: { height: ROW_GAP, justifyContent: 'space-evenly', alignItems: 'center' },
  pathDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: C.textDim },
  slot: { width: SLOT, height: SLOT, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: SLOT, height: SLOT, borderRadius: SLOT / 2, borderWidth: 2, borderColor: C.purpleBg },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: C.yellow },
  dotChosen: { backgroundColor: C.text },
  dotText: { ...Type.cardTitle, color: C.text },
  dotTextChosen: { color: C.white },
  dotTextLocked: { color: C.textDim },
  cheese: { position: 'absolute', top: -20 },

  play: { flex: 1, paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm },
  progress: { flexDirection: 'row', gap: Spacing.xs },
  step: { flex: 1, height: 7, borderRadius: Radius.pill, backgroundColor: C.purpleSoft },
  stepNow: { backgroundColor: C.text },
  stepRight: { backgroundColor: C.yellow },
  stepWrong: { backgroundColor: C.error },
  track: { height: RACER, justifyContent: 'center' },
  trackLine: { position: 'absolute', left: 0, right: TRACK_CHEESE + Spacing.xs, height: 8, borderRadius: Radius.pill, backgroundColor: C.card },
  trackRun: { position: 'absolute', left: RACER / 2, right: TRACK_CHEESE + Spacing.xs + RACER / 2, top: 0, bottom: 0, justifyContent: 'center' },
  // Runs back past the inset to the line's own start.
  trackDone: { position: 'absolute', height: 8, left: -RACER / 2, borderTopLeftRadius: Radius.pill, borderBottomLeftRadius: Radius.pill, backgroundColor: C.text },
  racer: { position: 'absolute', top: 0, marginLeft: -RACER / 2, borderRadius: RACER / 2, backgroundColor: C.bg },
  // Still to be passed.
  racerAhead: { opacity: 0.5 },
  trackCheese: { position: 'absolute', right: 0 },
  trackNote: { ...Type.caption, color: C.textSub, marginTop: Spacing.xs },
  // Takes all the room between the track and the keypad.
  problemCard: { flex: 1, marginVertical: Spacing.md, borderRadius: Radius.xl, padding: Spacing.xl, backgroundColor: C.purpleBg },
  problemInner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  problem: { ...Type.hero, color: C.text, textAlign: 'center' },
  answer: { flexDirection: 'row', minWidth: 110, height: 60, paddingHorizontal: Spacing.lg, borderRadius: Radius.lg, borderWidth: 2, borderColor: C.text, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  answerRight: { backgroundColor: C.successSoft, borderColor: C.success },
  answerWrong: { backgroundColor: C.errorSoft, borderColor: C.errorPressed },
  answerText: { ...Type.h1, color: C.text },
  correction: { ...Type.pillLabel, color: C.errorText, marginTop: -Spacing.xs },

  keypad: { gap: Spacing.sm, paddingBottom: Spacing.md },
  keyRow: { flexDirection: 'row', gap: Spacing.sm },
  // A key stands on a darker edge, and sinks onto it when pressed.
  key: { flex: 1, height: KEY_HEIGHT, borderRadius: Radius.md, backgroundColor: C.card, borderBottomWidth: 3, borderBottomColor: C.border, alignItems: 'center', justifyContent: 'center' },
  wideKey: { flex: 2 },
  keyPressed: { backgroundColor: C.yellow, borderBottomWidth: 0, marginTop: 3, height: KEY_HEIGHT - 3 },
  keyText: { ...Type.h2, color: C.text },
  keyWord: { ...Type.pillLabel, color: C.text },

  result: { flex: 1, justifyContent: 'center', paddingHorizontal: Spacing.screen, gap: Spacing.xl },
  resultCard: { alignItems: 'center', gap: Spacing.xs },
  resultTitle: { ...Type.hero, color: C.text },
  tiles: { flexDirection: 'row', gap: Spacing.md, alignSelf: 'stretch', marginTop: Spacing.sm },
  upNext: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  upNextDot: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  upNextText: { flex: 1 },
  upNextLabel: { ...Type.caption, color: C.textSub },
  upNextName: { ...Type.h3, color: C.text },
  allDone: { ...Type.labelMedium, color: C.text, textAlign: 'center' },
});
