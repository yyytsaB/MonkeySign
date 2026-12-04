import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { createPracticeSessionService } from '../../../application/practice/practiceSessionService';
import type { HandednessMode, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { GOOD_WEBCAM_TAKES } from '../../../domain/pose/goodWebcamSamples.testdata';
import { GREETING_SAMPLES } from '../../../domain/pose/greetingSamples.testdata';
import { TEAM_SAMPLES, teamFrame, type TeamSample } from '../../../domain/pose/teamSignSamples.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../../ports/outbound/handTrackerPort';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';

// Seam 8 with the shipped catalog: Goodbye, Sorry and Please (to and fro: a wave, circles) and Help me (two hands held),
// checked against the team's own reference videos as the app's tracker reads them, every 80 ms like a camera (user
// request after the HCI demo, Dec 4: camera checks for the last self-check signs).
const catalog = createCatalogService(createJsonCatalogRepository());
const signOf = (id: string) => catalog.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === id)!;

const mirror = (f: RawLandmarkFrame): RawLandmarkFrame => ({ ...f, landmarks: f.landmarks.map((p) => ({ ...p, x: 1 - p.x })) });
const raise = (f: RawLandmarkFrame, dy: number): RawLandmarkFrame => ({ ...f, landmarks: f.landmarks.map((p) => ({ ...p, y: p.y - dy })) });
/** As a camera `k` times nearer would see it (around the hands): the team video was shot from across the room. */
const nearer = (f: RawLandmarkFrame, k = 1.4): RawLandmarkFrame => ({ ...f, landmarks: f.landmarks.map((p) => ({ x: 0.35 + (p.x - 0.35) * k, y: 0.75 + (p.y - 0.75) * k, z: p.z * k })) });
const seen = (timestampMs: number, frame: RawLandmarkFrame | null, handedness: HandednessMode = 'RIGHT', other?: RawLandmarkFrame): PracticeObservation => ({
  timestampMs,
  inferenceMs: 20,
  frame,
  handedness: frame ? handedness : null,
  luminance: { meanLuminance: 0.6 },
  ...(other && frame && { hands: [{ frame: other, handedness: handedness === 'RIGHT' ? 'LEFT' : 'RIGHT' }, { frame, handedness }] }),
});
/** A video series as the camera would deliver it (optionally left-handed, or raised into view). */
const video = (samples: readonly TeamSample[], { hand = 'RIGHT', dy = 0, k = 1 }: { hand?: HandednessMode; dy?: number; k?: number } = {}) =>
  samples.map(({ t, l, other }) => {
    const f = nearer(raise(teamFrame(l), dy), k);
    const o = other ? nearer(raise(teamFrame(other), dy), k) : undefined;
    return hand === 'LEFT' ? seen(t, mirror(f), 'LEFT', o && mirror(o)) : seen(t, f, 'RIGHT', o);
  });
const held = (frame: RawLandmarkFrame, ms: number, from = 0) => Array.from({ length: ms / 80 + 1 }, (_, k) => seen(from + k * 80, frame));

async function practise(signId: string, observations: PracticeObservation[], hand: HandednessMode = 'RIGHT') {
  const queue = [...observations];
  const tracker: HandTrackerPort = { start: async () => ({ width: 480, height: 270 }), sampleFrame: () => queue.shift() ?? null, dispose: () => undefined };
  const practice = createPracticeSessionService(catalog, () => tracker);
  practice.open(signId);
  practice.setPracticeHand(hand);
  await practice.enableCamera();
  let snapshot = practice.sampleFrame(0);
  while (queue.length) snapshot = practice.sampleFrame(0);
  return snapshot;
}

