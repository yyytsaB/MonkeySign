import type { BadgeArtId } from '../../../domain/progress/achievements';

export interface BadgeArtProps {
  art: BadgeArtId;
  /** 'tile' = Duolingo-style rounded-square badge card; 'medal' = large circular spotlight medallion. */
  variant?: 'tile' | 'medal';
  size?: number;
  tierLabel?: string;
  locked?: boolean;
  className?: string;
}

const TILE_PALETTE: Record<BadgeArtId, { rim: string; bgTop: string; bgBot: string; pill: string }> = {
  'module-alphabet-a-m': { rim: '#23356b', bgTop: '#5b86e5', bgBot: '#3655b3', pill: '#1b2954' },
  'module-alphabet-n-z': { rim: '#134e5e', bgTop: '#38b2ac', bgBot: '#1d7a82', pill: '#0d3b47' },
  'module-everyday-greetings': { rim: '#8f301b', bgTop: '#ff9659', bgBot: '#d9532f', pill: '#6b2111' },
  'module-common-phrases': { rim: '#1a5c3c', bgTop: '#4fd18b', bgBot: '#258a58', pill: '#12422b' },
  'alphabet-finale': { rim: '#7a4808', bgTop: '#ffe473', bgBot: '#d68910', pill: '#593304' },
  'banana-puso': { rim: '#8f2945', bgTop: '#f56c8e', bgBot: '#c93c62', pill: '#731d35' },
  'banana-dahon': { rim: '#1d5e37', bgTop: '#4ac77b', bgBot: '#298a4f', pill: '#17472a' },
  'banana-isang-saging': { rim: '#9e680c', bgTop: '#ffd859', bgBot: '#e3a51e', pill: '#7a4d05' },
  'banana-kambal': { rim: '#965c0a', bgTop: '#ffcf40', bgBot: '#de9618', pill: '#704304' },
  'banana-piling': { rim: '#8c4f08', bgTop: '#ffc42e', bgBot: '#d68414', pill: '#663803' },
  'banana-buwig': { rim: '#783f06', bgTop: '#ffb81c', bgBot: '#c96f0e', pill: '#572c02' },
  'streak-1': { rim: '#a34414', bgTop: '#ff9b4a', bgBot: '#e36324', pill: '#7a2f0b' },
  'streak-2': { rim: '#9c3614', bgTop: '#ff8538', bgBot: '#db4e1d', pill: '#73240a' },
  'streak-3': { rim: '#8f2912', bgTop: '#ff6f33', bgBot: '#cf3b19', pill: '#661a08' },
  'streak-4': { rim: '#7d1e0e', bgTop: '#ff5e3a', bgBot: '#bd2b19', pill: '#571206' },
  'ape-together-strong': { rim: '#5e351e', bgTop: '#b5744a', bgBot: '#73452d', pill: '#422211' },
  'slow-and-steady': { rim: '#1f593b', bgTop: '#56c289', bgBot: '#2f7a4d', pill: '#15402a' },
  'suki-1': { rim: '#7a3c1d', bgTop: '#f09459', bgBot: '#c75d2c', pill: '#592911' },
  'suki-2': { rim: '#6e3218', bgTop: '#eb8344', bgBot: '#bd4e20', pill: '#4f210d' },
  'suki-3': { rim: '#612913', bgTop: '#e37134', bgBot: '#b04018', pill: '#451a0a' },
  'suki-4': { rim: '#521f0e', bgTop: '#d95d26', bgBot: '#9c3210', pill: '#3b1407' },
};

