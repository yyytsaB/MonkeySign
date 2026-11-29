import type { PoseExporterPort, ReferencePoseCapture } from '../../../ports/outbound/poseExporterPort';

/** File-name-safe sign id: anything outside [a-z0-9-] becomes '-'. */
const safeId = (signId: string) => signId.toLowerCase().replace(/[^a-z0-9-]/g, '-');

/**
 * Downloads one capture as `monkeysign-<sign-id>-pose-v1.json` to this computer.
 * Landmark numbers only: no image, no network, no storage. Blob URLs are always revoked.
 */
export function createJsonPoseExporter(): PoseExporterPort {
  const pending = new Set<string>();
  const revoke = (url: string) => {
    URL.revokeObjectURL(url);
    pending.delete(url);
  };

  return {
    exportCapture(capture: ReferencePoseCapture) {
      const blob = new Blob([JSON.stringify(capture, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      pending.add(url);
      const link = document.createElement('a');
      link.href = url;
      link.download = `monkeysign-${safeId(capture.signId)}-pose-v1.json`;
      link.click();
      // Revoke on the next task so the browser has started the download.
      setTimeout(() => revoke(url), 0);
    },
    dispose() {
      pending.forEach(revoke);
    },
  };
}
