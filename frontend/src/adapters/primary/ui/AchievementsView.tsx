import { useEffect, useState, type RefObject } from 'react';
import { CheckCircle2, Clock, Lock, Sparkles } from 'lucide-react';
import type { AchievementOverview, AchievementProgress } from '../../../domain/progress/achievements';
import { BadgeArt } from './BadgeArt';
import { Mascot } from './Mascot';

export interface AchievementsViewProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  nickname: string | null;
  overview: AchievementOverview;
  onPreviewBadge: (badge: AchievementProgress) => void;
}

type FilterTab = 'ALL' | 'EARNED' | 'IN_PROGRESS' | 'NOT_STARTED';

/**
 * One badge (M11 part 2, Dec 2: no tier pill on the art, no bar on an earned badge, flat bars). A badge not started
 * yet is one compact line: its art, its name and its goal (the goal sentence carries the number).
 */
function AchievementRow({
  badge,
  onPreviewBadge,
}: {
  badge: AchievementProgress;
  onPreviewBadge: (badge: AchievementProgress) => void;
}) {
  const earned = badge.status === 'EARNED';
  const locked = badge.status === 'NOT_STARTED';
  const pct = Math.min(100, Math.round((badge.current / Math.max(1, badge.target)) * 100));

  if (locked) {
    return (
      <li className="ach-row is-not_started">
        <BadgeArt art={badge.art} variant="tile" locked />
        <div className="ach-row-body">
          <h4>{badge.title}</h4> <p className="ach-row-desc">{badge.description}</p>
        </div>
      </li>
    );
  }

  return (
    <li className={`ach-row is-${badge.status.toLowerCase()}`}>
      <BadgeArt art={badge.art} variant="tile" />
      <div className="ach-row-body">
        <div className="ach-row-top">
          <div>
            <h4>{badge.title}</h4>
            <span className="ach-row-sub">{badge.subtitle}</span>
          </div>
          {earned ? (
            <button type="button" className="ach-replay-btn" onClick={() => onPreviewBadge(badge)}>
              <Sparkles size={15} aria-hidden="true" /> Celebrate
            </button>
          ) : (
            <span className="ach-row-ratio">
              {badge.current.toLocaleString()} / {badge.target.toLocaleString()}
            </span>
          )}
        </div>

        {!earned && (
          <>
            <div className="ach-bar-track" aria-hidden="true">
              <div className="ach-bar-fill" style={{ width: `${pct}%` }} />
            </div>
            <progress className="visually-hidden" aria-label={`${badge.title} progress`} value={badge.current} max={badge.target} />
          </>
        )}

        <p className="ach-row-desc">{badge.description}</p>
      </div>
    </li>
  );
}

export default function AchievementsView({ headingRef, nickname, overview, onPreviewBadge }: AchievementsViewProps) {
  const [filter, setFilter] = useState<FilterTab>('ALL');
  useEffect(() => {
    headingRef.current?.focus();
  }, [headingRef]);
  const { xp, earned, inProgress, notStarted, all, bananaStage } = overview;

  const showEarned = filter === 'ALL' || filter === 'EARNED';
  const showInProgress = filter === 'ALL' || filter === 'IN_PROGRESS';
  const showNotStarted = filter === 'ALL' || filter === 'NOT_STARTED';

  // One card, one level: the learner, the banana stage, and XP with the badge count. Streak, Barya and signs
  // mastered are in the header's stats (M11 part 2, Dec 2).
  return (
    <section aria-labelledby="profile-heading" className="achievements-page">
      <div className="profile-hero">
        <div className="profile-hero-id">
          <Mascot pose="avatar" size={76} />
          <div>
            <h2 id="profile-heading" ref={headingRef} tabIndex={-1}>
              <span className="visually-hidden">Badges and achievements: </span>
              {nickname ?? 'Learner'}
            </h2>
            <p className="profile-sub">
              Banana stage: <strong>{bananaStage.currentTitle}</strong>
              {bananaStage.nextTitle && bananaStage.nextTargetXp !== null
                ? ` · Next: ${bananaStage.nextTitle} at ${bananaStage.nextTargetXp.toLocaleString()} XP`
                : ' · Maximum harvest reached!'}
            </p>
            <p className="profile-totals">
              <strong>{xp.toLocaleString()} XP</strong> · {earned.length} of {all.length} badges
            </p>
          </div>
        </div>
      </div>

      <div className="badge-filters" role="group" aria-label="Filter achievements by status">
        {(
          [
            ['ALL', `All (${all.length})`],
            ['EARNED', `Earned (${earned.length})`],
            ['IN_PROGRESS', `In progress (${inProgress.length})`],
            ['NOT_STARTED', `Yet to start (${notStarted.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            className={`badge-filter-btn${filter === id ? ' is-active' : ''}`}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* The counts are on the filter buttons above; the section heads name the sections only. */}
      {showEarned && (
        <div className="badge-section">
          <h3 className="badge-section-head">
            <CheckCircle2 size={20} aria-hidden="true" /> Earned
          </h3>
          {earned.length === 0 ? (
            <p className="badge-empty">Finish your first lesson, streak goal, or boss challenge to earn your first badge!</p>
          ) : (
            <ul className="ach-list">
              {earned.map((badge) => (
                <AchievementRow key={badge.id} badge={badge} onPreviewBadge={onPreviewBadge} />
              ))}
            </ul>
          )}
        </div>
      )}

      {showInProgress && (
        <div className="badge-section">
          <h3 className="badge-section-head">
            <Clock size={20} aria-hidden="true" /> In progress
          </h3>
          {inProgress.length === 0 ? (
            <p className="badge-empty">No achievements in progress yet — start a lesson, streak, or boss fight!</p>
          ) : (
            <ul className="ach-list">
              {inProgress.map((badge) => (
                <AchievementRow key={badge.id} badge={badge} onPreviewBadge={onPreviewBadge} />
              ))}
            </ul>
          )}
        </div>
      )}

      {showNotStarted && (
        <div className="badge-section">
          <h3 className="badge-section-head">
            <Lock size={20} aria-hidden="true" /> Yet to start
          </h3>
          {notStarted.length === 0 ? (
            <p className="badge-empty">You have started or earned every single achievement in MonkeySign!</p>
          ) : (
            <ul className="ach-list">
              {notStarted.map((badge) => (
                <AchievementRow key={badge.id} badge={badge} onPreviewBadge={onPreviewBadge} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
