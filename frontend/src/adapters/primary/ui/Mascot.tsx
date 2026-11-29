/** Mon's poses, as named in the design. Each will become an image once the mascot art arrives. */
export type MascotPose = 'wave' | 'sign' | 'cheer' | 'think' | 'thumbs-up' | 'worried' | 'fierce' | 'avatar';

/**
 * PLACEHOLDER for Mon, the salakot-wearing monkey (the art is not delivered yet): a plain drawing of the same shape
 * so the layout keeps its place. Decorative only: every mascot message is also written as text.
 * To swap in the art: render <img src={`/media/mascot/${pose}.png`} alt="" /> here, keeping aria-hidden.
 */
export function Mascot({ pose = 'wave', size = 96 }: { pose?: MascotPose; size?: number }) {
  return (
    <svg className="mascot" data-pose={pose} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <ellipse cx="50" cy="62" rx="27" ry="25" fill="#8a5a3c" />
      <circle cx="24" cy="60" r="8" fill="#8a5a3c" />
      <circle cx="76" cy="60" r="8" fill="#8a5a3c" />
      <circle cx="24" cy="60" r="4" fill="#e8c9a7" />
      <circle cx="76" cy="60" r="4" fill="#e8c9a7" />
      <ellipse cx="50" cy="68" rx="18" ry="15" fill="#f1dcc3" />
      <circle cx="43" cy="62" r="3" fill="#091410" />
      <circle cx="57" cy="62" r="3" fill="#091410" />
      <path d={pose === 'worried' ? 'M43 75 q7 -5 14 0' : 'M43 73 q7 6 14 0'} stroke="#091410" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M14 42 L50 12 L86 42 Z" fill="#d9a35b" stroke="#73452d" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M32 33 L68 33 M24 39 L76 39" stroke="#73452d" strokeWidth="1.5" />
    </svg>
  );
}
