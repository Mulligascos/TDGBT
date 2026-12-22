import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { BRAND, formatName, formatDate } from '../utils';
import { SectionLabel, EmptyState, LogoWatermark } from '../components/ui';
import { vsParLabel, vsParColor, parsToArray, totalPar } from '../utils/strokeplay';
import { ChevronDown, ChevronUp, Search, X, Calendar } from 'lucide-react';

// ─── SAFE HELPERS ─────────────────────────────────────────────────────────────
const parseArray = (val) => {
  if (Array.isArray(val)) return val;
  if (!val) return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const parsePars = (pars, round) => {
  if (!pars) return [];
  const obj = typeof pars === 'string' ? (() => {
    try { return JSON.parse(pars); } catch { return null; }
  })() : pars;
  if (!obj || typeof obj !== 'object') return [];
  return parsToArray(obj, round?.starting_hole || 1, round?.total_holes || 18);
};

const getPlayerId = (p) => p?.id ?? p?.player_id;

// ─── PERSONAL BESTS BANNER ────────────────────────────────────────────────────
const PersonalBests = ({ myScores }) => {
  if (myScores.length === 0) return null;

  const best = myScores.reduce((b, s) => s.vs_par < b.vs_par ? s : b, myScores[0]);
  const avg = Math.round(myScores.reduce((a, s) => a + s.vs_par, 0) / myScores.length);
  const total = myScores.length;

  const stats = [
    { label: 'Rounds', value: total, color: BRAND.light },
    {
      label: 'Best Round',
      value: vsParLabel(best.vs_par),
      color: vsParColor(best.vs_par),
    },
    {
      label: 'Avg Score',
      value: vsParLabel(avg),
      color: vsParColor(avg),
    },
  ];

  return (
    <div style={{
      display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 24,
    }}>
      {stats.map(({ label, value, color }) => (
        <div key={label} style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 14, padding: '14px 10px', textAlign: 'center',
        }}>
          <div style={{
            fontSize: 22, fontWeight: 800, color,
            fontFamily: 'Arial, sans-serif', lineHeight: 1, marginBottom: 4,
          }}>{value}</div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>
            {label}
          </div>
        </div>
      ))}
    </div>
  );
};