function Emblem({ art }: { art: BadgeArtId }) {
  switch (art) {
    case 'module-alphabet-a-m':
      return (
        <g stroke="#1b2954" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M50 14 L53 21 L61 21 L55 26 L57 33 L50 28 L43 33 L45 26 L39 21 L47 21 Z" fill="#ffe066" />
          <path d="M26 24 L28 28 L33 28 L29 31 L30 35 L26 32 L22 35 L23 31 L19 28 L24 28 Z" fill="#fff3b0" strokeWidth="2.2" />
          <path d="M74 24 L76 28 L81 28 L77 31 L78 35 L74 32 L70 35 L71 31 L67 28 L72 28 Z" fill="#fff3b0" strokeWidth="2.2" />
          <rect x="18" y="38" width="64" height="36" rx="9" fill="#fff8e8" />
          <rect x="23" y="43" width="54" height="26" rx="5" fill="#ffd95a" stroke="none" />
          <text
            x="50"
            y="62"
            textAnchor="middle"
            fontSize="19"
            fontWeight="900"
            fill="#1b2954"
            stroke="none"
            fontFamily="Outfit, sans-serif"
          >
            A–M
          </text>
          <path d="M32 74 L26 86 L37 81 L43 87 L45 74 Z" fill="#ffd43b" />
          <path d="M68 74 L74 86 L63 81 L57 87 L55 74 Z" fill="#ffd43b" />
        </g>
      );
    case 'module-alphabet-n-z':
      return (
        <g stroke="#0d3b47" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M50 15 L79 27 V53 C79 70 66 80 50 86 C34 80 21 70 21 53 V27 Z" fill="#fff8e8" />
          <path d="M50 22 L72 31 V52 C72 65 62 73 50 78 C38 73 28 65 28 52 V31 Z" fill="#ffd95a" stroke="none" />
          <path d="M50 25 L52.5 30 L58 30 L53.5 33.5 L55 39 L50 35.5 L45 39 L46.5 33.5 L42 30 L47.5 30 Z" fill="#1d7a82" stroke="none" />
          <text
            x="50"
            y="61"
            textAnchor="middle"
            fontSize="19"
            fontWeight="900"
            fill="#0d3b47"
            stroke="none"
            fontFamily="Outfit, sans-serif"
          >
            N–Z
          </text>
        </g>
      );
    case 'module-everyday-greetings':
      return (
        <g stroke="#5e1f0e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <g stroke="#fff3a1" strokeWidth="3.2">
            <line x1="50" y1="12" x2="50" y2="20" />
            <line x1="25" y1="22" x2="31" y2="28" />
            <line x1="75" y1="22" x2="69" y2="28" />
            <line x1="16" y1="45" x2="23" y2="47" />
            <line x1="84" y1="45" x2="77" y2="47" />
          </g>
          <path
            d="M36 53 V33 C36 29 42 29 42 33 V46 V26 C42 22 48 22 48 26 V46 V24 C48 20 54 20 54 24 V46 V29 C54 25 60 25 60 29 V50 L65 44 C69 40 74 44 70 50 L61 65 C57 74 52 79 44 79 C34 79 29 71 29 60 V46 C29 42 36 42 36 46 Z"
            fill="#fff5dc"
          />
          <path d="M39 63 C43 68 51 68 55 63" fill="none" stroke="#d9532f" strokeWidth="3" />
        </g>
      );
    case 'module-common-phrases':
      return (
        <g stroke="#12422b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M22 25 H62 C67 25 71 29 71 34 V51 C71 56 67 60 62 60 H40 L28 70 V60 H22 C17 60 13 56 13 51 V34 C13 29 17 25 22 25 Z"
            fill="#fff8e8"
          />
          <path
            d="M44 43 H78 C83 43 87 47 87 52 V66 C87 71 83 75 78 75 H73 V84 L62 75 H44 C39 75 35 71 35 66 V52 C35 47 39 43 44 43 Z"
            fill="#ffd95a"
          />
          <circle cx="29" cy="42" r="3" fill="#258a58" stroke="none" />
          <circle cx="41" cy="42" r="3" fill="#258a58" stroke="none" />
          <circle cx="53" cy="42" r="3" fill="#258a58" stroke="none" />
          <path d="M61 52 C63 49 68 49 68 54 C68 58 61 63 61 63 C61 63 54 58 54 54 C54 49 59 49 61 52 Z" fill="#d94532" stroke="none" />
        </g>
      );
    case 'alphabet-finale':
      return (
        <g stroke="#593304" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 48 C15 41 16 29 24 25" fill="none" stroke="#fff7c2" strokeWidth="3.2" />
          <path d="M78 48 C85 41 84 29 76 25" fill="none" stroke="#fff7c2" strokeWidth="3.2" />
          <path d="M31 24 H21 C18 24 18 42 29 44" fill="none" stroke="#593304" strokeWidth="3.6" />
          <path d="M69 24 H79 C82 24 82 42 71 44" fill="none" stroke="#593304" strokeWidth="3.6" />
          <path d="M30 20 H70 V38 C70 52 61 61 50 61 C39 61 30 52 30 38 Z" fill="#fff2a6" />
          <path d="M50 28 L53 35 L60 35 L54.5 39.5 L56.5 46 L50 42 L43.5 46 L45.5 39.5 L40 35 L47 35 Z" fill="#f09c14" stroke="#593304" strokeWidth="2.2" />
          <rect x="45" y="61" width="10" height="10" fill="#ffd43b" />
          <rect x="33" y="70" width="34" height="8" rx="3.5" fill="#73452d" />
          <rect x="24" y="73" width="52" height="17" rx="5" fill="#9c2445" stroke="#4a1423" strokeWidth="2.4" />
          <text
            x="50"
            y="85.5"
            textAnchor="middle"
            fontSize="12"
            fontWeight="900"
            fill="#fff8dc"
            stroke="none"
            fontFamily="Outfit, sans-serif"
          >
            A–Z
          </text>
        </g>
      );
    case 'banana-puso':
      return (
        <g stroke="#4a1423" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M50 14 V28" stroke="#7be0a0" strokeWidth="5.5" />
          <path d="M50 24 C67 36 72 58 50 82 C28 58 33 36 50 24 Z" fill="#9c2445" />
          <path d="M50 27 C60 40 61 57 50 77 C39 57 40 40 50 27 Z" fill="#d4466c" />
          <path d="M38 40 C44 47 56 47 62 40" fill="none" stroke="#ffdbe5" strokeWidth="2.6" />
          <path d="M40 55 C46 61 54 61 60 55" fill="none" stroke="#ffdbe5" strokeWidth="2.6" />
        </g>
      );
    case 'banana-dahon':
      return (
        <g stroke="#123821" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 78 C24 46 47 21 79 19 C76 52 54 75 21 78 Z" fill="#6fe39c" />
          <path d="M19 80 L75 23" stroke="#f0fff4" strokeWidth="3.6" />
          <path d="M35 64 L33 47 M47 52 L44 36 M59 40 L57 27 M42 60 L59 60 M53 48 L68 46" fill="none" stroke="#1a5230" strokeWidth="2.6" />
        </g>
      );
    case 'banana-isang-saging':
      return (
        <g stroke="#59330c" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M64 21 L71 16" strokeWidth="5" />
          <path d="M65 22 C73 45 61 72 29 79 C24 80 21 74 26 70 C47 61 54 44 56 23 Z" fill="#ffdf4d" />
          <path d="M59 30 C57 49 48 64 33 72" fill="none" stroke="#fffbe0" strokeWidth="3.2" />
        </g>
      );
    case 'banana-kambal':
      return (
        <g stroke="#59330c" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M46 17 L55 17 L53 26 L45 26 Z" fill="#73452d" />
          <path d="M48 25 C43 47 34 65 19 72 C16 73 15 68 19 65 C30 56 36 42 41 24 Z" fill="#f7c831" />
          <path d="M51 25 C60 46 68 65 82 73 C85 74 82 80 77 79 C57 72 47 51 47 25 Z" fill="#ffe55c" />
          <path d="M53 33 C58 50 65 62 74 70" fill="none" stroke="#fffbe0" strokeWidth="2.8" />
        </g>
      );
    case 'banana-piling':
      return (
        <g stroke="#59330c" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M31 25 Q50 18 69 25 L65 34 Q50 29 35 34 Z" fill="#73452d" />
          <path d="M37 32 C26 46 19 60 22 75 C29 72 36 58 42 33 Z" fill="#f4be22" />
          <path d="M43 32 C37 49 34 65 39 80 C46 76 49 58 50 32 Z" fill="#ffd83d" />
          <path d="M51 32 C51 51 54 67 60 80 C66 75 64 56 58 32 Z" fill="#ffe866" />
          <path d="M60 32 C66 47 73 61 80 72 C84 66 78 49 66 32 Z" fill="#f7cc34" />
        </g>
      );
    case 'banana-buwig':
      return (
        <g stroke="#59330c" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M50 12 L50 72" stroke="#3c6e2c" strokeWidth="6" />
          <path d="M30 23 Q50 35 70 23 Q65 38 50 39 Q35 38 30 23 Z" fill="#ffe866" />
          <path d="M26 39 Q50 53 74 39 Q68 57 50 58 Q32 57 26 39 Z" fill="#ffd438" />
          <path d="M32 56 Q50 69 68 56 Q63 71 50 72 Q37 71 32 56 Z" fill="#f5be20" />
          <path d="M50 71 C56 77 56 85 50 89 C44 85 44 77 50 71 Z" fill="#9c2445" stroke="#4a1423" />
        </g>
      );
    case 'streak-1':
    case 'streak-2':
    case 'streak-3':
    case 'streak-4': {
      const level = Number(art.slice(-1));
      return (
        <g stroke="#5e1f08" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          {level >= 4 && (
            <g stroke="#fff59e" strokeWidth="3">
              <line x1="50" y1="8" x2="50" y2="15" />
              <line x1="18" y1="28" x2="24" y2="33" />
              <line x1="82" y1="28" x2="76" y2="33" />
              <line x1="14" y1="54" x2="21" y2="54" />
              <line x1="86" y1="54" x2="79" y2="54" />
            </g>
          )}
          <path
            d="M50 16 C65 32 76 44 74 62 C72 77 61 84 50 84 C39 84 28 77 26 62 C24 47 34 35 42 27 C42 36 46 39 50 16 Z"
            fill="#ffd43b"
          />
          <path
            d="M50 38 C59 48 63 57 61 67 C60 75 55 79 50 79 C45 79 40 75 39 67 C37 58 43 49 50 38 Z"
            fill="#fff8c4"
            stroke="none"
          />
          {level >= 2 && (
            <text
              x="50"
              y="72"
              textAnchor="middle"
              fontSize="16"
              fontWeight="900"
              fill="#5e1f08"
              stroke="none"
              fontFamily="Outfit, sans-serif"
            >
              {level === 2 ? '7' : level === 3 ? '14' : '30'}
            </text>
          )}
        </g>
      );
    }
    case 'ape-together-strong':
      return (
        <g stroke="#42200e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M50 15 L79 27 V52 C79 69 66 79 50 85 C34 79 21 69 21 52 V27 Z" fill="#fff2a6" />
          <path d="M33 54 L38 37 L46 46 L50 33 L54 46 L62 37 L67 54 Z" fill="#f5b427" />
          <rect x="35" y="57" width="30" height="7" rx="3.5" fill="#73452d" />
        </g>
      );
    case 'slow-and-steady':
      return (
        <g stroke="#143824" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 65 C22 40 38 33 52 33 C66 33 78 42 80 65 Z" fill="#2f7a4d" />
          <path d="M33 65 L40 44 H60 L67 65" fill="none" stroke="#c7f5dc" strokeWidth="2.6" />
          <path d="M40 44 L50 34 L60 44" fill="none" stroke="#c7f5dc" strokeWidth="2.6" />
          <circle cx="82" cy="56" r="8" fill="#82db9f" />
          <circle cx="84" cy="55" r="1.8" fill="#143824" stroke="none" />
          <rect x="18" y="65" width="64" height="8" rx="4" fill="#f5e4d0" />
          <line x1="50" y1="33" x2="50" y2="15" stroke="#fff59e" strokeWidth="3.2" />
          <path d="M50 15 L69 21 L50 27 Z" fill="#ffd43b" stroke="#59330c" strokeWidth="2.4" />
        </g>
      );
    case 'suki-1':
    case 'suki-2':
    case 'suki-3':
    case 'suki-4': {
      const stars = Number(art.slice(-1));
      return (
        <g stroke="#4a2614" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="21" y="42" width="58" height="35" rx="6" fill="#fff7eb" />
          <path d="M16 42 L25 25 H75 L84 42 Z" fill="#d94532" />
          <path d="M33 25 L30 42 M50 25 V42 M67 25 L70 42" stroke="#fff59e" strokeWidth="4" />
          <rect x="31" y="51" width="38" height="17" rx="4" fill="#ffe899" />
          <text
            x="50"
            y="64"
            textAnchor="middle"
            fontSize="13"
            fontWeight="900"
            fill="#5e2f16"
            stroke="none"
            fontFamily="Outfit, sans-serif"
          >
            {stars === 1 ? '5×' : stars === 2 ? '10×' : stars === 3 ? '15×' : '20×'}
          </text>
        </g>
      );
    }
  }
}

