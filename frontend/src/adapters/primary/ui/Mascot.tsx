/** Mon's poses, as named in the design (one image each in public/media/mascot/). */
export type MascotPose = 'wave' | 'sign' | 'cheer' | 'think' | 'thumbs-up' | 'worried' | 'fierce' | 'avatar' | 'hanging' | 'peek';

/**
 * Mon, the salakot-wearing monkey. Decorative only: every mascot message is also written as text. The images are
 * interim cut-outs from the team's sprite sheet (about 260 px each); final exports replace the files, same names.
 */
export function Mascot({ pose = 'wave', size = 96 }: { pose?: MascotPose; size?: number }) {
  return (
    <img
      className="mascot"
      data-pose={pose}
      src={`/media/mascot/${pose}.png`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
    />
  );
}

/** While a screen's code downloads: Mon hangs about (gently swinging, still under reduced motion) above the words. */
export function Loading({ label }: { label: string }) {
  return (
    <div className="loading">
      <span className="loading-mon">
        <Mascot pose="hanging" size={110} />
      </span>
      <p>{label}</p>
    </div>
  );
}