// ─── HOLE-BY-HOLE GRID ────────────────────────────────────────────────────────
const HoleGrid = ({ scores, pars }) => {
  const holeScores = parseArray(scores);
  if (holeScores.length === 0 || !pars || pars.length === 0) {
    return (
      <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0' }}>
        No hole-by-hole data available
      </div>
    );
  }

  return (
    <div style={{ overflowX: 'auto', marginTop: 12 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            <td style={{ padding: '4px 6px', color: 'var(--text-secondary)', fontWeight: 700, whiteSpace: 'nowrap' }}>
              Hole
            </td>
            {pars.map((_, i) => (
              <td key={i} style={{ padding: '4px 3px', color: 'var(--text-secondary)', textAlign: 'center', fontWeight: 700 }}>
                {i + 1}
              </td>
            ))}
            <td style={{ padding: '4px 6px', color: 'var(--text-secondary)', textAlign: 'right', fontWeight: 700 }}>
              Tot
            </td>
          </tr>
          <tr>
            <td style={{ padding: '3px 6px', color: 'var(--text-secondary)', fontSize: 10 }}>Par</td>
            {pars.map((p, i) => (
              <td key={i} style={{ padding: '3px', color: 'var(--text-secondary)', textAlign: 'center', fontSize: 10 }}>
                {p}
              </td>
            ))}
            <td style={{ padding: '3px 6px', color: 'var(--text-secondary)', textAlign: 'right', fontSize: 10 }}>
              {totalPar(pars)}
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={{ padding: '5px 6px', color: 'var(--text-secondary)', fontWeight: 600 }}>Score</td>
            {pars.map((par, i) => {
              const s = holeScores[i];
              const diff = s != null ? s - par : null;
              return (
                <td key={i} style={{
                  padding: '5px 3px', textAlign: 'center',
                  color: diff == null ? 'var(--text-muted)'
                    : diff < 0 ? '#4ade80'
                    : diff === 0 ? 'var(--text-primary)'
                    : '#f87171',
                  fontWeight: diff != null && diff < 0 ? 700 : 400,
                }}>
                  {s ?? '—'}
                </td>
              );
            })}
            <td style={{
              padding: '5px 6px', textAlign: 'right', fontWeight: 700,
              color: 'var(--text-secondary)',
            }}>
              {holeScores.filter(s => s != null).reduce((a, b) => a + b, 0) || '—'}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

// ─── MATCHPLAY BADGE HELPER ───────────────────────────────────────────────────
const getMatchOutcome = (match, currentUserId) => {
  if (!match) return null;
  const isHalved = !!match.is_halved;
  const isWin = !isHalved && match.winner_id === currentUserId;
  const label = isHalved ? 'HALVED' : isWin ? 'WIN' : 'LOSS';
  const color = isHalved ? '#fbbf24' : isWin ? '#4ade80' : '#f87171';
  const bg = isHalved ? 'rgba(251,191,36,0.12)' : isWin ? 'rgba(74,222,128,0.12)' : 'rgba(248,113,113,0.12)';
  const summary = match.result_summary ? ` ${match.result_summary}` : '';
  return { text: `${label}${summary}`, color, bg };
};

// ─── ROUND HISTORY CARD ───────────────────────────────────────────────────────
const RoundHistoryCard = ({
  score,
  matchFallback,
  currentUserId,
  round,
  course,
  tournament,
  coPlayers,
  allPlayers,
}) => {
  const [expanded, setExpanded] = useState(false);

  const pars = parsePars(course?.pars, round);
  const holeScores = parseArray(score?.scores);

  const calcVsParFromHoles = (holes) => {
    if (!holes.length || !pars.length) return null;
    const regulationHoles = holes.slice(0, pars.length);
    const strokes = regulationHoles.reduce((a, b) => a + (b ?? 0), 0);
    const par = totalPar(pars.slice(0, regulationHoles.length));
    return strokes - par;
  };

  const isProxyFallback = !score && !!matchFallback;
  const opponentId = matchFallback
    ? (matchFallback.player1_id === currentUserId ? matchFallback.player2_id : matchFallback.player1_id)
    : null;
  const opponentScoreRow = isProxyFallback
    ? coPlayers.find(s => s.player_id === opponentId) || coPlayers[0]
    : null;

  const effectiveScore = score || opponentScoreRow;
  const effectiveHoles = parseArray(effectiveScore?.scores);
  const myVsPar = score
    ? (calcVsParFromHoles(holeScores) ?? score.vs_par)
    : (effectiveScore ? (calcVsParFromHoles(effectiveHoles) ?? effectiveScore.vs_par) : 0);

  const computedStrokes = effectiveHoles.length
    ? effectiveHoles.filter(s => s != null).reduce((a, b) => a + b, 0)
    : null;
  const displayStrokes = effectiveScore?.total_strokes ?? computedStrokes ?? '—';

  const others = coPlayers
    .filter(s => s.player_id !== (score?.player_id ?? currentUserId))
    .map((s, idx) => {
      const p = allPlayers.find(pl => getPlayerId(pl) === s.player_id);
      const hs = parseArray(s.scores);
      const vp = calcVsParFromHoles(hs) ?? s.vs_par;
      const strokes = s.total_strokes ?? (hs.length ? hs.filter(x => x != null).reduce((a, b) => a + b, 0) : null);
      return {
        key: s.id || `${s.player_id}-${idx}`,
        name: p?.name || p?.player_name || 'Unknown',
        vs_par: vp,
        total_strokes: strokes,
        holeScores: hs,
        submittedByOther: s.submitted_by && s.submitted_by !== s.player_id,
      };
    })
    .sort((a, b) => (a.vs_par ?? 999) - (b.vs_par ?? 999));

  const outcome = getMatchOutcome(matchFallback, currentUserId);

  return (
    <div style={{
      background: 'var(--bg-card)',
      border: '1px solid var(--border)',
      borderRadius: 16, marginBottom: 10, overflow: 'hidden',
    }}>
      {/* Main row */}
      <div
        onClick={() => setExpanded(e => !e)}
        style={{ padding: '14px 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12 }}
      >
        {/* Score bubble */}
        <div style={{
          width: 52, height: 52, borderRadius: 14, flexShrink: 0,
          background: myVsPar < 0
            ? 'rgba(74,222,128,0.12)' : myVsPar === 0
            ? 'rgba(251,191,36,0.12)' : 'rgba(248,113,113,0.1)',
          border: `1px solid ${vsParColor(myVsPar)}30`,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            fontSize: 18, fontWeight: 800, color: vsParColor(myVsPar),
            fontFamily: 'Arial, sans-serif', lineHeight: 1,
          }}>
            {vsParLabel(myVsPar)}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
            {displayStrokes}
          </div>
        </div>

        {/* Info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
              {course?.name || 'Unknown course'}
            </div>
            {outcome && (
              <span style={{
                fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6,
                color: outcome.color, background: outcome.bg,
              }}>
                {outcome.text}
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {formatDate(round?.scheduled_date)}
            {tournament && (
              <span style={{ marginLeft: 6, color: BRAND.light + '99' }}>· {tournament.name}</span>
            )}
          </div>
          {isProxyFallback && (
            <div style={{ fontSize: 11, color: '#fbbf24', marginTop: 3 }}>
              Opponent-submitted scorecard
            </div>
          )}
          {others.length > 0 && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
              with {others.slice(0, 3).map(o => formatName(o.name)).join(', ')}
              {others.length > 3 && ` +${others.length - 3}`}
            </div>
          )}
        </div>

        {/* Expand toggle */}
        <div style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div style={{
          borderTop: '1px solid var(--border)',
          padding: '12px 16px 16px',
        }}>
          {pars.length > 0 && effectiveHoles.length > 0 ? (
            <HoleGrid scores={effectiveHoles} pars={pars} />
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '4px 0' }}>
              No hole-by-hole data for this round
            </div>
          )}

          {others.length > 0 && (
            <div style={{ marginTop: 16 }}>
              {others.map(o => (
                <div key={o.key} style={{
                  marginBottom: 14, paddingTop: 14,
                  borderTop: '1px solid var(--border)',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                      {formatName(o.name)}
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{o.total_strokes ?? '—'} strokes</span>
                      <span style={{ fontSize: 13, fontWeight: 800, color: vsParColor(o.vs_par), fontFamily: 'Arial, sans-serif' }}>
                        {vsParLabel(o.vs_par)}
                      </span>
                    </div>
                  </div>
                  {pars.length > 0 && o.holeScores.length > 0
                    ? <HoleGrid scores={o.holeScores} pars={pars} />
                    : <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '4px 0' }}>No hole data</div>
                  }
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ─── FILTER BAR ───────────────────────────────────────────────────────────────
const FilterBar = ({ playerFilter, setPlayerFilter, dateFrom, setDateFrom, dateTo, setDateTo, allPlayers, onClear, hasFilters }) => {
  const [showFilters, setShowFilters] = useState(false);

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: showFilters ? 10 : 0 }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <select
            value={playerFilter}
            onChange={e => setPlayerFilter(e.target.value)}
            style={{
              width: '100%', padding: '11px 12px 11px 34px', borderRadius: 12,
              background: 'var(--bg-input)', border: '1px solid var(--border-card)',
              color: playerFilter ? 'white' : 'var(--text-secondary)',
              fontFamily: "'DM Sans', sans-serif", fontSize: 14, outline: 'none',
              appearance: 'none',
            }}
          >
            <option value="" style={{ background: 'var(--bg-nav)', color: 'var(--text-secondary)' }}>Filter by player...</option>
            {allPlayers.map(p => {
              const pid = getPlayerId(p);
              return (
                <option key={pid} value={pid} style={{ background: 'var(--bg-nav)', color: 'var(--text-primary)' }}>
                  {formatName(p.name || p.player_name)}
                </option>
              );
            })}
          </select>
        </div>

        <button
          onClick={() => setShowFilters(s => !s)}
          style={{
            padding: '11px 14px', borderRadius: 12,
            background: showFilters ? 'rgba(74,222,128,0.1)' : 'var(--text-muted)',
            border: showFilters ? '1px solid rgba(74,222,128,0.3)' : '1px solid var(--border)',
            color: showFilters ? BRAND.light : 'var(--text-secondary)',
            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5,
            fontFamily: "'DM Sans', sans-serif", fontSize: 13,
          }}
        >
          <Calendar size={14} /> Dates
        </button>

        {hasFilters && (
          <button onClick={onClear} style={{
            padding: '11px 12px', borderRadius: 12,
            background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
            color: '#f87171', cursor: 'pointer',
          }}>
            <X size={15} />
          </button>
        )}
      </div>

      {showFilters && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 5 }}>From</div>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              style={{
                width: '100%', padding: '10px 12px', borderRadius: 10,
                background: 'var(--bg-input)', border: '1px solid var(--border-card)',
                color: 'var(--text-primary)', fontFamily: "'DM Sans', sans-serif", fontSize: 13, outline: 'none',
                colorScheme: 'dark',
              }}
            />
          </div>
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 5 }}>To</div>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              style={{
                width: '100%', padding: '10px 12px', borderRadius: 10,
                background: 'var(--bg-input)', border: '1px solid var(--border-card)',
                color: 'var(--text-primary)', fontFamily: "'DM Sans', sans-serif", fontSize: 13, outline: 'none',
                colorScheme: 'dark',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

// ─── ACTIVITY CALENDAR ────────────────────────────────────────────────────────
const ActivityCalendar = ({ playedRounds, allScheduledRounds }) => {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const dateMap = {};

  playedRounds.forEach(round => {
    const d = round.scheduled_date;
    if (!d) return;
    if (!dateMap[d]) dateMap[d] = { played: 0, scheduled: false, active: false };
    dateMap[d].played += 1;
  });

  allScheduledRounds.forEach(round => {
    const d = round.scheduled_date;
    if (!d) return;
    if (!dateMap[d]) dateMap[d] = { played: 0, scheduled: false, active: false };
    if (round.status === 'upcoming') dateMap[d].scheduled = true;
    if (round.status === 'active') dateMap[d].active = true;
  });

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
  };

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const dayNames = ['Su','Mo','Tu','We','Th','Fr','Sa'];

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayStr = today.toISOString().split('T')[0];

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div style={{
      background: 'var(--bg-card)', border: '1px solid var(--border)',
      borderRadius: 18, padding: '18px 16px', marginBottom: 24,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <button onClick={prevMonth} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 18, padding: '4px 8px' }}>‹</button>
        <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
          {monthNames[viewMonth]} {viewYear}
        </div>
        <button onClick={nextMonth} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 18, padding: '4px 8px' }}>›</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
        {dayNames.map(d => (
          <div key={d} style={{ textAlign: 'center', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', padding: '4px 0', textTransform: 'uppercase', letterSpacing: 0.5 }}>{d}</div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
        {cells.map((day, idx) => {
          if (!day) return <div key={`empty-${idx}`} />;

          const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const info = dateMap[dateStr];
          const isToday = dateStr === todayStr;
          const hasPlayed = info?.played > 0;
          const isScheduled = info?.scheduled;
          const isActive = info?.active;

          return (
            <div key={dateStr} style={{
              position: 'relative',
              height: 36, borderRadius: 8,
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              background: hasPlayed
                ? 'rgba(74,222,128,0.12)'
                : isActive
                ? 'rgba(74,222,128,0.06)'
                : isScheduled
                ? 'rgba(251,191,36,0.06)'
                : 'transparent',
              border: isToday
                ? `1px solid ${BRAND.light}`
                : isScheduled
                ? '1px solid rgba(251,191,36,0.25)'
                : isActive
                ? '1px solid rgba(74,222,128,0.2)'
                : '1px solid transparent',
            }}>
              <span style={{
                fontSize: 12, fontWeight: isToday || hasPlayed ? 700 : 400,
                color: hasPlayed ? '#4ade80' : isToday ? BRAND.light : isScheduled || isActive ? 'var(--text-secondary)' : 'var(--text-muted)',
                lineHeight: 1,
              }}>
                {day}
              </span>
              {hasPlayed && (
                <span style={{ fontSize: 9, fontWeight: 800, color: '#4ade80', lineHeight: 1, marginTop: 1 }}>
                  {info.played}
                </span>
              )}
              {(isScheduled || isActive) && !hasPlayed && (
                <span style={{ fontSize: 6, lineHeight: 1, marginTop: 1 }}>
                  {isActive ? '🟢' : '🟡'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 16, marginTop: 14, flexWrap: 'wrap' }}>
        {[
          { color: 'rgba(74,222,128,0.4)', label: 'Rounds played' },
          { color: 'rgba(74,222,128,0.2)', label: 'Round active' },
          { color: 'rgba(251,191,36,0.4)', label: 'Round scheduled' },
        ].map(({ color, label }) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{ width: 10, height: 10, borderRadius: 3, background: color }} />
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── MAIN HISTORY PAGE ────────────────────────────────────────────────────────
export const HistoryPage = ({ currentUser, players }) => {
  const currentUserId = getPlayerId(currentUser);
  const [myScores, setMyScores] = useState([]);
  const [completedMatches, setCompletedMatches] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [allRoundScores, setAllRoundScores] = useState([]);
  const [courses, setCourses] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [allScheduledRounds, setAllScheduledRounds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCalendar, setShowCalendar] = useState(false);

  const [playerFilter, setPlayerFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const hasFilters = !!(playerFilter || dateFrom || dateTo);

  const loadHistory = useCallback(async () => {
    if (!currentUserId) return;
    setLoading(true);
    try {
      const [myScoresRes, matchesRes] = await Promise.all([
        supabase
          .from('round_scores')
          .select('*')
          .eq('player_id', currentUserId)
          .order('submitted_at', { ascending: false }),
        supabase
          .from('matches')
          .select('*')
          .eq('status', 'complete')
          .or(`player1_id.eq.${currentUserId},player2_id.eq.${currentUserId}`),
      ]);

      const myScoresData = myScoresRes.data || [];
      const matchesData = matchesRes.data || [];

      const roundIds = [...new Set([
        ...myScoresData.map(s => s.round_id),
        ...matchesData.map(m => m.round_id),
      ].filter(Boolean))];

      if (roundIds.length === 0) {
        setMyScores([]);
        setCompletedMatches([]);
        setLoading(false);
        return;
      }

      const [roundsRes, allScoresRes, coursesRes, tournamentsRes, scheduledRes] = await Promise.allSettled([
        supabase.from('rounds').select('*').in('id', roundIds),
        supabase.from('round_scores').select('*').in('round_id', roundIds),
        supabase.from('courses').select('*'),
        supabase.from('tournaments').select('*'),
        supabase.from('rounds').select('id, scheduled_date, status, tournament_id').not('tournament_id', 'is', null),
      ]);

      setMyScores(myScoresData);
      setCompletedMatches(matchesData);
      setRounds(roundsRes.value?.data || []);
      setAllRoundScores(allScoresRes.value?.data || []);
      setCourses(coursesRes.value?.data || []);
      setTournaments(tournamentsRes.value?.data || []);
      setAllScheduledRounds(scheduledRes.value?.data || []);
    } catch (err) {
      console.error('Error loading history:', err);
    } finally {
      setLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  // Combine personal round_scores entries + opponent-scored completed matches missing a personal row
  const entries = (() => {
    const scoreRoundIds = new Set(myScores.map(s => s.round_id));
    const list = myScores.map(score => ({
      key: score.id,
      round_id: score.round_id,
      sortDate: score.submitted_at || '',
      score,
      matchFallback: completedMatches.find(m => m.round_id === score.round_id) || null,
    }));

    completedMatches.forEach(match => {
      if (!scoreRoundIds.has(match.round_id)) {
        const round = rounds.find(r => r.id === match.round_id);
        list.push({
          key: `match-${match.id}`,
          round_id: match.round_id,
          sortDate: round?.scheduled_date || '',
          score: null,
          matchFallback: match,
        });
      }
    });

    return list;
  })();

  const filteredEntries = entries.filter(entry => {
    const round = rounds.find(r => r.id === entry.round_id);
    if (!round) return false;

    if (dateFrom && round.scheduled_date < dateFrom) return false;
    if (dateTo && round.scheduled_date > dateTo) return false;

    if (playerFilter) {
      const inScores = allRoundScores.some(s => s.round_id === entry.round_id && s.player_id === playerFilter);
      const inMatch = entry.matchFallback && (
        entry.matchFallback.player1_id === playerFilter || entry.matchFallback.player2_id === playerFilter
      );
      if (!inScores && !inMatch) return false;
    }

    return true;
  });

  const clearFilters = () => {
    setPlayerFilter('');
    setDateFrom('');
    setDateTo('');
  };

  const otherPlayers = (players || []).filter(p => getPlayerId(p) !== currentUserId);

  return (
    <div style={pageStyle}>
      <div style={{
        background: 'var(--bg-header)',
        padding: '36px 20px 14px',
        borderBottom: '1px solid var(--border)',
        position: 'relative', overflow: 'hidden',
      }}>
        <LogoWatermark size={110} opacity={0.08} style={{ position: 'absolute', right: -20, top: '50%', transform: 'translateY(-50%)', zIndex: 0 }} />

        <div style={{ maxWidth: 520, margin: '0 auto' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.light, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 4 }}>
            📋 History
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', fontFamily: "'Syne', sans-serif" }}>
            My Rounds
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {formatName(currentUser.name || currentUser.player_name)} · all completed rounds
            </div>
            <button onClick={() => setShowCalendar(c => !c)} style={{
              padding: '6px 12px', borderRadius: 10, cursor: 'pointer',
              background: showCalendar ? BRAND.primary + '40' : 'var(--text-muted)',
              border: showCalendar ? `1px solid ${BRAND.light}50` : '1px solid var(--border)',
              color: showCalendar ? BRAND.light : 'var(--text-secondary)',
              fontFamily: "'DM Sans', sans-serif", fontSize: 12, fontWeight: 600,
              display: 'flex', alignItems: 'center', gap: 5,
            }}>
              📅 {showCalendar ? 'Hide' : 'Calendar'}
            </button>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 520, margin: '0 auto', padding: '24px 20px 0' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
            Loading history...
          </div>
        ) : entries.length === 0 ? (
          <EmptyState
            icon="📋"
            title="No rounds yet"
            subtitle="Your completed rounds will appear here once you've submitted a scorecard"
          />
        ) : (
          <>
            {showCalendar && (
              <ActivityCalendar
                playedRounds={rounds}
                allScheduledRounds={allScheduledRounds}
              />
            )}

            <PersonalBests myScores={myScores} />

            <FilterBar
              playerFilter={playerFilter}
              setPlayerFilter={setPlayerFilter}
              dateFrom={dateFrom}
              setDateFrom={setDateFrom}
              dateTo={dateTo}
              setDateTo={setDateTo}
              allPlayers={otherPlayers}
              onClear={clearFilters}
              hasFilters={hasFilters}
            />

            {hasFilters && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
                {filteredEntries.length} round{filteredEntries.length !== 1 ? 's' : ''} found
              </div>
            )}

            {filteredEntries.length === 0 ? (
              <EmptyState icon="🔍" title="No rounds match" subtitle="Try adjusting your filters" />
            ) : (
              filteredEntries.map(entry => {
                const round = rounds.find(r => r.id === entry.round_id);
                const course = courses.find(c => c.id === round?.course_id);
                const tournament = tournaments.find(t => t.id === round?.tournament_id);
                const coPlayers = allRoundScores.filter(s => s.round_id === entry.round_id);
                return (
                  <RoundHistoryCard
                    key={entry.key}
                    score={entry.score}
                    matchFallback={entry.matchFallback}
                    currentUserId={currentUserId}
                    round={round}
                    course={course}
                    tournament={tournament}
                    coPlayers={coPlayers}
                    allPlayers={players || []}
                  />
                );
              })
            )}
          </>
        )}
      </div>

      <GlobalStyles />
    </div>
  );
};

const pageStyle = {
  minHeight: '100vh',
  background: 'var(--bg-page)',
  fontFamily: "'DM Sans', sans-serif", color: 'var(--text-primary)', paddingBottom: 90,
};

const GlobalStyles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=DM+Sans:wght@400;500;600;700&display=swap');
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'DM Sans', sans-serif; } body { background: var(--bg-base); color: var(--text-primary); }
    button { font-family: 'DM Sans', sans-serif; }
    button:active { transform: scale(0.97); }
    ::-webkit-scrollbar { display: none; }
    input[type="date"]::-webkit-calendar-picker-indicator { filter: invert(0.5); }
  `}</style>
);