/**
 * Large handcrafted SVG achievement badge.
 * Uses `.achievement-medal` / `.achievement-tile` (never `.badge-art`, which belongs to the 22px module-path pill).
 */
export function BadgeArt({ art, variant = 'tile', size, tierLabel, locked = false, className = '' }: BadgeArtProps) {
  const palette = TILE_PALETTE[art];
  const gradId = `ach-grad-${art}-${variant}-${locked ? 'l' : 'e'}`;

  if (variant === 'medal') {
    const px = size ?? 168;
    return (
      <span
        className={`achievement-medal${locked ? ' is-locked' : ''}${className ? ` ${className}` : ''}`}
        style={{ width: px, height: px }}
        aria-hidden="true"
      >
        <svg width={px} height={px} viewBox="0 0 100 100" role="presentation">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={locked ? '#d9cfc4' : palette.bgTop} />
              <stop offset="100%" stopColor={locked ? '#b5a89a' : palette.bgBot} />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="46" fill={`url(#${gradId})`} stroke={locked ? '#7d7267' : palette.rim} strokeWidth="5" />
          <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(255,255,255,0.48)" strokeWidth="2.2" />
          <g opacity={locked ? 0.42 : 1}>
            <Emblem art={art} />
          </g>
        </svg>
      </span>
    );
  }

  return (
    <span
      className={`achievement-tile${locked ? ' is-locked' : ''}${className ? ` ${className}` : ''}`}
      style={{
        background: locked
          ? 'linear-gradient(180deg, #dcd4cb 0%, #bfb5aa 100%)'
          : `linear-gradient(180deg, ${palette.bgTop} 0%, ${palette.bgBot} 100%)`,
        borderColor: locked ? '#94897e' : palette.rim,
      }}
      aria-hidden="true"
    >
      <svg className="achievement-tile-svg" width={60} height={60} viewBox="0 0 100 100" role="presentation">
        <g opacity={locked ? 0.42 : 1}>
          <Emblem art={art} />
        </g>
      </svg>
      {tierLabel && (
        <span
          className="achievement-tile-label"
          style={{ background: locked ? 'rgba(55,48,42,0.45)' : palette.pill }}
        >
          {tierLabel}
        </span>
      )}
    </span>
  );
}
