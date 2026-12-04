import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { matchLetters } from '../../../domain/pose/letterReader';
import { normalizeLandmarks, scorePoseSimilarity } from '../../../domain/pose/poseMath';
import { WEBCAM_FLAT_PALM, WEBCAM_LETTER_C, WEBCAM_LETTER_G } from './webcamSamples.testdata';

/** Every sign's review (Dec 4, 2026): the team's Deaf FSL reviewer, credited by role. */
const REVIEWER = 'A Deaf FSL signer (MonkeySign team reviewer)';
const REVIEWED_ON = '2026-12-04';

describe('JsonCatalogRepositoryAdapter through CatalogService', () => {
  it('loads the first FSL entry, reviewed', () => {
    const catalog = createCatalogService(createJsonCatalogRepository()).loadFslCatalog();
    const first = catalog.modules[0];
    const sign = first.signs[0];

    expect(first.slug).toBe('alphabet-a-m');
    expect(sign.id).toBe('alphabet-a');
    expect(sign.creditSource.verificationStatus).toBe('REVIEWED');
    expect(sign.creditSource.reviewedBy).toBe(REVIEWER);
    expect(sign.creditSource.reviewedOn).toBe(REVIEWED_ON);
  });
});

describe('authored FSL seed inventory', () => {
  const catalog = createCatalogService(createJsonCatalogRepository()).loadFslCatalog();

  it('groups the approved inventory into four ordered modules', () => {
    expect(catalog.modules.map((m) => m.slug)).toEqual([
      'alphabet-a-m',
      'alphabet-n-z',
      'everyday-greetings',
      'common-phrases',
    ]);
    expect(catalog.modules.map((m) => m.signs.length)).toEqual([13, 13, 3, 7]);
    expect(catalog.modules.map((m) => m.signs.map((s) => s.id))).toEqual([
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'].map((l) => `alphabet-${l}`),
      ['n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z'].map((l) => `alphabet-${l}`),
      ['hello', 'good-morning', 'goodbye'],
      ['thank-you', 'sorry', 'yes', 'no', 'help', 'please', 'understand'],
    ]);
  });

  it("marks every record reviewed by the team's Deaf FSL reviewer", () => {
    const statuses = new Set(catalog.modules.flatMap((m) => m.signs.map((s) => s.creditSource.verificationStatus)));
    expect([...statuses]).toEqual(['REVIEWED']); // every sign, by the team's Deaf FSL reviewer (Dec 4, 2026)
  });

  const KAGGLE = 'https://www.kaggle.com/datasets/japorton/fsl-dataset/data';
  const alphabet = catalog.modules.slice(0, 2).flatMap((m) => m.signs);

  // Letters whose dataset pose needed an awkward side-on arm: the team's comfortable orientation instead.
  const TEAM_CAPTURED = ['P', 'Q', 'X'];
  // Letters traced with a movement: the team's own capture of the movement (J, Z).
  const TEAM_MOTION = ['J', 'Z'];

  it("uses a credited capture for each letter A-Z reviewed by the team's Deaf FSL reviewer", () => {
    expect(alphabet.map((s) => s.fslGloss)).toEqual('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
    const frames = new Set(alphabet.map((s) => JSON.stringify(s.targetPose?.frame)));
    expect(frames.size).toBe(alphabet.length); // each letter has its own pose, none shared
    for (const sign of alphabet) {
      expect(sign.targetPose?.handedness).toBe('RIGHT');
      expect(sign.targetPose?.frame.landmarks).toHaveLength(21);
      const team = TEAM_CAPTURED.includes(sign.fslGloss);
      const motion = TEAM_MOTION.includes(sign.fslGloss);
      expect(sign.creditSource).toEqual({
        title: team
          ? expect.stringContaining('MonkeySign team capture (comfortable orientation)')
          : motion
            ? `MonkeySign team capture of ${sign.fslGloss} with its movement`
            : expect.stringContaining(`FSL Alphabet dataset (CC0) / ${sign.fslGloss} /`),
        verificationStatus: 'REVIEWED',
        url: team || motion ? null : expect.stringContaining(KAGGLE),
        reviewedBy: REVIEWER,
        reviewedOn: REVIEWED_ON,
      });
      expect(sign.fslUsageNote).toContain('reviewed by a Deaf FSL signer');
      if (team) expect(sign.fslUsageNote).toContain('palm turned toward the signer');
      expect(sign.scoringMode).toBe(motion ? 'MOTION_SEQUENCE' : 'STATIC_POSE');
      if (motion) expect(sign.fslUsageNote).toContain('Camera check:');
    }
  });

  it('shows each letter with its dataset photo, shipped with the app', () => {
    for (const sign of alphabet) {
      const src = `/media/prototype/alphabet/letter-${sign.fslGloss.toLowerCase()}.jpg`;
      expect(sign.referenceMedia).toEqual([
        {
          type: 'ILLUSTRATION',
          src,
          description: TEAM_CAPTURED.includes(sign.fslGloss)
            ? `Reference photo of Letter ${sign.fslGloss} from a CC0 FSL alphabet dataset, shown side-on; the practice target turns the palm toward you`
            : TEAM_MOTION.includes(sign.fslGloss)
              ? `Reference photo of Letter ${sign.fslGloss} from a CC0 FSL alphabet dataset; the camera check follows the MonkeySign team's capture of the movement`
              : `Reference photo of Letter ${sign.fslGloss} from a CC0 FSL alphabet dataset`,
        },
      ]);
      expect(existsSync(new URL(`../../../../public${src}`, import.meta.url))).toBe(true);
    }
  });

  it.each([
    ['C', WEBCAM_LETTER_C], // side-on
    ['G', WEBCAM_LETTER_G], // pointing sideways, foreshortened, different hand proportions
  ] as const)('matches a real webcam Letter %s to its own target', (gloss, frame) => {
    const target = alphabet.find((s) => s.fslGloss === gloss)!.targetPose!;
    expect(scorePoseSimilarity(normalizeLandmarks(frame, 'RIGHT'), normalizeLandmarks(target.frame, target.handedness)).passes).toBe(true);
  });

  const targetOf = (gloss: string) => {
    const target = alphabet.find((s) => s.fslGloss === gloss)!.targetPose!;
    return normalizeLandmarks(target.frame, target.handedness);
  };

  it('does not accept a real flat open palm as Letter C, whose fingers are bent', () => {
    expect(scorePoseSimilarity(normalizeLandmarks(WEBCAM_FLAT_PALM, 'RIGHT'), targetOf('C')).passes).toBe(false);
  });

  it('reading any letter (the nickname): real webcam C and G read as themselves; M and N are too close to call', () => {
    const letters = alphabet.map((s) => ({ id: s.fslGloss, pose: targetOf(s.fslGloss) }));
    const read = (frame: typeof WEBCAM_LETTER_C) => matchLetters(normalizeLandmarks(frame, 'RIGHT'), letters)!.close;
    expect(read(WEBCAM_LETTER_C)).toEqual(['C']);
    expect(read(WEBCAM_LETTER_G)).toEqual(['G']);
    expect(read(WEBCAM_FLAT_PALM)).toEqual([]);
    expect(matchLetters(targetOf('A'), letters)!.close).toEqual(['A']);
    expect(matchLetters(targetOf('M'), letters)!.close).toEqual(['M', 'N']);
  });

  it.each(['AM', 'AN', 'AS', 'MN', 'MS', 'NS', 'RU', 'RV', 'UV', 'IY', 'QX', 'TX'])(
    'stays lenient about the look-alike letters %s (each passes as the other)',
    ([a, b]) => {
      expect(scorePoseSimilarity(targetOf(a), targetOf(b)).passes).toBe(true);
      expect(scorePoseSimilarity(targetOf(b), targetOf(a)).passes).toBe(true);
    },
  );
});

describe('greeting and phrase reference videos', () => {
  const catalog = createCatalogService(createJsonCatalogRepository()).loadFslCatalog();
  const signs = catalog.modules.slice(2).flatMap((m) => m.signs);
  const byId = (id: string) => signs.find((s) => s.id === id)!;
  const publicFile = (src: string) => new URL(`../../../../public${src}`, import.meta.url);
  const FSL_105 = 'https://data.mendeley.com/datasets/48y2y99mb9/2';
  // Our sign id -> the FSL-105 label it shows (one take by the same adult Deaf signer for all six).
  const FROM_FSL_105 = { hello: 'HELLO', 'good-morning': 'GOOD MORNING', 'thank-you': 'THANK YOU', understand: 'UNDERSTAND', yes: 'YES', no: 'NO' };

  it.each(Object.entries(FROM_FSL_105))('%s shows its FSL-105 signer video with captions, credited and reviewed', (id, label) => {
    const sign = byId(id);
    const src = `/media/prototype/greetings/${id}.webm`;
    const captions = `/media/prototype/greetings/${id}.en.vtt`;
    expect(sign.referenceMedia).toEqual([
      {
        type: 'VIDEO',
        src,
        description: `FSL-105 dataset video of ${label} by an adult Deaf FSL signer (CC BY 4.0; re-encoded without audio)`,
        captions: { src: captions, language: 'en' },
      },
    ]);
    expect(existsSync(publicFile(src))).toBe(true);
    const vtt = readFileSync(publicFile(captions), 'utf8');
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain(`FSL sign ${label}`);
    expect(sign.creditSource).toEqual({
      title: expect.stringContaining(`FSL-105 dataset (Tupal, Mendeley Data, CC BY 4.0) / ${label}`),
      verificationStatus: 'REVIEWED',
      url: FSL_105,
      reviewedBy: REVIEWER,
      reviewedOn: REVIEWED_ON,
    });
    expect(sign.fslUsageNote).toContain('confirmed by our Deaf FSL reviewer');
    expect(sign.fslUsageNote).not.toContain('Synthetic');
  });

  // Our sign id -> the sign a MonkeySign team member recorded (learned from FSL tutorial videos; reviewed Dec 4, 2026).
  const FROM_TEAM = { goodbye: 'GOODBYE', sorry: 'SORRY', help: 'HELP ME', please: 'PLEASE' };

  it.each(Object.entries(FROM_TEAM))('%s shows the team recording with captions, credited to the team and reviewed', (id, label) => {
    const sign = byId(id);
    const src = `/media/team/${id}.webm`;
    const captions = `/media/team/${id}.en.vtt`;
    expect(sign.scoringMode).toBe('MOTION_SEQUENCE'); // camera signs since Dec 4
    expect(sign.referenceMedia).toEqual([
      {
        type: 'VIDEO',
        src,
        description: `MonkeySign team recording of ${label} (learned from FSL tutorial videos; no audio)`,
        captions: { src: captions, language: 'en' },
      },
    ]);
    expect(existsSync(publicFile(src))).toBe(true);
    const vtt = readFileSync(publicFile(captions), 'utf8');
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain(`FSL sign ${label}`);
    expect(sign.creditSource).toEqual({
      title: expect.stringContaining('MonkeySign team recording'),
      verificationStatus: 'REVIEWED',
      url: null,
      reviewedBy: REVIEWER,
      reviewedOn: REVIEWED_ON,
    });
    expect(sign.fslUsageNote).toContain('reviewed by a Deaf FSL signer');
    expect(sign.fslUsageNote).not.toContain('Synthetic');
  });

  it('teaches the recorded HELP ME (hands move toward the signer), keeping the saved id "help"', () => {
    expect(byId('help')).toMatchObject({ fslGloss: 'HELP-ME', englishMeaning: 'Help me', filipinoMeaning: 'Tulungan mo ako' });
  });

  it('no sign uses the synthetic placeholder video any more', () => {
    for (const sign of catalog.modules.flatMap((m) => m.signs)) {
      expect(sign.referenceMedia.map((m) => m.src), sign.id).not.toContain('/media/prototype/self-check-demo.webm');
    }
  });

  it('ships a notice beside the team videos: who recorded them, what was changed, and that they are reviewed', () => {
    const notice = readFileSync(publicFile('/media/team/NOTICE.txt'), 'utf8');
    expect(notice).toContain('MonkeySign team');
    expect(notice).toMatch(/re-encoded/i);
    expect(notice).toMatch(/reviewed by a Deaf FSL signer/i);
  });

  it('ships the CC BY 4.0 attribution and changes notice beside the videos', () => {
    const notice = readFileSync(publicFile('/media/prototype/greetings/NOTICE.txt'), 'utf8');
    expect(notice).toContain('CC BY 4.0');
    expect(notice).toContain(FSL_105);
    expect(notice).toMatch(/re-encoded/i);
  });
});
