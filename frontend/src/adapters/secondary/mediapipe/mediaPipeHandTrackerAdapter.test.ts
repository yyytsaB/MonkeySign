import { afterEach, describe, expect, it, vi } from 'vitest';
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
