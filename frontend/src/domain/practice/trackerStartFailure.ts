/** Why a hand tracker could not start (shared by both practice ports, so it lives in the domain). */
export type TrackerStartFailure = 'PERMISSION_DENIED' | 'CAMERA_BUSY' | 'NO_CAMERA' | 'UNSUPPORTED' | 'PLAYBACK_FAILED' | 'MODEL_FAILED';