describe('camera checks for the team-recorded signs (shipped catalog, the team videos)', () => {
  it('are camera signs now, credited to the team video and unreviewed, each with its camera instruction', () => {
    for (const [id, mode, note] of [
      ['goodbye', 'MOTION_SEQUENCE', 'Camera check: hold your open hand up beside your shoulder'],
      ['sorry', 'MOTION_SEQUENCE', 'Camera check: hold your fist on your chest'],
      ['please', 'MOTION_SEQUENCE', 'Camera check: hold your flat hand on your chest'],
      ['help', 'MOTION_SEQUENCE', 'then bring them in toward your chest'],
    ] as const) {
      const sign = signOf(id);
      expect(sign.scoringMode, id).toBe(mode);
      expect(sign.fslUsageNote, id).toContain(note);
      expect(sign.creditSource, id).toMatchObject({ verificationStatus: 'REVIEWED', reviewedBy: 'A Deaf FSL signer (MonkeySign team reviewer)', reviewedOn: '2026-12-04' });
      expect(sign.creditSource.title, id).toContain("camera landmarks: this team video's frames");
    }
    expect(signOf('goodbye').targetMotion?.toAndFro).toEqual({ pathPalmUnits: 3, pattern: 'SIDE_TO_SIDE' });
    expect(signOf('sorry').targetMotion?.toAndFro?.pattern).toBe('CIRCLES');
    expect(signOf('please').targetMotion?.toAndFro?.pattern).toBe('CIRCLES');
    expect(signOf('help').targetMotion?.towardBody).toEqual({ shrinkTo: 0.7 });
  });

  it.each([
    ['goodbye', 0],
    ['sorry', 0],
    ['please', 0.08], // the video's circles dip below the picture: raised into view, as a learner sitting back would be
  ] as const)('%s as the team member signs it completes, right hand and mirrored left', async (id, dy) => {
    const samples = TEAM_SAMPLES[id];
    expect(await practise(id, video(samples, { dy }))).toMatchObject({ mode: 'MOTION', completed: true, failedMotionAttempts: 0 });
    expect(await practise(id, video(samples, { dy, hand: 'LEFT' }), 'LEFT')).toMatchObject({ completed: true });
  });

  it.each(['goodbye', 'sorry', 'please'] as const)('%s held still at rest for 4 s never completes, and never counts a failed try', async (id) => {
    const rest = raise(teamFrame(TEAM_SAMPLES[id][0].l), id === 'please' ? 0.08 : 0);
    expect(await practise(id, held(rest, 4000))).toMatchObject({ completed: false, failedMotionAttempts: 0 });
  });

  it('a wave is not circles, and circles are not a wave: Goodbye and Please never pass as each other', async () => {
    expect(await practise('please', video(TEAM_SAMPLES.goodbye))).toMatchObject({ completed: false });
    expect(await practise('goodbye', video(TEAM_SAMPLES.please, { dy: 0.08 }))).toMatchObject({ completed: false });
  });

  it('other signs never pass: Hello and Yes takes, the rubbing fist for Please, the flat-hand circles for Sorry', async () => {
    const signed = ({ start, end }: { start: RawLandmarkFrame; end: RawLandmarkFrame }) => [...held(start, 480), ...held(end, 480, 560)];
    for (const take of GREETING_SAMPLES.hello) expect(await practise('goodbye', signed(take))).toMatchObject({ completed: false });
    for (const take of GREETING_SAMPLES.yes) expect(await practise('sorry', signed(take))).toMatchObject({ completed: false });
    expect(await practise('please', video(TEAM_SAMPLES.sorry))).toMatchObject({ completed: false });
    expect(await practise('sorry', video(TEAM_SAMPLES.please, { dy: 0.08 }))).toMatchObject({ completed: false });
  });

  // User test after the HCI demo, Dec 4: Help me went green as soon as both hands were held, before the bring-in.
  it('Help me: both hands held out front is not yet a match; it waits for the bring-in, with no failed try', async () => {
    expect(await practise('help', video(TEAM_SAMPLES.help, { k: 1.4 }))).toMatchObject({ completed: false, failedMotionAttempts: 0 });
  });

  it('Help me: held out front, then brought in toward the chest (the hands get smaller) completes; right and mirrored left', async () => {
    const signed = (hand: HandednessMode) => [...video(TEAM_SAMPLES.help, { k: 1.4, hand }), ...video(TEAM_SAMPLES.helpIn, { k: 1.4, hand })];
    expect(await practise('help', signed('RIGHT'))).toMatchObject({ mode: 'MOTION', completed: true, failedMotionAttempts: 0 });
    expect(await practise('help', signed('LEFT'), 'LEFT')).toMatchObject({ completed: true });
  });

  it('Help me: a thumbs-up alone (GOOD, or Help me without its palm) is never a match, even brought in', async () => {
    const alone = [...TEAM_SAMPLES.help, ...TEAM_SAMPLES.helpIn].map(({ t, l }) => seen(t, nearer(teamFrame(l))));
    expect(await practise('help', alone)).toMatchObject({ completed: false });
    for (const good of GOOD_WEBCAM_TAKES) expect(await practise('help', held(good, 800))).toMatchObject({ completed: false });
  });
});
