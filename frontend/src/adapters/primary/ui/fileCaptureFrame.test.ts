import { describe, expect, it } from 'vitest';
import { sourceHand, titleAtMediaTime, unmirrorFrame } from './fileCaptureFrame';

// SYNTHETIC_TEST_ONLY: three arbitrary points stand in for a detected file frame.
const frame = {
  width: 640,
  height: 480,
  landmarks: [
    { x: 0.2, y: 0.3, z: -0.01 },
    { x: 0.75, y: 0.5, z: 0 },
    { x: 0.5, y: 0.9, z: 0.02 },
  ],
};

describe('unmirrorFrame', () => {
  it('keeps an unmirrored source exactly as detected', () => {
    expect(unmirrorFrame(frame, false)).toEqual(frame);
  });

  it('flips x of a mirrored source back to the unmirrored view, keeping y, z and size', () => {
    expect(unmirrorFrame(frame, true)).toEqual({
      width: 640,
      height: 480,
      landmarks: [
        { x: 1 - 0.2, y: 0.3, z: -0.01 },
        { x: 1 - 0.75, y: 0.5, z: 0 },
        { x: 1 - 0.5, y: 0.9, z: 0.02 },
      ],
    });
    expect(frame.landmarks[0].x).toBe(0.2);
  });
});

describe('sourceHand', () => {
  it('maps the detected hand directly for an unmirrored source', () => {
    expect(sourceHand('RIGHT', false)).toBe('RIGHT');
    expect(sourceHand('LEFT', false)).toBe('LEFT');
  });

  it('inverts the detected hand for a mirrored source', () => {
    expect(sourceHand('RIGHT', true)).toBe('LEFT');
    expect(sourceHand('LEFT', true)).toBe('RIGHT');
  });

  it('stays unknown when no hand label was detected', () => {
    expect(sourceHand(null, true)).toBeNull();
    expect(sourceHand(null, false)).toBeNull();
  });
});

describe('titleAtMediaTime', () => {
  it('keeps an image title unchanged', () => {
    expect(titleAtMediaTime('Reviewer recording', null)).toBe('Reviewer recording');
  });

  it('appends the paused video time in seconds so a reviewer can find the frame', () => {
    expect(titleAtMediaTime('Reviewer recording', 1.5)).toBe('Reviewer recording @ 1.50s');
    expect(titleAtMediaTime('Clip', 0)).toBe('Clip @ 0.00s');
  });
});
