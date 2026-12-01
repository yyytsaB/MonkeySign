import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLuminanceSampler, loadHandLandmarker, meanLuminance } from './handLandmarkerLoader';
import { createMediaPipeHandTracker } from './mediaPipeHandTrackerAdapter';

vi.mock('./handLandmarkerLoader', () => ({
  loadHandLandmarker: vi.fn(),
  createLuminanceSampler: vi.fn(),
  meanLuminance: vi.fn(),
}));

const fakeStream = () => {
  const track = { readyState: 'live', stop: vi.fn(() => (track.readyState = 'ended')) };
  return { track, stream: { getTracks: () => [track] } as unknown as MediaStream };
};

afterEach(() => vi.unstubAllGlobals());

describe('MediaPipeHandTracker camera start failures', () => {
  const refusing = (name: string) => {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => Promise.reject(new DOMException('refused', name)) } });
    return createMediaPipeHandTracker({ srcObject: null } as HTMLVideoElement).start();
  };

  it('a camera another app holds (NotReadableError) is CAMERA_BUSY, not a missing camera', async () => {
    await expect(refusing('NotReadableError')).rejects.toThrow('CAMERA_BUSY');
  });

  it('keeps denied and missing cameras apart', async () => {
    await expect(refusing('NotAllowedError')).rejects.toThrow('PERMISSION_DENIED');
    await expect(refusing('NotFoundError')).rejects.toThrow('NO_CAMERA');
  });
});

describe('MediaPipeHandTracker ownership of the shared video element', () => {
  it('a superseded start that resolves late stops its own stream but leaves the newer owner attached', async () => {
    const late = fakeStream();
    let grant: (s: MediaStream) => void = () => {};
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise<MediaStream>((resolve) => (grant = resolve)) } });
    const video = { srcObject: null as MediaStream | null } as HTMLVideoElement;

    const first = createMediaPipeHandTracker(video);
    const starting = first.start();
    first.dispose(); // superseded (e.g. Enable again) while its permission prompt is pending
    const newer = fakeStream().stream;
    video.srcObject = newer; // the newer tracker attached meanwhile

    grant(late.stream);
    await expect(starting).rejects.toThrow();
    expect(late.track.stop).toHaveBeenCalled();
    expect(video.srcObject).toBe(newer);
  });
});

describe('MediaPipeHandTracker looking for one or two hands', () => {
  const points = Array.from({ length: 21 }, (_, i) => ({ x: 0.5, y: 0.2 + i * 0.03, z: 0 }));
  const result = { landmarks: [points, points], handedness: [[{ categoryName: 'Left' }], [{ categoryName: 'Right' }]] };

  async function started() {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => fakeStream().stream } });
    const ctx = { canvas: { width: 0, height: 0 }, drawImage: vi.fn() };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
    let apply = () => {};
    const landmarker = {
      setOptions: vi.fn(() => new Promise<void>((resolve) => (apply = resolve))),
      detectForVideo: vi.fn(() => result),
      close: vi.fn(),
    };
    vi.mocked(loadHandLandmarker).mockResolvedValue(landmarker as never);
    vi.mocked(createLuminanceSampler).mockReturnValue(ctx as never);
    vi.mocked(meanLuminance).mockReturnValue(0.5);
    const video = { srcObject: null, play: async () => {}, videoWidth: 320, videoHeight: 240, readyState: 4, currentTime: 0 };
    const tracker = createMediaPipeHandTracker(video as unknown as HTMLVideoElement);
    await tracker.start();
    /** One sample of a newly decoded frame. */
    const sample = () => ((video.currentTime += 1), tracker.sampleFrame(0, 0));
    const applied = async () => (apply(), await Promise.resolve(), await Promise.resolve());
    return { tracker, landmarker, sample, applied };
  }

  it('reports only the first hand by default, as a one-hand tracker', async () => {
    const { sample } = await started();
    const seen = sample();
    expect(seen).toMatchObject({ handedness: 'LEFT' });
    expect(seen).not.toHaveProperty('hands');
  });

  it('switches the detector to two hands, skips detection until it has switched, then reports every hand', async () => {
    const { tracker, landmarker, sample, applied } = await started();
    tracker.setMaxHands?.(2);
    expect(sample()).toBeNull();
    expect(sample()).toBeNull(); // still switching: asked once, never detected meanwhile
    expect(landmarker.setOptions).toHaveBeenCalledTimes(1);
    expect(landmarker.setOptions).toHaveBeenCalledWith({ numHands: 2 });
    await applied();
    const seen = sample();
    expect(seen?.hands?.map((h) => h.handedness)).toEqual(['LEFT', 'RIGHT']);
    expect(seen).toMatchObject({ handedness: 'LEFT' });

    tracker.setMaxHands?.(1);
    expect(sample()).toBeNull();
    expect(landmarker.setOptions).toHaveBeenLastCalledWith({ numHands: 1 });
    await applied();
    expect(sample()).not.toHaveProperty('hands');
  });
});
