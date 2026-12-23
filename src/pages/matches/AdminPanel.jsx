import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../supabaseClient';
import { BingoAdminSection } from '../BingoPage';
import { BRAND, formatName, formatDate } from '../../utils';
import { Toast, Badge } from '../../components/ui';
import {
  ChevronLeft, ChevronRight, Plus, Check, X, Edit2, Trash2,
  Users, Trophy, MapPin, Megaphone, FileText, Settings, Award, RotateCcw,
  Mail, Send, Clock, AlertCircle, Tag, BarChart2, UserPlus
} from 'lucide-react';
import {
  generatePoolSchedule,
  generateCrossoverSchedule,
  calculatePoolStandings,
  buildFinalsMatchups,
  getOverdueUnplayedMatches,
} from '../../utils/matchplayPools';

// ─── RICH TEXT ────────────────────────────────────────────────────────────────
const renderMarkdown = (text) => {
  if (!text) return null;
  const lines = text.split('\n');
  const elements = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^[-*] /.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*] /.test(lines[i])) {
        items.push(lines[i].replace(/^[-*] /, ''));
        i++;
      }
      elements.push(
        <ul key={i} style={{ paddingLeft: 18, margin: '4px 0' }}>
          {items.map((item, j) => <li key={j} style={{ marginBottom: 2 }}>{inlineMarkdown(item)}</li>)}
        </ul>
      );
      continue;
    }
    if (/^\d+\. /.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\. /, ''));
        i++;
      }
      elements.push(
        <ol key={i} style={{ paddingLeft: 18, margin: '4px 0' }}>
          {items.map((item, j) => <li key={j} style={{ marginBottom: 2 }}>{inlineMarkdown(item)}</li>)}
        </ol>
      );
      continue;
    }
    if (line.trim() === '') {
      elements.push(<div key={i} style={{ height: 6 }} />);
    } else {
      elements.push(<div key={i}>{inlineMarkdown(line)}</div>);
    }
    i++;
  }
  return elements;
};

const inlineMarkdown = (text) => {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*'))
      return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
};

const RichTextToolbar = ({ value, onChange, textareaRef }) => {
  const wrap = (before, after, placeholder) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end   = el.selectionEnd;
    const sel   = value.slice(start, end) || placeholder;
    const next  = value.slice(0, start) + before + sel + after + value.slice(end);
    onChange(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + sel.length);
    }, 0);
  };

  const insertList = (prefix) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const next = value.slice(0, lineStart) + prefix + value.slice(lineStart);
    onChange(next);
    setTimeout(() => { el.focus(); el.setSelectionRange(start + prefix.length, start + prefix.length); }, 0);
  };

  const btnStyle = (active) => ({
    padding: '5px 9px', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 700,
    background: active ? 'rgba(74,222,128,0.15)' : 'var(--text-muted)',
    border: `1px solid ${active ? 'rgba(74,222,128,0.3)' : 'var(--text-muted)'}`,
    color: active ? '#4ade80' : 'var(--text-secondary)',
    fontFamily: "'DM Sans', sans-serif",
  });

  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6, padding: '6px 8px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '10px 10px 0 0', borderBottom: 'none' }}>
      <button type="button" onClick={() => wrap('**', '**', 'bold text')} style={btnStyle(false)}><strong>B</strong></button>
      <button type="button" onClick={() => wrap('*', '*', 'italic text')} style={btnStyle(false)}><em>I</em></button>
      <button type="button" onClick={() => insertList('- ')} style={btnStyle(false)}>• List</button>
      <button type="button" onClick={() => insertList('1. ')} style={btnStyle(false)}>1. List</button>
      <div style={{ width: 1, background: 'var(--bg-input)', margin: '2px 2px' }} />
      <span style={{ fontSize: 10, color: 'var(--text-muted)', alignSelf: 'center', paddingLeft: 4 }}>**bold**  *italic*  - list</span>
    </div>
  );
};

// ─── SHARED PRIMITIVES ────────────────────────────────────────────────────────
const Field = ({ label, children, hint }) => (
  <div style={{ marginBottom: 14 }}>
    {label && <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>{label}</div>}
    {children}
    {hint && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{hint}</div>}
  </div>
);

const inputStyle = {
  width: '100%', padding: '11px 13px', borderRadius: 10,
  background: 'var(--bg-input)', border: '1px solid var(--border-card)',
  color: 'var(--text-primary)', fontFamily: "'DM Sans', sans-serif", fontSize: 14, outline: 'none',
  boxSizing: 'border-box',
};

const Inp = (props) => <input style={inputStyle} {...props} />;
const Sel = ({ children, ...props }) => (
  <select style={{ ...inputStyle, appearance: 'none' }} {...props}>
    {children}
  </select>
);

const Btn = ({ children, onClick, disabled, variant = 'primary', small = false, fullWidth = false }) => {
  const styles = {
    primary: { background: `linear-gradient(135deg, ${BRAND.primary}, ${BRAND.accent})`, border: '1px solid rgba(74,222,128,0.3)', color: '#ffffff' },
    ghost: { background: 'var(--bg-card)', border: '1px solid var(--border-card)', color: 'var(--text-secondary)' },
    danger: { background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', color: '#f87171' },
    warning: { background: 'rgba(251,191,36,0.15)', border: '1px solid rgba(251,191,36,0.4)', color: 'var(--text-primary)' },
  };
  return (
    <button onClick={onClick} disabled={disabled} style={{
      ...(styles[variant] || styles.primary),
      padding: small ? '7px 14px' : '12px 18px',
      borderRadius: small ? 8 : 12,
      fontFamily: "'DM Sans', sans-serif", fontSize: small ? 12 : 14, fontWeight: 600,
      cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
      display: 'inline-flex', alignItems: 'center', gap: 6,
      width: fullWidth ? '100%' : undefined, justifyContent: fullWidth ? 'center' : undefined,
    }}>
      {children}
    </button>
  );
};

const ErrMsg = ({ msg }) => msg ? (
  <div style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: '#f87171', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
    <X size={13} /> {msg}
  </div>
) : null;

const SectionHead = ({ children }) => (
  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 10 }}>{children}</div>
);

const Card = ({ children, onClick, style = {} }) => (
  <div onClick={onClick} style={{
    background: 'var(--bg-card)', border: '1px solid var(--border)',
    borderRadius: 14, padding: '14px 16px', marginBottom: 8,
    cursor: onClick ? 'pointer' : 'default', ...style,
  }}>
    {children}
  </div>
);

const statusColor = { draft: '#94a3b8', upcoming: '#fbbf24', active: '#4ade80', complete: 'var(--text-secondary)', pending: '#fbbf24', approved: '#4ade80', rejected: '#f87171' };

// ─── BACK HEADER ──────────────────────────────────────────────────────────────
const BackHeader = ({ title, onBack }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingTop: 4 }}>
    <button onClick={onBack} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
      <ChevronLeft size={22} />
    </button>
    <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)', fontFamily: "'Syne', sans-serif" }}>{title}</div>
  </div>
);
// ═══════════════════════════════════════════════════════════════════════════════
// SECTION: TOURNAMENTS & MATCHPLAY POOLS
// ═══════════════════════════════════════════════════════════════════════════════

const TournamentForm = ({ existing, courses, onSave, onBack }) => {
  const [form, setForm] = useState({
    name: existing?.name || '',
    format: existing?.format || 'strokeplay',
    start_date: existing?.start_date || '',
    end_date: existing?.end_date || '',
    description: existing?.description || '',
    count_rounds: existing?.count_rounds || 6,
    status: existing?.status || 'draft',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const handleSave = async () => {
    if (!form.name.trim() || !form.start_date) { setError('Name and start date are required.'); return; }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      format: form.format,
      start_date: form.start_date,
      end_date: form.end_date || null,
      description: form.description,
      count_rounds: form.count_rounds,
      status: form.status,
    };
    const { data, error: err } = existing
      ? await supabase.from('tournaments').update(payload).eq('id', existing.id).select().single()
      : await supabase.from('tournaments').insert(payload).select().single();
    setSaving(false);
    if (err) { setError(err.message); return; }
    onSave(data);
  };

  return (
    <div>
      <BackHeader title={existing ? 'Edit Tournament' : 'New Tournament'} onBack={onBack} />
      <Field label="Name">
        <Inp value={form.name} onChange={e => f('name', e.target.value)} placeholder="e.g. Winter League 2026" />
      </Field>
      <Field label="Format">
        <Sel value={form.format} onChange={e => f('format', e.target.value)}>
          <option value="strokeplay" style={{ background: 'var(--bg-nav)' }}>Stroke Play</option>
          <option value="matchplay" style={{ background: 'var(--bg-nav)' }}>Match Play (Pools + Finals)</option>
          <option value="mixed" style={{ background: 'var(--bg-nav)' }}>Mixed</option>
        </Sel>
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Start Date">
          <Inp type="date" value={form.start_date} onChange={e => f('start_date', e.target.value)} />
        </Field>
        <Field label="End Date">
          <Inp type="date" value={form.end_date} onChange={e => f('end_date', e.target.value)} />
        </Field>
      </div>
      {form.format !== 'matchplay' && (
        <Field label="Best rounds to count">
          <Inp type="number" min={1} max={20} value={form.count_rounds} onChange={e => f('count_rounds', parseInt(e.target.value) || 6)} />
        </Field>
      )}
      <Field label="Status">
        <Sel value={form.status} onChange={e => f('status', e.target.value)}>
          <option value="draft" style={{ background: 'var(--bg-nav)' }}>🔒 Draft (admin only)</option>
          <option value="upcoming" style={{ background: 'var(--bg-nav)' }}>Upcoming</option>
          <option value="active" style={{ background: 'var(--bg-nav)' }}>Active</option>
          <option value="complete" style={{ background: 'var(--bg-nav)' }}>Complete</option>
        </Sel>
      </Field>
      <Field label="Description (optional)">
        <textarea value={form.description} onChange={e => f('description', e.target.value)} placeholder="Short description..." rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
      </Field>
      <ErrMsg msg={error} />
      <Btn fullWidth onClick={handleSave} disabled={saving}>
        <Check size={15} />{saving ? 'Saving...' : 'Save Tournament'}
      </Btn>
    </div>
  );
};

const RoundForm = ({ tournament, courses, existing, onSave, onBack }) => {
  const [form, setForm] = useState({
    course_id: existing?.course_id || courses[0]?.id || '',
    scheduled_date: existing?.scheduled_date || '',
    total_holes: existing?.total_holes || 18,
    starting_hole: existing?.starting_hole || 1,
    status: existing?.status || 'upcoming',
    round_type: existing?.round_type || 'pool',
    notes: existing?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const handleSave = async () => {
    if (!form.scheduled_date || !form.course_id) { setError('Date and course are required.'); return; }
    setSaving(true);
    const payload = {
      tournament_id: tournament.id,
      course_id: form.course_id,
      scheduled_date: form.scheduled_date,
      total_holes: parseInt(form.total_holes),
      starting_hole: parseInt(form.starting_hole),
      status: form.status,
      round_type: form.round_type,
      scoring_format: tournament.format === 'matchplay' ? 'matchplay' : 'strokeplay',
      notes: form.notes || null,
    };
    const { data, error: err } = existing
      ? await supabase.from('rounds').update(payload).eq('id', existing.id).select().single()
      : await supabase.from('rounds').insert(payload).select().single();
    setSaving(false);
    if (err) { setError(err.message); return; }
    onSave(data);
  };

  return (
    <div>
      <BackHeader title={existing ? 'Edit Round' : `New Round — ${tournament.name}`} onBack={onBack} />
      <Field label="Course">
        <Sel value={form.course_id} onChange={e => f('course_id', e.target.value)}>
          {courses.map(c => <option key={c.id} value={c.id} style={{ background: 'var(--bg-nav)' }}>{c.name}</option>)}
        </Sel>
      </Field>
      <Field label="Date">
        <Inp type="date" value={form.scheduled_date} onChange={e => f('scheduled_date', e.target.value)} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Holes">
          <Sel value={form.total_holes} onChange={e => f('total_holes', e.target.value)}>
            <option value={9} style={{ background: 'var(--bg-nav)' }}>9 holes</option>
            <option value={18} style={{ background: 'var(--bg-nav)' }}>18 holes</option>
          </Sel>
        </Field>
        <Field label="Starting Hole">
          <Sel value={form.starting_hole} onChange={e => f('starting_hole', e.target.value)}>
            {Array.from({ length: 10 }, (_, i) => <option key={i + 1} value={i + 1} style={{ background: 'var(--bg-nav)' }}>Hole {i + 1}</option>)}
          </Sel>
        </Field>
      </div>
      {tournament.format === 'matchplay' && (
        <Field label="Round Stage">
          <Sel value={form.round_type} onChange={e => f('round_type', e.target.value)}>
            <option value="pool" style={{ background: 'var(--bg-nav)' }}>Pool Round (Rounds 1–12)</option>
            <option value="finals" style={{ background: 'var(--bg-nav)' }}>🏆 Finals Round (Round 13)</option>
          </Sel>
        </Field>
      )}
      <Field label="Status">
        <Sel value={form.status} onChange={e => f('status', e.target.value)}>
          <option value="upcoming" style={{ background: 'var(--bg-nav)' }}>Upcoming</option>
          <option value="active" style={{ background: 'var(--bg-nav)' }}>Active</option>
          <option value="complete" style={{ background: 'var(--bg-nav)' }}>Complete</option>
        </Sel>
      </Field>
      <Field label="Notes (optional)">
        <Inp value={form.notes} onChange={e => f('notes', e.target.value)} placeholder="e.g. All members welcome" />
      </Field>
      <ErrMsg msg={error} />
      <Btn fullWidth onClick={handleSave} disabled={saving}>
        <Check size={15} />{saving ? 'Saving...' : 'Save Round'}
      </Btn>
    </div>
  );
};

// ─── MATCHPLAY POOLS & FIXTURES PANEL ─────────────────────────────────────────
const MatchplayPoolsManager = ({ tournament, rounds, players, onRefresh, showToast,
  onForceSyncStandings, syncingStandings = false, syncSummary = '', }) => {
  const [pools, setPools] = useState([]);
  const [poolPlayers, setPoolPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [poolCount, setPoolCount] = useState(3);
  const [addingToPool, setAddingToPool] = useState({});
  const [viewingMatchesRound, setViewingMatchesRound] = useState(null);

  const loadMatchplayData = useCallback(async () => {
    setLoading(true);
    const [{ data: pData }, { data: mData }] = await Promise.all([
      supabase.from('pools').select('*').eq('tournament_id', tournament.id).order('name'),
      supabase.from('matches').select('*').eq('tournament_id', tournament.id),
    ]);
    setPools(pData || []);
    setMatches(mData || []);
    if (pData && pData.length > 0) {
      const { data: ppData } = await supabase
        .from('pool_players')
        .select('*')
        .in('pool_id', pData.map(p => p.id));
      setPoolPlayers(ppData || []);
    } else {
      setPoolPlayers([]);
    }
    setLoading(false);
  }, [tournament.id]);

  useEffect(() => { loadMatchplayData(); }, [loadMatchplayData]);

  const activePlayers = (players || []).filter(p => (p.status || p.player_status) === 'Active');
  const assignedPlayerIds = new Set(poolPlayers.map(pp => pp.player_id));
  const unassignedPlayers = activePlayers.filter(p => !assignedPlayerIds.has(p.id));

  const handleAutoCreatePools = async () => {
    if (pools.length > 0 && !window.confirm('This will reset existing pools and scheduled matches for this tournament. Continue?')) {
      return;
    }
    setWorking(true);
    await supabase.from('matches').delete().eq('tournament_id', tournament.id);
    await supabase.from('pools').delete().eq('tournament_id', tournament.id);

    const names = Array.from({ length: poolCount }, (_, i) => `Pool ${String.fromCharCode(65 + i)}`);
    const { data: createdPools, error: pErr } = await supabase
      .from('pools')
      .insert(names.map(name => ({ tournament_id: tournament.id, name })))
      .select();

    if (pErr || !createdPools) {
      showToast(pErr?.message || 'Error creating pools', 'error');
      setWorking(false);
      return;
    }

    const sortedByTag = [...activePlayers].sort((a, b) => (a.bagTag ?? 999) - (b.bagTag ?? 999));
    const assignments = [];
    sortedByTag.forEach((player, idx) => {
      const cycle = Math.floor(idx / poolCount);
      const pos = idx % poolCount;
      const poolIdx = cycle % 2 === 0 ? pos : (poolCount - 1 - pos);
      assignments.push({ pool_id: createdPools[poolIdx].id, player_id: player.id });
    });

    if (assignments.length > 0) {
      await supabase.from('pool_players').insert(assignments);
    }
    await loadMatchplayData();
    setWorking(false);
    showToast(`Created ${poolCount} pools with ${sortedByTag.length} players`);
  };

  const handleAddPool = async () => {
    const nextLetter = String.fromCharCode(65 + pools.length);
    setWorking(true);
    await supabase.from('pools').insert({ tournament_id: tournament.id, name: `Pool ${nextLetter}` });
    await loadMatchplayData();
    setWorking(false);
    showToast(`Added Pool ${nextLetter}`);
  };

  const handleAddPlayerToPool = async (poolId) => {
    const playerId = addingToPool[poolId];
    if (!playerId) return;
    setWorking(true);
    const { error } = await supabase.from('pool_players').insert({ pool_id: poolId, player_id: playerId });
    if (error) showToast(error.message, 'error');
    else {
      setAddingToPool(prev => ({ ...prev, [poolId]: '' }));
      await loadMatchplayData();
      showToast('Player added to pool');
    }
    setWorking(false);
  };

  const handleRemovePlayerFromPool = async (poolPlayerId) => {
    setWorking(true);
    await supabase.from('pool_players').delete().eq('id', poolPlayerId);
    await loadMatchplayData();
    setWorking(false);
    showToast('Player removed from pool');
  };

  const handleMovePlayer = async (poolPlayerId, newPoolId) => {
    setWorking(true);
    await supabase.from('pool_players').update({ pool_id: newPoolId }).eq('id', poolPlayerId);
    await loadMatchplayData();
    setWorking(false);
    showToast('Player moved');
  };

const handleGenerate12Rounds = async () => {
    const poolRounds = rounds.filter(r => r.round_type !== 'finals').slice(0, 12);
    if (poolRounds.length < 12) {
      showToast(`Please add ${12 - poolRounds.length} more pool rounds first (${poolRounds.length}/12 scheduled)`, 'error');
      return;
    }
    if (pools.length === 0) {
      showToast('Create pools and assign players first', 'error');
      return;
    }

    const finalsRoundIds = new Set(
      rounds.filter(r => r.round_type === 'finals').map(r => r.id)
    );
    const existingNonFinalsMatches = matches.filter(m => !finalsRoundIds.has(m.round_id));

    if (
      existingNonFinalsMatches.length > 0 &&
      !window.confirm('Regenerate all 12 pool rounds (including crossover matches)? Existing pool match results will be overwritten.')
    ) {
      return;
    }

    setWorking(true);

    // Delete existing pool & crossover matches, keeping any Finals round matches untouched
    for (const r of poolRounds) {
      const { error: delErr } = await supabase
        .from('matches')
        .delete()
        .eq('tournament_id', tournament.id)
        .eq('round_id', r.id);
      if (delErr) {
        showToast(delErr.message, 'error');
        setWorking(false);
        return;
      }
    }

    const matchRows = [];
    const poolMemberLists = pools.map(pool =>
      poolPlayers.filter(pp => pp.pool_id === pool.id).map(pp => pp.player_id)
    );

    // 1. Regular intra-pool round-robin matches
    pools.forEach((pool, poolIdx) => {
      const pIds = poolMemberLists[poolIdx];
      const schedule = generatePoolSchedule(pIds, 12);
      schedule.forEach((roundPairings, roundIdx) => {
        const round = poolRounds[roundIdx];
        roundPairings.forEach(([p1, p2]) => {
          matchRows.push({
            tournament_id: tournament.id,
            round_id: round.id,
            pool_id: pool.id,
            player1_id: p1,
            player2_id: p2,
            match_label: pool.name,
            status: 'scheduled',
          });
        });
      });
    });

    // 2. Crossover matches pairing players who had a bye that round
    const crossoverByRound = generateCrossoverSchedule(pools, poolMemberLists, 12);
    crossoverByRound.forEach((roundCrossovers, roundIdx) => {
      const round = poolRounds[roundIdx];
      roundCrossovers.forEach(cx => {
        matchRows.push({
          tournament_id: tournament.id,
          round_id: round.id,
          pool_id: null,
          player1_id: cx.player1_id,
          player2_id: cx.player2_id,
          match_label: cx.match_label,
          status: 'scheduled',
        });
      });
    });

    if (matchRows.length > 0) {
      const { error } = await supabase.from('matches').insert(matchRows);
      if (error) {
        showToast(error.message, 'error');
        setWorking(false);
        return;
      }
    }

    await loadMatchplayData();
    onRefresh?.();
    setWorking(false);
    showToast(`Generated ${matchRows.length} matches (pools + crossover) across 12 rounds!`);
  };
	
const handleConfirmNoShow = async (match, absentPlayerId) => {
  const presentPlayerId = match.player1_id === absentPlayerId ? match.player2_id : match.player1_id;
  setWorking(true);
  const { error } = await supabase
    .from('matches')
    .update({
      winner_id: presentPlayerId,
      no_show_player_id: absentPlayerId,
      is_halved: false,
      status: 'complete',
      result_summary: 'Win by No-Show',
    })
    .eq('id', match.id);
  setWorking(false);
  if (error) { showToast(error.message, 'error'); return; }
  await loadMatchplayData();
  onRefresh?.();
  showToast('No-show confirmed (4 pts winner / 0 pts no-show)');
};

const handleClearNoShowReport = async (matchId) => {
  setWorking(true);
  const { error } = await supabase
    .from('matches')
    .update({
      no_show_reported_by: null,
      no_show_reported_at: null,
      no_show_note: null,
    })
    .eq('id', matchId);
  setWorking(false);
  if (error) { showToast(error.message, 'error'); return; }
  await loadMatchplayData();
  showToast('No-show report cleared');
};
  const handleGenerateFinals = async () => {
    const finalsRound = rounds.find(r => r.round_type === 'finals') || rounds[12];
    if (!finalsRound) {
      showToast('Add a 13th round (or mark a round as Finals) first!', 'error');
      return;
    }
    if (matches.some(m => m.round_id === finalsRound.id) && !window.confirm('Regenerate Finals matchups?')) {
      return;
    }

    setWorking(true);
    await supabase.from('rounds').update({ round_type: 'finals' }).eq('id', finalsRound.id);
    await supabase.from('matches').delete().eq('round_id', finalsRound.id);

    const standings = calculatePoolStandings(pools, poolPlayers, matches, players || []);
    const matchups = buildFinalsMatchups(standings);
    const rows = matchups.map(m => ({
      tournament_id: tournament.id,
      round_id: finalsRound.id,
      pool_id: null,
      player1_id: m.player1_id,
      player2_id: m.player2_id,
      match_label: m.match_label,
      status: 'scheduled',
    }));

    if (rows.length > 0) {
      const { error } = await supabase.from('matches').insert(rows);
      if (error) {
        showToast(error.message, 'error');
        setWorking(false);
        return;
      }
    }
    await loadMatchplayData();
    onRefresh?.();
    setWorking(false);
    showToast(`Generated ${rows.length} Finals matchups!`);
  };

  if (loading) {
    return <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>Loading pools & matches...</div>;
  }

  const poolRoundsCount = rounds.filter(r => r.round_type !== 'finals').length;
  const finalsRound = rounds.find(r => r.round_type === 'finals') || rounds[12];
  const poolMatchesCount = matches.filter(m => m.pool_id).length;
  const finalsMatchesCount = finalsRound ? matches.filter(m => m.round_id === finalsRound.id).length : 0;


  return (
    <div style={{ marginTop: 22, marginBottom: 22 }}>
      <SectionHead>Pools & Round-Robin Setup</SectionHead>
		
{onForceSyncStandings && (
        <div style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          padding: '14px 16px',
          marginBottom: 16,
        }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}>
            <div>
              <div style={{
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--text-primary)',
                fontFamily: "'Syne', sans-serif",
              }}>
                Standings & Match Sync
              </div>
              <div style={{
                fontSize: 11,
                color: 'var(--text-muted)',
                marginTop: 2,
              }}>
                Checks submitted round scores against matches and refreshes pool tables
              </div>
            </div>

            <button
              onClick={onForceSyncStandings}
              disabled={syncingStandings}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 700,
                background: 'rgba(74,222,128,0.12)',
                border: '1px solid rgba(74,222,128,0.3)',
                color: '#4ade80',
                cursor: syncingStandings ? 'not-allowed' : 'pointer',
                opacity: syncingStandings ? 0.6 : 1,
                whiteSpace: 'nowrap',
              }}
            >
              {syncingStandings ? 'Syncing...' : '↻ Force Recalculate'}
            </button>
          </div>

          {syncSummary && (
            <div style={{
              marginTop: 10,
              padding: '8px 12px',
              borderRadius: 10,
              background: 'rgba(74,222,128,0.08)',
              border: '1px solid rgba(74,222,128,0.2)',
              fontSize: 12,
              color: '#4ade80',
            }}>
              {syncSummary}
            </div>
          )}
        </div>
      )}
      {/* Step 1: Auto-seed pools */}
      <Card style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
          1. Pool Divisions ({poolPlayers.length} / {activePlayers.length} active players assigned)
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 12 }}>
          Auto-seed active players by bag tag into balanced pools, or adjust pools manually below.
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            value={poolCount}
            onChange={e => setPoolCount(parseInt(e.target.value))}
            style={{ ...inputStyle, width: 120, padding: '8px 10px', fontSize: 13 }}
          >
            {[2, 3, 4, 5, 6].map(n => (
              <option key={n} value={n} style={{ background: 'var(--bg-nav)' }}>{n} Pools</option>
            ))}
          </select>
          <Btn small onClick={handleAutoCreatePools} disabled={working}>
            {working ? 'Working...' : 'Auto-Seed Pools'}
          </Btn>
          <Btn small variant="ghost" onClick={handleAddPool} disabled={working}>
            <Plus size={13} /> Add Pool
          </Btn>
        </div>
      </Card>

      {/* Pool list */}
      {pools.map(pool => {
        const members = poolPlayers
          .filter(pp => pp.pool_id === pool.id)
          .map(pp => ({ ...pp, player: players.find(p => p.id === pp.player_id) }))
          .sort((a, b) => (a.player?.name || '').localeCompare(b.player?.name || ''));

        return (
          <Card key={pool.id} style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: BRAND.light }}>{pool.name}</div>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{members.length} players</span>
            </div>

            {members.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>No players in this pool yet</div>
            ) : (
              members.map(m => (
                <div key={m.id} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '6px 0', borderBottom: '1px solid var(--border)',
                }}>
                  <span style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                    {formatName(m.player?.name || 'Unknown')}
                    {m.player?.bagTag && <span style={{ fontSize: 11, color: '#fbbf24', marginLeft: 6 }}>#{m.player.bagTag}</span>}
                  </span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {pools.length > 1 && (
                      <select
                        value={pool.id}
                        onChange={e => handleMovePlayer(m.id, e.target.value)}
                        style={{
                          padding: '3px 6px', borderRadius: 6, fontSize: 11,
                          background: 'var(--bg-input)', border: '1px solid var(--border)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {pools.map(p => (
                          <option key={p.id} value={p.id} style={{ background: 'var(--bg-nav)' }}>{p.name}</option>
                        ))}
                      </select>
                    )}
                    <button
                      onClick={() => handleRemovePlayerFromPool(m.id)}
                      style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 2 }}
                      title="Remove from pool"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}

            {unassignedPlayers.length > 0 && (
              <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                <select
                  value={addingToPool[pool.id] || ''}
                  onChange={e => setAddingToPool(prev => ({ ...prev, [pool.id]: e.target.value }))}
                  style={{ ...inputStyle, padding: '7px 10px', fontSize: 12 }}
                >
                  <option value="" style={{ background: 'var(--bg-nav)' }}>+ Add unassigned player...</option>
                  {unassignedPlayers.map(p => (
                    <option key={p.id} value={p.id} style={{ background: 'var(--bg-nav)' }}>
                      {formatName(p.name)}
                    </option>
                  ))}
                </select>
                <Btn small onClick={() => handleAddPlayerToPool(pool.id)} disabled={!addingToPool[pool.id] || working}>
                  Add
                </Btn>
              </div>
            )}
          </Card>
        );
      })}
const NoShowQueue = ({ matches, rounds, players, currentUser, working, setWorking, onDone, showToast }) => {
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [absentChoice, setAbsentChoice] = useState(''); // playerId | 'BOTH'
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);

  const completeRoundIds = new Set(
    rounds.filter(r => r.status === 'complete').map(r => r.id)
  );
  const roundMap = Object.fromEntries(rounds.map((r, i) => [r.id, { ...r, roundNumber: i + 1 }]));
  const playerName = (id) => formatName(players.find(p => p.id === id)?.name || 'Unknown');

  const unplayedInCompletedRounds = matches.filter(
    m => completeRoundIds.has(m.round_id) && m.status !== 'complete'
  );

  if (unplayedInCompletedRounds.length === 0) return null;

  const openReview = (match) => {
    setSelectedMatch(match);
    setAbsentChoice(match.player1_id);
    setNotes(match.no_show_note || '');
    setConfirming(false);
  };

  const handleValidate = async () => {
    if (!selectedMatch || !absentChoice) return;
    setWorking(true);

    const isDouble = absentChoice === 'BOTH';
    const absentId = isDouble ? null : absentChoice;
    const presentId = isDouble
      ? null
      : (selectedMatch.player1_id === absentId ? selectedMatch.player2_id : selectedMatch.player1_id);

    const p1Points = isDouble ? 0 : (selectedMatch.player1_id === presentId ? 4 : 0);
    const p2Points = isDouble ? 0 : (selectedMatch.player2_id === presentId ? 4 : 0);

    const { error } = await supabase
      .from('matches')
      .update({
        status: 'complete',
        winner_id: presentId,
        no_show_player_id: absentId,
        is_halved: false,
        resolution_type: isDouble ? 'double_no_show' : 'no_show',
        player1_points: p1Points,
        player2_points: p2Points,
        result_summary: isDouble ? 'Double No-Show (0/0)' : 'Win by No-Show',
        admin_notes: notes.trim() || null,
        resolved_by: currentUser?.id || null,
        resolved_at: new Date().toISOString(),
      })
      .eq('id', selectedMatch.id);

    setWorking(false);
    if (error) {
      showToast(error.message, 'error');
      return;
    }

    setConfirming(false);
    setSelectedMatch(null);
    showToast(
      isDouble
        ? 'Double no-show saved (0 pts each)'
        : `Saved: ${playerName(presentId)} awarded 4 pts, ${playerName(absentId)} 0 pts`
    );
    await onDone();
  };

  return (
    <Card style={{ marginBottom: 12, border: '1px solid rgba(251,191,36,0.35)' }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#fbbf24', marginBottom: 6 }}>
        ⚠️ Unplayed Matches in Completed Rounds ({unplayedInCompletedRounds.length})
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10 }}>
        Validate forfeits and assign points (winner 4 pts, no-show 0 pts).
      </div>

      {unplayedInCompletedRounds.map(m => {
        const r = roundMap[m.round_id];
        const daysSinceRound = r?.scheduled_date
          ? Math.floor((Date.now() - new Date(r.scheduled_date)) / 86400000)
          : null;
        return (
          <div
            key={m.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              padding: '8px 0',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                {playerName(m.player1_id)} vs {playerName(m.player2_id)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Round {r?.roundNumber || '?'} · {m.match_label || 'Pool'}
                {m.no_show_reported_by ? ' · Reported' : ''}
                {daysSinceRound != null ? ` · ${daysSinceRound}d ago` : ''}
              </div>
            </div>
            <Btn small variant="warning" disabled={working} onClick={() => openReview(m)}>
              Validate
            </Btn>
          </div>
        );
      })}

      {selectedMatch && (
        <div
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 12,
            background: 'var(--bg-input)',
            border: '1px solid var(--border-card)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
            Confirm No-Show: {playerName(selectedMatch.player1_id)} vs {playerName(selectedMatch.player2_id)}
          </div>
          {[
            { val: selectedMatch.player1_id, txt: `${playerName(selectedMatch.player1_id)} no-show → 0 / 4 pts` },
            { val: selectedMatch.player2_id, txt: `${playerName(selectedMatch.player2_id)} no-show → 4 / 0 pts` },
            { val: 'BOTH', txt: 'Both no-show → 0 / 0 pts' },
          ].map(opt => (
            <label
              key={opt.val}
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                fontSize: 12,
                marginBottom: 6,
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="noshow-choice"
                checked={absentChoice === opt.val}
                onChange={() => {
                  setAbsentChoice(opt.val);
                  setConfirming(false);
                }}
              />
              {opt.txt}
            </label>
          ))}
          <Inp
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Optional admin note (e.g. confirmed via captain)"
            style={{ marginTop: 6, marginBottom: 10, padding: '8px 10px', fontSize: 12 }}
          />
          {!confirming ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn small disabled={working} onClick={() => setConfirming(true)}>
                Approve & Assign Points
              </Btn>
              <Btn small variant="ghost" disabled={working} onClick={() => setSelectedMatch(null)}>
                Cancel
              </Btn>
            </div>
          ) : (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(251,191,36,0.12)',
                border: '1px solid rgba(251,191,36,0.35)',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#fbbf24', marginBottom: 8 }}>
                {absentChoice === 'BOTH'
                  ? `Confirm double no-show: ${playerName(selectedMatch.player1_id)} (0 pts) & ${playerName(selectedMatch.player2_id)} (0 pts)?`
                  : `Confirm: ${playerName(selectedMatch.player1_id === absentChoice ? selectedMatch.player2_id : selectedMatch.player1_id)} gets 4 pts, ${playerName(absentChoice)} gets 0 pts?`}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Btn small variant="warning" disabled={working} onClick={handleValidate}>
                  {working ? 'Saving...' : 'Yes, Save Result'}
                </Btn>
                <Btn small variant="ghost" disabled={working} onClick={() => setConfirming(false)}>
                  Back
                </Btn>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
};

		
      {/* Step 2 & 3: Generate 12-Round Schedule & Finals */}
      <Card style={{ marginTop: 12 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
          2. Generate Matches
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 12, lineHeight: 1.5 }}>
          • Pool rounds scheduled: <strong>{Math.min(poolRoundsCount, 12)}/12</strong> ({poolMatchesCount} matches generated)
          <br />
          • Finals round (Round 13): <strong>{finalsRound ? 'Ready' : 'Not added yet'}</strong> ({finalsMatchesCount} finals matches)
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn small onClick={handleGenerate12Rounds} disabled={working || pools.length === 0}>
            Generate 12-Round Schedule
          </Btn>
          <Btn small variant="warning" onClick={handleGenerateFinals} disabled={working || poolMatchesCount === 0}>
            🏆 Seed Round 13 Finals
          </Btn>
        </div>

        {/* Quick fixture preview per round */}
        {matches.length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
              Inspect Scheduled Matches by Round
            </div>
            <select
              value={viewingMatchesRound || ''}
              onChange={e => setViewingMatchesRound(e.target.value)}
              style={{ ...inputStyle, padding: '8px 10px', fontSize: 12, marginBottom: 8 }}
            >
              <option value="" style={{ background: 'var(--bg-nav)' }}>Select a round to view matchups...</option>
              {rounds.map((r, i) => (
                <option key={r.id} value={r.id} style={{ background: 'var(--bg-nav)' }}>
                  Round {i + 1} ({formatDate(r.scheduled_date)}) {r.round_type === 'finals' ? '— FINALS' : ''}
                </option>
              ))}
            </select>

            {viewingMatchesRound && (
              <div>
                {matches
                  .filter(m => m.round_id === viewingMatchesRound)
                  .map(m => {
                    const p1 = players.find(p => p.id === m.player1_id);
                    const p2 = players.find(p => p.id === m.player2_id);
                    const pool = pools.find(pl => pl.id === m.pool_id);
                    return (
                      <div key={m.id} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '6px 8px', fontSize: 12, borderBottom: '1px solid var(--border)',
                      }}>
                        <span style={{ color: 'var(--text-primary)' }}>
                          {formatName(p1?.name || 'TBD')} <strong>vs</strong> {formatName(p2?.name || 'TBD')}
                        </span>
                        <span style={{ fontSize: 11, color: BRAND.light }}>
                          {m.match_label || pool?.name || ''}
                          {m.status === 'complete' ? ` · ${m.result_summary}` : ''}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
};

const TournamentsSection = ({ tournaments, rounds, courses, players, onRefresh, showToast, onForceSyncStandings, syncingStandings, syncSummary }) => {
  const [view, setView] = useState('list');
  const [selected, setSelected] = useState(null);
  const [selectedRound, setSelectedRound] = useState(null);
  const [localT, setLocalT] = useState(tournaments);
  const [localR, setLocalR] = useState(rounds);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setLocalT(tournaments); setLocalR(rounds); }, [
    tournaments.map(t => t.id).join(','),
    rounds.map(r => r.id).join(','),
  ]);

  const tRounds = (tid) => localR.filter(r => r.tournament_id === tid).sort((a, b) => new Date(a.scheduled_date) - new Date(b.scheduled_date));

  if (view === 'new-t') return <TournamentForm courses={courses} onBack={() => setView('list')} onSave={t => { setLocalT(p => [t, ...p]); setView('list'); showToast('Tournament created'); onRefresh(); }} />;
  if (view === 'edit-t' && selected) return <TournamentForm existing={selected} courses={courses} onBack={() => setView('detail')} onSave={t => { setLocalT(p => p.map(x => x.id === t.id ? t : x)); setSelected(t); setView('detail'); showToast('Tournament updated'); onRefresh(); }} />;
  if (view === 'new-r' && selected) return <RoundForm tournament={selected} courses={courses} onBack={() => setView('detail')} onSave={r => { setLocalR(p => [...p, r]); setView('detail'); showToast('Round added'); onRefresh(); }} />;
  if (view === 'edit-r' && selected && selectedRound) return <RoundForm tournament={selected} courses={courses} existing={selectedRound} onBack={() => setView('detail')} onSave={r => { setLocalR(p => p.map(x => x.id === r.id ? r : x)); setView('detail'); showToast('Round updated'); onRefresh(); }} />;

  if (view === 'detail' && selected) {
    const t = localT.find(x => x.id === selected.id) || selected;
    const rs = tRounds(t.id);
    return (
      <div>
        <BackHeader title={t.name} onBack={() => setView('list')} />
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <Badge label={t.status} color={statusColor[t.status]} />
          <Badge label={t.format} color="rgba(255,255,255,0.3)" />
          {t.start_date && <Badge label={formatDate(t.start_date)} color="rgba(255,255,255,0.3)" />}
        </div>
        {t.description && <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>{t.description}</div>}
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          <Btn small variant="ghost" onClick={() => setView('edit-t')}><Edit2 size={13} /> Edit</Btn>
          <Btn small variant="primary" onClick={() => setView('new-r')}><Plus size={13} /> Add Round</Btn>
        </div>

        {t.format === 'matchplay' && (
          <MatchplayPoolsManager
            tournament={t}
            rounds={rs}
            players={players || []}
            onRefresh={onRefresh}
            showToast={showToast}
			onForceSyncStandings={onForceSyncStandings}
      		syncingStandings={syncingStandings}
      		syncSummary={syncSummary}
          />
        )}

        <SectionHead>Rounds ({rs.length})</SectionHead>
        {rs.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>No rounds yet</div>}
        {rs.map((r, idx) => {
          const c = courses.find(x => x.id === r.course_id);
          return (
            <Card key={r.id} onClick={() => { setSelectedRound(r); setView('edit-r'); }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                    Round {idx + 1} · {c?.name || 'Unknown course'}
                    {r.round_type === 'finals' && <span style={{ marginLeft: 6, fontSize: 11, color: '#fbbf24' }}>🏆 Finals</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{formatDate(r.scheduled_date)} · {r.total_holes} holes</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Badge label={r.status} color={statusColor[r.status]} />
                  <ChevronRight size={15} color="var(--text-muted)" />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <SectionHead>Tournaments</SectionHead>
        <Btn small onClick={() => setView('new-t')}><Plus size={13} /> New</Btn>
      </div>
      {localT.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>No tournaments yet</div>}
      {localT.map(t => (
        <Card key={t.id} onClick={() => { setSelected(t); setView('detail'); }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: t.status === 'draft' ? 'var(--text-muted)' : 'var(--text-primary)' }}>{t.name}</div>
				                {t.status === 'draft' && (
                  <span style={{
                    fontSize: 10, fontWeight: 700, color: '#94a3b8',
                    background: 'rgba(148,163,184,0.12)',
                    border: '1px solid rgba(148,163,184,0.25)',
                    borderRadius: 4, padding: '1px 5px',
                    textTransform: 'uppercase', letterSpacing: 0.5,
                  }}>
                    Draft
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {t.format} · {tRounds(t.id).length} round{tRounds(t.id).length !== 1 ? 's' : ''}
                {t.start_date ? ` · ${formatDate(t.start_date)}` : ''}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {t.status !== 'draft' && <Badge label={t.status} color={statusColor[t.status]} />}
              <ChevronRight size={15} color="var(--text-muted)" />
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
};
// ═══════════════════════════════════════════════════════════════════════════════
// SECTION: MEMBERS
// ═══════════════════════════════════════════════════════════════════════════════

const MemberForm = ({ existing, onSave, onBack }) => {
  const [form, setForm] = useState({
    player_name: existing?.name || '',
    player_division: existing?.division || 'Mixed',
    player_status: existing?.status || 'Active',
    role: existing?.role || 'member',
    bag_tag: existing?.bagTag || '',
    membership_number: existing?.membershipNumber || '',
    pin: existing?.pin || '',
    email: existing?.email || '',
    phone: existing?.phone || '',
    pdga_number: existing?.pdgaNumber || '',
    udisc_username: existing?.udiscUsername || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const handleSave = async () => {
    if (!form.player_name.trim()) { setError('Name is required.'); return; }
    if (!existing && (!form.pin || !/^\d{4}$/.test(form.pin))) { setError('A 4-digit PIN is required for new members.'); return; }
    setSaving(true);
    const payload = {
      player_name: form.player_name.trim(),
      player_division: form.player_division,
      player_status: form.player_status,
      role: form.role,
      bag_tag: form.bag_tag ? parseInt(form.bag_tag) : null,
      membership_number: form.membership_number || null,
      email: form.email || null,
      phone: form.phone || null,
      pdga_number: form.pdga_number || null,
      udisc_username: form.udisc_username || null,
      updated_at: new Date().toISOString(),
    };
    if (!existing) payload.pin = form.pin;
    else if (form.pin) payload.pin = form.pin;

    const { data, error: err } = existing
      ? await supabase.from('players').update(payload).eq('player_id', existing.id).select().single()
      : await supabase.from('players').insert(payload).select().single();
    if (err) { setSaving(false); setError(err.message); return; }

    // Keep auth.users password in sync whenever a PIN is set or changed
    if (form.pin && data?.player_id) {
      await supabase.rpc('admin_set_player_pin', {
        target_player_id: data.player_id,
        new_pin: form.pin,
      });
    }

    setSaving(false);
    onSave(data);
  };

  const divisions = ['Mixed', 'Female', 'Junior', 'Senior'];
  const roles = ['member', 'committee', 'admin'];

  return (
    <div>
      <BackHeader title={existing ? `Edit — ${formatName(existing.name)}` : 'Add Member'} onBack={onBack} />
      <SectionHead>Personal</SectionHead>
      <Field label="Full Name"><Inp value={form.player_name} onChange={e => f('player_name', e.target.value)} placeholder="First Last" /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Division">
          <Sel value={form.player_division} onChange={e => f('player_division', e.target.value)}>
            {divisions.map(d => <option key={d} value={d} style={{ background: 'var(--bg-nav)' }}>{d}</option>)}
          </Sel>
        </Field>
        <Field label="Status">
          <Sel value={form.player_status} onChange={e => f('player_status', e.target.value)}>
            <option value="Active" style={{ background: 'var(--bg-nav)' }}>Active</option>
            <option value="Inactive" style={{ background: 'var(--bg-nav)' }}>Inactive</option>
          </Sel>
        </Field>
      </div>
      <Field label="Email"><Inp type="email" value={form.email} onChange={e => f('email', e.target.value)} placeholder="member@email.com" /></Field>
      <Field label="Phone"><Inp type="tel" value={form.phone} onChange={e => f('phone', e.target.value)} placeholder="+64 21 000 0000" /></Field>

      <SectionHead style={{ marginTop: 8 }}>Club</SectionHead>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Role">
          <Sel value={form.role} onChange={e => f('role', e.target.value)}>
            {roles.map(r => <option key={r} value={r} style={{ background: 'var(--bg-nav)' }}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>)}
          </Sel>
        </Field>
        <Field label="Bag Tag #"><Inp type="number" value={form.bag_tag} onChange={e => f('bag_tag', e.target.value)} placeholder="e.g. 7" /></Field>
      </div>
      <Field label="Membership Number"><Inp value={form.membership_number} onChange={e => f('membership_number', e.target.value)} placeholder="e.g. TDG-0042" /></Field>

      <SectionHead style={{ marginTop: 8 }}>Disc Golf</SectionHead>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="PDGA Number"><Inp value={form.pdga_number} onChange={e => f('pdga_number', e.target.value)} placeholder="123456" /></Field>
        <Field label="UDisc Username"><Inp value={form.udisc_username} onChange={e => f('udisc_username', e.target.value)} placeholder="MarkC" /></Field>
      </div>

      <SectionHead style={{ marginTop: 8 }}>Login PIN</SectionHead>
      <Field label={existing ? 'New PIN (leave blank to keep current)' : 'PIN (4 digits)'} hint="Members use this to log in">
        <Inp type="password" maxLength={4} inputMode="numeric" value={form.pin} onChange={e => f('pin', e.target.value.replace(/\D/g, ''))} placeholder="••••" style={{ ...inputStyle, letterSpacing: 4 }} />
      </Field>

      <ErrMsg msg={error} />
      <Btn fullWidth onClick={handleSave} disabled={saving}><Check size={15} />{saving ? 'Saving...' : 'Save Member'}</Btn>
    </div>
  );
};

const MembersSection = ({ players: propPlayers, onRefresh, showToast }) => {
  const [view, setView] = useState('list');
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [localPlayers, setLocalPlayers] = useState([]);
  const [loadingAll, setLoadingAll] = useState(true);

  const loadAll = useCallback(async () => {
    setLoadingAll(true);
    const { data } = await supabase.from('players').select('*').order('player_name');
    if (data) {
      setLocalPlayers(data.map(raw => ({
        id: raw.player_id, name: raw.player_name, status: raw.player_status,
        division: raw.player_division, bagTag: raw.bag_tag, role: raw.role || 'member',
        pin: raw.pin, membershipNumber: raw.membership_number,
        email: raw.email || '', phone: raw.phone || '',
        pdgaNumber: raw.pdga_number || '', udiscUsername: raw.udisc_username || '',
      })));
    }
    setLoadingAll(false);
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleSave = (raw) => {
    const normalised = {
      id: raw.player_id, name: raw.player_name, status: raw.player_status,
      division: raw.player_division, bagTag: raw.bag_tag, role: raw.role || 'member',
      pin: raw.pin, membershipNumber: raw.membership_number,
      email: raw.email || '', phone: raw.phone || '',
      pdgaNumber: raw.pdga_number || '', udiscUsername: raw.udisc_username || '',
    };
    if (selected) {
      setLocalPlayers(p => p.map(x => x.id === normalised.id ? normalised : x));
      showToast('Member updated');
    } else {
      setLocalPlayers(p => [normalised, ...p]);
      showToast('Member added');
    }
    setView('list');
    onRefresh();
  };

  const handleToggleStatus = async (e, player) => {
    e.stopPropagation();
    const newStatus = player.status === 'Active' ? 'Inactive' : 'Active';
    const { error } = await supabase.from('players')
      .update({ player_status: newStatus })
      .eq('player_id', player.id);
    if (!error) {
      setLocalPlayers(p => p.map(x => x.id === player.id ? { ...x, status: newStatus } : x));
      showToast(`${formatName(player.name)} set to ${newStatus}`);
      onRefresh();
    }
  };

  if (view === 'edit' && selected) return <MemberForm existing={selected} onBack={() => { setView('list'); loadAll(); }} onSave={handleSave} />;
  if (view === 'new') return <MemberForm onBack={() => setView('list')} onSave={handleSave} />;

  const divColor = { Mixed: BRAND.light, Female: '#f9a8d4', Junior: '#fbbf24', Senior: '#93c5fd' };
  const activeCount = localPlayers.filter(p => p.status === 'Active').length;
  const inactiveCount = localPlayers.filter(p => p.status !== 'Active').length;

  const filtered = localPlayers.filter(p => {
    if (statusFilter === 'Active' && p.status !== 'Active') return false;
    if (statusFilter === 'Inactive' && p.status === 'Active') return false;
    if (search && !p.name?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <SectionHead>Members ({activeCount} active · {inactiveCount} inactive)</SectionHead>
        <Btn small onClick={() => { setSelected(null); setView('new'); }}><Plus size={13} /> Add</Btn>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {[['all', `All (${localPlayers.length})`], ['Active', `Active (${activeCount})`], ['Inactive', `Inactive (${inactiveCount})`]].map(([val, label]) => (
          <button key={val} onClick={() => setStatusFilter(val)} style={{
            padding: '6px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer',
            background: statusFilter === val ? BRAND.primary : 'var(--text-muted)',
            border: `1px solid ${statusFilter === val ? 'rgba(74,222,128,0.3)' : 'var(--text-muted)'}`,
            color: statusFilter === val ? '#4ade80' : 'var(--text-secondary)',
            fontFamily: "'DM Sans', sans-serif",
          }}>{label}</button>
        ))}
      </div>

      <div style={{ position: 'relative', marginBottom: 14 }}>
        <Inp value={search} onChange={e => setSearch(e.target.value)} placeholder="Search members..." />
      </div>

      {loadingAll ? (
        <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 13 }}>Loading...</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 13 }}>No members found</div>
      ) : (
        filtered.map(p => (
          <Card key={p.id} onClick={() => { setSelected(p); setView('edit'); }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
                background: p.status === 'Active'
                  ? `linear-gradient(135deg, ${BRAND.primary}, ${BRAND.accent})`
                  : 'var(--text-muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 15, fontWeight: 800, color: 'var(--text-primary)', fontFamily: "'Syne', sans-serif",
                opacity: p.status === 'Active' ? 1 : 0.5,
              }}>
                {p.name?.[0]?.toUpperCase()}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: p.status === 'Active' ? 'white' : 'var(--text-secondary)' }}>
                  {formatName(p.name)}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
                  {p.bagTag && <span style={{ fontSize: 11, color: BRAND.light }}>#{p.bagTag}</span>}
                  <span style={{ fontSize: 11, color: divColor[p.division] || 'var(--text-muted)' }}>{p.division}</span>
                  {p.role !== 'member' && <span style={{ fontSize: 11, color: '#fbbf24' }}>{p.role}</span>}
                  <span style={{ fontSize: 11, color: p.status === 'Active' ? '#4ade80' : '#f87171' }}>{p.status}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  onClick={(e) => handleToggleStatus(e, p)}
                  style={{
                    padding: '5px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                    background: p.status === 'Active' ? 'rgba(248,113,113,0.1)' : 'rgba(74,222,128,0.1)',
                    border: `1px solid ${p.status === 'Active' ? 'rgba(248,113,113,0.25)' : 'rgba(74,222,128,0.25)'}`,
                    color: p.status === 'Active' ? '#f87171' : '#4ade80',
                    fontFamily: "'DM Sans', sans-serif",
                  }}
                >
                  {p.status === 'Active' ? 'Deactivate' : 'Activate'}
                </button>
                <ChevronRight size={15} color="var(--text-muted)" />
              </div>
            </div>
          </Card>
        ))
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION: COURSES
// ═══════════════════════════════════════════════════════════════════════════════

const CourseForm = ({ existing, onSave, onBack }) => {
  const defaultPars = existing?.pars
    ? (typeof existing.pars === 'string' ? existing.pars : JSON.stringify(existing.pars))
    : '{"1":3,"2":3,"3":3,"4":3,"5":3,"6":3,"7":3,"8":3,"9":3,"10":3,"11":3,"12":3,"13":3,"14":3,"15":3,"16":3,"17":3,"18":3}';

  const [form, setForm] = useState({
    name: existing?.name || '',
    location: existing?.location || '',
    holes: existing?.holes || 18,
    directions_url: existing?.directions_url || '',
    notes: existing?.notes || '',
    facilities: existing?.facilities || '',
  });
  const [parsJson, setParsJson] = useState(defaultPars);
  const [parsError, setParsError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));

  // Parse pars as editable per-hole inputs
  const getParsObj = () => {
    try { return JSON.parse(parsJson); } catch { return null; }
  };

  const setPar = (hole, val) => {
    const obj = getParsObj() || {};
    obj[String(hole)] = parseInt(val) || 3;
    setParsJson(JSON.stringify(obj));
    setParsError('');
  };

  const parsObj = getParsObj();

  const handleSave = async () => {
    if (!form.name.trim()) { setError('Course name is required.'); return; }
    if (!parsObj) { setError('Pars are not valid JSON.'); return; }
    setSaving(true);
    const payload = {
      name: form.name.trim(), location: form.location || null,
      holes: parseInt(form.holes), pars: parsObj,
      directions_url: form.directions_url || null,
      notes: form.notes || null, facilities: form.facilities || null,
      updated_at: new Date().toISOString(),
    };
    const { data, error: err } = existing
      ? await supabase.from('courses').update(payload).eq('id', existing.id).select().single()
      : await supabase.from('courses').insert({ ...payload, status: 'active' }).select().single();
    setSaving(false);
    if (err) { setError(err.message); return; }
    onSave(data);
  };

  return (
    <div>
      <BackHeader title={existing ? `Edit — ${existing.name}` : 'Add Course'} onBack={onBack} />
      <Field label="Course Name"><Inp value={form.name} onChange={e => f('name', e.target.value)} placeholder="e.g. Centennial Park" /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 12 }}>
        <Field label="Location"><Inp value={form.location} onChange={e => f('location', e.target.value)} placeholder="Suburb or city" /></Field>
        <Field label="Holes">
          <Sel value={form.holes} onChange={e => f('holes', parseInt(e.target.value))}>
            <option value={9} style={{ background: 'var(--bg-nav)' }}>9</option>
            <option value={18} style={{ background: 'var(--bg-nav)' }}>18</option>
          </Sel>
        </Field>
      </div>

      <Field label="Hole Pars">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 4, marginBottom: 4 }}>
          {Array.from({ length: parseInt(form.holes) }, (_, i) => {
            const h = i + 1;
            const p = parsObj?.[String(h)] ?? 3;
            return (
              <div key={h} style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 3 }}>{h}</div>
                <select value={p} onChange={e => setPar(h, e.target.value)} style={{
                  width: '100%', padding: '6px 2px', borderRadius: 7, textAlign: 'center',
                  background: p === 3 ? 'rgba(74,222,128,0.15)' : p === 4 ? 'rgba(251,191,36,0.15)' : 'rgba(248,113,113,0.15)',
                  border: `1px solid ${p === 3 ? 'rgba(74,222,128,0.3)' : p === 4 ? 'rgba(251,191,36,0.3)' : 'rgba(248,113,113,0.3)'}`,
                  color: 'var(--text-primary)', fontFamily: "'Syne', sans-serif", fontSize: 13, fontWeight: 700, outline: 'none',
                  appearance: 'none',
                }}>
                  <option value={3} style={{ background: 'var(--bg-nav)' }}>3</option>
                  <option value={4} style={{ background: 'var(--bg-nav)' }}>4</option>
                  <option value={5} style={{ background: 'var(--bg-nav)' }}>5</option>
                </select>
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Total par: {parsObj ? Object.values(parsObj).slice(0, parseInt(form.holes)).reduce((a, b) => a + b, 0) : '—'}
        </div>
      </Field>

      <Field label="Directions URL (Google Maps etc.)"><Inp value={form.directions_url} onChange={e => f('directions_url', e.target.value)} placeholder="https://google.com..." /></Field>
      <Field label="Layout Notes">
        <textarea value={form.notes} onChange={e => f('notes', e.target.value)} placeholder="Course notes, tricky holes etc." rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
      </Field>
      <Field label="Facilities">
        <textarea value={form.facilities} onChange={e => f('facilities', e.target.value)} placeholder="Toilets, parking, shelter etc." rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
      </Field>
      <ErrMsg msg={error} />
      <Btn fullWidth onClick={handleSave} disabled={saving}><Check size={15} />{saving ? 'Saving...' : 'Save Course'}</Btn>
    </div>
  );
};

const CoursesSection = ({ courses, onRefresh, showToast }) => {
  const [view, setView] = useState('list');
  const [selected, setSelected] = useState(null);
  const [localCourses, setLocalCourses] = useState(courses);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setLocalCourses(courses); }, [courses.map(c => c.id).join(',')]);

  const handleSave = (raw) => {
    if (selected) {
      setLocalCourses(p => p.map(x => x.id === raw.id ? raw : x));
      showToast('Course updated');
    } else {
      setLocalCourses(p => [raw, ...p]);
      showToast('Course added');
    }
    setView('list');
    onRefresh();
  };

  const tp = (pars) => {
    if (!pars) return null;
    const obj = typeof pars === 'string' ? JSON.parse(pars) : pars;
    return Object.values(obj).reduce((a, b) => a + b, 0);
  };

  if (view === 'edit' && selected) return <CourseForm existing={selected} onBack={() => setView('list')} onSave={handleSave} />;
  if (view === 'new') return <CourseForm onBack={() => setView('list')} onSave={handleSave} />;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <SectionHead>Courses ({localCourses.length})</SectionHead>
        <Btn small onClick={() => { setSelected(null); setView('new'); }}><Plus size={13} /> Add</Btn>
      </div>
      {localCourses.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No courses yet</div>}
      {localCourses.map(c => (		
        <Card key={c.id} onClick={() => { setSelected(c); setView('edit'); }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>{c.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {c.holes || 18} holes{tp(c.pars) ? ` · Par ${tp(c.pars)}` : ''}{c.location ? ` · ${c.location}` : ''}
              </div>
            </div>
            <ChevronRight size={15} color="var(--text-muted)" />
          </div>
        </Card>
      ))}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION: CHANGE REQUESTS
// ═══════════════════════════════════════════════════════════════════════════════

const RequestsSection = ({ courses, currentUser, players: allPlayers, showToast }) => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: err } = await supabase.from('course_requests')
      .select('*')
      .eq('status', filter)
      .order('submitted_at', { ascending: false });
    if (err) setError(err.message);
    setRequests(data || []);
    setLoading(false);
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const [resolving, setResolving] = useState({}); // { [id]: 'approve' | 'reject' }
  const [notes, setNotes] = useState({});           // { [id]: string }
  const [saving, setSaving] = useState(null);

  const startResolve = (id, action) => {
    setResolving(p => ({ ...p, [id]: action }));
    setNotes(p => ({ ...p, [id]: p[id] || '' }));
  };

  const cancelResolve = (id) => {
    setResolving(p => { const n = { ...p }; delete n[id]; return n; });
  };

  const confirmResolve = async (id, status) => {
    setSaving(id);
    await supabase.from('course_requests').update({
      status,
      admin_notes: notes[id]?.trim() || null,
      resolved_at: new Date().toISOString(),
      resolved_by: currentUser.id,
    }).eq('id', id);
    setSaving(null);
    setResolving(p => { const n = { ...p }; delete n[id]; return n; });
    setRequests(p => p.filter(r => r.id !== id));
    showToast(status === 'approved' ? 'Request approved' : 'Request rejected');
  };

  return (
    <div>
      <SectionHead>Course Change Requests</SectionHead>
      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        {['pending', 'approved', 'rejected'].map(s => (
          <button key={s} onClick={() => setFilter(s)} style={{
            padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer',
            background: filter === s ? `rgba(74,222,128,0.15)` : 'var(--text-muted)',
            border: `1px solid ${filter === s ? 'rgba(74,222,128,0.35)' : 'var(--text-muted)'}`,
            color: filter === s ? BRAND.light : 'var(--text-secondary)',
            fontFamily: "'DM Sans', sans-serif",
          }}>
            {s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>
      {loading && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading...</div>}
      {error && <div style={{ fontSize: 13, color: '#f87171', padding: '8px 0' }}>⚠️ {error}</div>}
      {!loading && !error && requests.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No {filter} requests</div>}
      {requests.map(r => {
        const course = courses.find(c => c.id === r.course_id);
        const action = resolving[r.id];
        const isApproving = action === 'approve';
        const isRejecting = action === 'reject';
        return (
          <Card key={r.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>{r.title}</div>
              <Badge label={r.request_type.replace('_', ' ')} color="rgba(255,255,255,0.3)" />
            </div>
            {course && <div style={{ fontSize: 11, color: BRAND.light, marginBottom: 4 }}>📍 {course.name}</div>}
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 6 }}>{r.description}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 12 }}>
              By {allPlayers?.find(p => p.id === r.submitted_by)?.name || 'Unknown'} · {formatDate(r.submitted_at)}
            </div>

            {filter === 'pending' && !action && (
              <div style={{ display: 'flex', gap: 8 }}>
                <Btn small variant="primary" onClick={() => startResolve(r.id, 'approve')}><Check size={13} /> Approve</Btn>
                <Btn small variant="danger" onClick={() => startResolve(r.id, 'reject')}><X size={13} /> Reject</Btn>
              </div>
            )}

            {filter === 'pending' && action && (
              <div style={{ marginTop: 4 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: isApproving ? BRAND.light : '#f87171', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 7 }}>
                  {isApproving ? '✓ Approving' : '✕ Rejecting'} — add notes for the requestor
                </div>
                <textarea
                  value={notes[r.id] || ''}
                  onChange={e => setNotes(p => ({ ...p, [r.id]: e.target.value }))}
                  placeholder={isApproving ? 'e.g. Change scheduled for next round...' : 'e.g. Outside our current scope...'}
                  rows={2}
                  style={{
                    width: '100%', padding: '10px 12px', borderRadius: 10, resize: 'vertical',
                    background: 'var(--bg-input)',
                    border: `1px solid ${isApproving ? 'rgba(74,222,128,0.25)' : 'rgba(248,113,113,0.25)'}`,
                    color: 'var(--text-primary)', fontFamily: "'DM Sans', sans-serif", fontSize: 13,
                    outline: 'none', boxSizing: 'border-box', marginBottom: 10,
                  }}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <Btn small variant="ghost" onClick={() => cancelResolve(r.id)}>Cancel</Btn>
                  <Btn
                    small
                    variant={isApproving ? 'primary' : 'danger'}
                    disabled={saving === r.id}
                    onClick={() => confirmResolve(r.id, isApproving ? 'approved' : 'rejected')}
                  >
                    {saving === r.id ? 'Saving...' : isApproving ? <><Check size={13} /> Confirm Approve</> : <><X size={13} /> Confirm Reject</>}
                  </Btn>
                </div>
              </div>
            )}

            {/* Show admin notes on resolved requests */}
            {filter !== 'pending' && r.admin_notes && (
              <div style={{ marginTop: 6, padding: '8px 12px', borderRadius: 8, background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>Admin Notes</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{r.admin_notes}</div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION: ANNOUNCEMENTS
// ═══════════════════════════════════════════════════════════════════════════════

const AnnouncementsSection = ({ currentUser, showToast }) => {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ title: '', body: '', pinned: false });
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const textareaRef = React.useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('announcements')
      .select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false });
    setAnnouncements(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openNew = () => {
    setEditingId(null);
    setForm({ title: '', body: '', pinned: false });
    setPreview(false);
    setShowForm(true);
  };

  const openEdit = (a) => {
    setEditingId(a.id);
    setForm({ title: a.title, body: a.body, pinned: a.pinned });
    setPreview(false);
    setShowForm(true);
  };

  const closeForm = () => { setShowForm(false); setEditingId(null); setPreview(false); };

  const handlePost = async () => {
    if (!form.title.trim() || !form.body.trim()) return;
    setSaving(true);
    if (editingId) {
      const { data, error } = await supabase.from('announcements')
        .update({ title: form.title.trim(), body: form.body.trim(), pinned: form.pinned, updated_at: new Date().toISOString() })
        .eq('id', editingId).select().single();
      setSaving(false);
      if (error) { showToast('Update failed', 'error'); return; }
      setAnnouncements(p => p.map(a => a.id === editingId ? data : a));
      showToast('Announcement updated');
    } else {
      const { data, error } = await supabase.from('announcements').insert({
        title: form.title.trim(), body: form.body.trim(),
        pinned: form.pinned, created_by: currentUser.id,
      }).select().single();
      setSaving(false);
      if (error) return;
      setAnnouncements(p => [data, ...p]);
      showToast('Announcement posted');
		    }
    setForm({ title: '', body: '', pinned: false });
    closeForm();
  };

  const handleDelete = async (id) => {
    const prev = announcements;
    setAnnouncements(p => p.filter(a => a.id !== id));
    const { error } = await supabase.from('announcements').delete().eq('id', id);
    if (error) {
      setAnnouncements(prev);
      showToast('Delete failed — check permissions');
      console.error('Delete announcement error:', error);
    } else {
      showToast('Announcement deleted');
    }
  };

  const togglePin = async (a) => {
    const { error } = await supabase.from('announcements').update({ pinned: !a.pinned }).eq('id', a.id);
    if (!error) setAnnouncements(p => p.map(x => x.id === a.id ? { ...x, pinned: !x.pinned } : x));
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <SectionHead>Announcements</SectionHead>
        <Btn small onClick={openNew}><Plus size={13} /> Post</Btn>
      </div>

      {showForm && (
        <Card>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12 }}>
            {editingId ? '✏️ Edit Announcement' : '✏️ New Announcement'}
          </div>
          <Field label="Title"><Inp value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Announcement title" /></Field>
          <Field label="Body">
            <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
              {['write', 'preview'].map(m => (
                <button key={m} type="button" onClick={() => setPreview(m === 'preview')} style={{
                  padding: '4px 12px', borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                  background: (preview ? m === 'preview' : m === 'write') ? 'rgba(74,222,128,0.12)' : 'var(--bg-input)',
                  border: `1px solid ${(preview ? m === 'preview' : m === 'write') ? 'rgba(74,222,128,0.3)' : 'var(--border)'}`,
                  color: (preview ? m === 'preview' : m === 'write') ? '#4ade80' : 'var(--text-secondary)',
                  fontFamily: "'DM Sans', sans-serif", textTransform: 'capitalize',
                }}>{m}</button>
              ))}
            </div>
            {!preview ? (
              <>
                <RichTextToolbar value={form.body} onChange={v => setForm(p => ({ ...p, body: v }))} textareaRef={textareaRef} />
                <textarea
                  ref={textareaRef}
                  value={form.body}
                  onChange={e => setForm(p => ({ ...p, body: e.target.value }))}
                  placeholder={"Write your announcement...\n\nTips:\n**bold text**\n*italic text*\n- bullet item\n1. numbered item"}
                  rows={5}
                  style={{ ...inputStyle, resize: 'vertical', borderRadius: '0 0 10px 10px', borderTop: 'none' }}
                />
              </>
            ) : (
              <div style={{ ...inputStyle, minHeight: 100, lineHeight: 1.6, fontSize: 14, color: 'var(--text-primary)' }}>
                {form.body ? renderMarkdown(form.body) : <span style={{ color: 'var(--text-muted)' }}>Nothing to preview yet</span>}
              </div>
            )}
          </Field>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, cursor: 'pointer', fontSize: 13, color: 'var(--text-secondary)' }}>
            <input type="checkbox" checked={form.pinned} onChange={e => setForm(p => ({ ...p, pinned: e.target.checked }))} />
            Pin to top of home screen
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn small variant="ghost" onClick={closeForm}>Cancel</Btn>
            <Btn small onClick={handlePost} disabled={saving || !form.title.trim() || !form.body.trim()}>
              {saving ? (editingId ? 'Saving...' : 'Posting...') : (editingId ? 'Save Changes' : 'Post')}
            </Btn>
          </div>
        </Card>
      )}

      {loading && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading...</div>}
      {!loading && announcements.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No announcements yet</div>}
      {announcements.map(a => (
        <Card key={a.id}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', flex: 1 }}>{a.title}</div>
            {a.pinned && <span style={{ fontSize: 10, color: '#fbbf24', marginLeft: 8 }}>📌</span>}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 8 }}>{renderMarkdown(a.body)}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10 }}>{formatDate(a.created_at)}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn small variant="ghost" onClick={() => togglePin(a)}>{a.pinned ? 'Unpin' : '📌 Pin'}</Btn>
            <Btn small variant="ghost" onClick={() => openEdit(a)}><Edit2 size={12} /> Edit</Btn>
            <Btn small variant="danger" onClick={() => handleDelete(a.id)}><Trash2 size={12} /> Delete</Btn>
          </div>
        </Card>
      ))}
    </div>
  );
};

// ─── ACHIEVEMENTS SECTION ─────────────────────────────────────────────────────
const TIERS = ['bronze', 'silver', 'gold'];
const TIER_COLORS = {
  bronze: { bg: 'rgba(205,127,50,0.15)', border: 'rgba(205,127,50,0.3)', color: '#cd7f32' },
  silver: { bg: 'rgba(192,192,192,0.12)', border: 'rgba(192,192,192,0.25)', color: '#c0c0c0' },
  gold:   { bg: 'rgba(251,191,36,0.15)',  border: 'rgba(251,191,36,0.3)',  color: '#fbbf24' },
};
const COMMON_ICONS = ['🎯','⭐','🐦','🦅','🎳','🔥','💪','🥇','📅','🏅','💎','🏆','👑','🎖️','🌟','⚡','🎪','🎨','🎭','🎬'];

const AchievementForm = ({ existing, onSave, onBack }) => {
  const [form, setForm] = useState({
    icon: existing?.icon || '🏅',
    label: existing?.label || '',
    description: existing?.description || '',
    tier: existing?.tier || 'bronze',
    auto_award: existing?.auto_award ?? true,
    active: existing?.active ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const handleSave = async () => {
    if (!form.label || !form.description) { setError('Label and description required'); return; }
    setSaving(true); setError('');
    try {
      const payload = {
        icon: form.icon, label: form.label, description: form.description,
        tier: form.tier, auto_award: form.auto_award, active: form.active,
        code: existing?.code || form.label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      };
      const { data, error: err } = existing
        ? await supabase.from('achievements').update(payload).eq('id', existing.id).select().single()
        : await supabase.from('achievements').insert(payload).select().single();
      if (err) throw err;
      onSave(data);
    } catch (e) { setError(e.message); setSaving(false); }
  };

  return (
    <div>
      <BackHeader title={existing ? 'Edit Achievement' : 'New Achievement'} onBack={onBack} />
      <Field label="Icon">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {COMMON_ICONS.map(ic => (
            <button key={ic} onClick={() => set('icon', ic)} style={{
              width: 36, height: 36, borderRadius: 8, fontSize: 18,
              background: form.icon === ic ? 'rgba(74,222,128,0.2)' : 'var(--text-muted)',
              border: `1px solid ${form.icon === ic ? 'rgba(74,222,128,0.4)' : 'var(--text-muted)'}`,
              cursor: 'pointer',
            }}>{ic}</button>
          ))}
        </div>
        <Inp value={form.icon} onChange={e => set('icon', e.target.value)} placeholder="Or type any emoji" />
      </Field>
      <Field label="Label *"><Inp value={form.label} onChange={e => set('label', e.target.value)} placeholder="e.g. Eagle!" /></Field>
      <Field label="Description *"><Inp value={form.description} onChange={e => set('description', e.target.value)} placeholder="How to earn this achievement" /></Field>
      <Field label="Tier">
        <div style={{ display: 'flex', gap: 8 }}>
          {TIERS.map(t => (
            <button key={t} onClick={() => set('tier', t)} style={{
              flex: 1, padding: '9px', borderRadius: 10, cursor: 'pointer',
              background: form.tier === t ? TIER_COLORS[t].bg : 'var(--text-muted)',
              border: `1px solid ${form.tier === t ? TIER_COLORS[t].border : 'var(--text-muted)'}`,
              color: form.tier === t ? TIER_COLORS[t].color : 'var(--text-secondary)',
              fontFamily: "'DM Sans', sans-serif", fontSize: 13, fontWeight: 700,
              textTransform: 'capitalize',
            }}>{t}</button>
          ))}
        </div>
      </Field>
      <Field label="Award type">
        <div style={{ display: 'flex', gap: 8 }}>
          {[['true', 'Auto (from scores)'], ['false', 'Manual only']].map(([val, lbl]) => (
            <button key={val} onClick={() => set('auto_award', val === 'true')} style={{
              flex: 1, padding: '9px', borderRadius: 10, cursor: 'pointer',
              background: String(form.auto_award) === val ? 'rgba(74,222,128,0.1)' : 'var(--text-muted)',
              border: `1px solid ${String(form.auto_award) === val ? 'rgba(74,222,128,0.25)' : 'var(--text-muted)'}`,
              color: String(form.auto_award) === val ? '#4ade80' : 'var(--text-secondary)',
              fontFamily: "'DM Sans', sans-serif", fontSize: 12, fontWeight: 600,
            }}>{lbl}</button>
          ))}
        </div>
      </Field>
      {error && <div style={{ color: '#f87171', fontSize: 13, marginBottom: 12 }}>⚠️ {error}</div>}
      <Btn fullWidth onClick={handleSave} disabled={saving}>
        <Check size={15} />{saving ? 'Saving...' : existing ? 'Save Changes' : 'Create Achievement'}
      </Btn>
    </div>
  );
};

const AchievementsSection = ({ players, showToast }) => {
  const [view, setView] = useState('list');
  const [achievements, setAchievements] = useState([]);
  const [selected, setSelected] = useState(null);
  const [awards, setAwards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [awardingPlayer, setAwardingPlayer] = useState('');
  const [awardDetail, setAwardDetail] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('achievements').select('*').order('sort_order');
    setAchievements(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const loadAwards = async (achievement) => {
    const { data } = await supabase
      .from('achievement_awards')
      .select('*, player:player_id(player_name)')
      .eq('achievement_id', achievement.id)
      .order('earned_at', { ascending: false });
    setAwards(data || []);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this achievement? This will also remove all awards for it.')) return;
    const { error } = await supabase.from('achievements').delete().eq('id', id);
    if (!error) { setAchievements(p => p.filter(a => a.id !== id)); showToast('Achievement deleted'); }
  };

  const handleToggleActive = async (a) => {
    const { error } = await supabase.from('achievements').update({ active: !a.active }).eq('id', a.id);
    if (!error) { setAchievements(p => p.map(x => x.id === a.id ? { ...x, active: !x.active } : x)); }
  };

  const handleManualAward = async () => {
    if (!awardingPlayer) return;
    const { error } = await supabase.from('achievement_awards').upsert({
      achievement_id: selected.id,
      player_id: awardingPlayer,
      detail: awardDetail || 'Awarded by admin',
      earned_at: new Date().toISOString(),
    }, { onConflict: 'achievement_id,player_id' });
    if (!error) {
      showToast('Award granted');
      setAwardingPlayer(''); setAwardDetail('');
      loadAwards(selected);
    }
  };

  const handleRevokeAward = async (awardId) => {
    const { error } = await supabase.from('achievement_awards').delete().eq('id', awardId);
    if (!error) { setAwards(p => p.filter(a => a.id !== awardId)); showToast('Award revoked'); }
  };

  const handleResetAll = async (achievement) => {
    if (!window.confirm(`Reset ALL awards for "${achievement.label}"? This cannot be undone.`)) return;
    const { error } = await supabase.from('achievement_awards').delete().eq('achievement_id', achievement.id);
    if (!error) { setAwards([]); showToast('All awards reset'); }
  };

  if (view === 'edit') return (
    <AchievementForm
      existing={selected}
      onBack={() => { setView('list'); setSelected(null); }}
      onSave={a => {
        setAchievements(p => selected ? p.map(x => x.id === a.id ? a : x) : [a, ...p]);
        showToast(selected ? 'Achievement updated' : 'Achievement created');
        setView('list'); setSelected(null);
      }}
    />
  );

  if (view === 'awards' && selected) return (
    <div>
      <BackHeader title={`${selected.icon} ${selected.label}`} onBack={() => { setView('list'); setSelected(null); }} />

      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px', marginBottom: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>Grant to player</div>
        <select value={awardingPlayer} onChange={e => setAwardingPlayer(e.target.value)}
          style={{ width: '100%', padding: '10px 12px', borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border-card)', color: 'var(--text-primary)', fontFamily: "'DM Sans', sans-serif", fontSize: 14, marginBottom: 8 }}>
          <option value="">Select player...</option>
          {(players || []).filter(p => (p.status || p.player_status) === 'Active').map(p => <option key={p.id} value={p.id}>{p.name || p.player_name}</option>)}
        </select>
        <Inp value={awardDetail} onChange={e => setAwardDetail(e.target.value)} placeholder="Detail (optional, e.g. 'Eagle on hole 3')" style={{ marginBottom: 8 }} />
        <Btn onClick={handleManualAward} disabled={!awardingPlayer}><Award size={14} /> Grant Award</Btn>
      </div>

      <button onClick={() => handleResetAll(selected)} style={{
        width: '100%', padding: '10px', borderRadius: 10, marginBottom: 20,
        background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
        color: '#f87171', cursor: 'pointer', fontFamily: "'DM Sans', sans-serif", fontSize: 13,
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
      }}>
        <RotateCcw size={13} /> Reset all awards for this achievement
      </button>

      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>
        Earned by {awards.length} player{awards.length !== 1 ? 's' : ''}
      </div>
      {awards.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: '20px 0' }}>No one has earned this yet</div>
      ) : (
        awards.map(award => (
          <div key={award.id} style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px',
            background: 'var(--bg-card)', border: '1px solid var(--border)',
            borderRadius: 12, marginBottom: 8,
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                {formatName(award.player?.player_name || 'Unknown')}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                {award.detail} · {formatDate(award.earned_at)}
              </div>
            </div>
            <button onClick={() => handleRevokeAward(award.id)} style={{
              padding: '5px 10px', borderRadius: 8, background: 'rgba(248,113,113,0.08)',
              border: '1px solid rgba(248,113,113,0.2)', color: '#f87171',
              cursor: 'pointer', fontSize: 12, fontFamily: "'DM Sans', sans-serif",
            }}>Revoke</button>
          </div>
        ))
      )}
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <SectionHead>Achievements ({achievements.length})</SectionHead>
        <Btn onClick={() => { setSelected(null); setView('edit'); }}><Plus size={14} /> New</Btn>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 13 }}>Loading...</div>
      ) : (
        achievements.map(a => {
          const tier = TIER_COLORS[a.tier];
          return (
            <div key={a.id} style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
              background: a.active ? 'var(--bg-card)' : 'var(--text-muted)',
              border: `1px solid ${a.active ? 'var(--bg-card)' : 'var(--text-muted)'}`,
              borderRadius: 12, marginBottom: 8,
              opacity: a.active ? 1 : 0.5,
            }}>
              <span style={{ fontSize: 24, flexShrink: 0 }}>{a.icon}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: tier.color }}>{a.label}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>{a.description}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: tier.color, textTransform: 'uppercase', letterSpacing: 1, background: tier.bg, border: `1px solid ${tier.border}`, padding: '1px 5px', borderRadius: 4 }}>{a.tier}</span>
                  <span style={{ fontSize: 9, color: 'var(--text-muted)', padding: '1px 5px' }}>{a.auto_award ? 'Auto' : 'Manual'}</span>
                  {!a.active && <span style={{ fontSize: 9, color: '#f87171', padding: '1px 5px' }}>Inactive</span>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button onClick={() => { setSelected(a); loadAwards(a); setView('awards'); }} style={{
                  padding: '5px 9px', borderRadius: 8, background: 'rgba(74,222,128,0.08)',
                  border: '1px solid rgba(74,222,128,0.2)', color: '#4ade80',
                  cursor: 'pointer', fontSize: 11, fontFamily: "'DM Sans', sans-serif",
                }}>Awards</button>
                <button onClick={() => { setSelected(a); setView('edit'); }} style={{
                  padding: '5px 8px', borderRadius: 8, background: 'var(--bg-card)',
                  border: '1px solid var(--border-card)', color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}><Edit2 size={12} /></button>
                <button onClick={() => handleToggleActive(a)} style={{
                  padding: '5px 8px', borderRadius: 8,
                  background: a.active ? 'rgba(251,191,36,0.08)' : 'rgba(74,222,128,0.08)',
                  border: `1px solid ${a.active ? 'rgba(251,191,36,0.2)' : 'rgba(74,222,128,0.2)'}`,
                  color: a.active ? '#fbbf24' : '#4ade80',
                  cursor: 'pointer', fontSize: 11, fontFamily: "'DM Sans', sans-serif",
                }}>{a.active ? 'Hide' : 'Show'}</button>
                <button onClick={() => handleDelete(a.id)} style={{
                  padding: '5px 8px', borderRadius: 8, background: 'rgba(248,113,113,0.08)',
                  border: '1px solid rgba(248,113,113,0.2)', color: '#f87171',
                  cursor: 'pointer',
                }}><Trash2 size={12} /></button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};

// ─── MESSAGES SECTION ────────────────────────────────────────────────────────
const MessagesSection = ({ currentUser, players, showToast }) => {
  const [view, setView]       = useState('compose');
  const [title, setTitle]     = useState('');
  const [body, setBody]       = useState('');
  const [selected, setSelected] = useState(new Set());
  const [allMembers, setAllMembers] = useState(true);
  const [search, setSearch]   = useState('');
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const activePlayers = (players || []).filter(p => p.status === 'Active' || p.player_status === 'Active');
  const normalised = activePlayers.map(p => ({ id: p.id || p.player_id, name: p.name || p.player_name }));
  const filtered = normalised.filter(p => !search || (p.name || '').toLowerCase().includes(search.toLowerCase()));

  const togglePlayer = id => setSelected(prev => {
    const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next;
  });

  const TEMPLATES = [
    { label: '📅 Round Today',   title: 'Round Today!',           body: "Don't forget — there's a round on today. See you out there! 🥏" },
    { label: '🏆 Results',       title: 'Results Posted',          body: 'Results from the latest round are now live. Check the leaderboard!' },
    { label: '🎱 Bingo Season',  title: 'New Bingo Season!',       body: 'A new bingo season has started — open the app and check your card! 🎱' },
    { label: '📣 Announcement',  title: 'Club Announcement',       body: '' },
  ];

  const loadHistory = async () => {
    setLoadingHistory(true);
    const { data } = await supabase.from('app_banners')
      .select('*').order('sent_at', { ascending: false }).limit(50);
    setHistory(data || []);
    setLoadingHistory(false);
  };

  useEffect(() => { if (view === 'history') loadHistory(); }, [view]);

  const handleSend = async () => {
    if (!title.trim()) { showToast('Title is required', 'error'); return; }
    if (!body.trim())  { showToast('Message is required', 'error'); return; }
    if (!allMembers && selected.size === 0) { showToast('Select at least one recipient', 'error'); return; }

    setSending(true);
    try {
      const recipientIds = allMembers ? normalised.map(p => p.id) : [...selected];
      const { error } = await supabase.from('app_banners').insert({
        title: title.trim(),
        body: body.trim(),
        sent_by: currentUser.id,
        recipient_ids: recipientIds,
        all_members: allMembers,
      });
      if (error) throw error;
      showToast(`📣 Banner sent to ${allMembers ? 'all members' : `${selected.size} member${selected.size !== 1 ? 's' : ''}`}`);
      setTitle(''); setBody(''); setSelected(new Set());
    } catch (e) {
      showToast(`Error: ${e.message}`, 'error');
    }
    setSending(false);
  };

  const deleteBanner = async (id) => {
    await supabase.from('app_banners').delete().eq('id', id);
    setHistory(prev => prev.filter(b => b.id !== id));
    showToast('Banner deleted');
  };

  const inputStyle = { width: '100%', padding: '10px 12px', borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border-card)', color: 'var(--text-primary)', fontFamily: "'DM Sans', sans-serif", fontSize: 14, outline: 'none', boxSizing: 'border-box' };
  const LabelEl = ({ children }) => <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>{children}</div>;

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {[['compose', '✏️ New Banner'], ['history', '📋 Sent']].map(([id, label]) => (
          <button key={id} onClick={() => setView(id)} style={{
            padding: '8px 14px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer',
            background: view === id ? BRAND.primary : 'var(--bg-card)',
            border: `1px solid ${view === id ? 'rgba(74,222,128,0.3)' : 'var(--border)'}`,
            color: view === id ? '#ffffff' : 'var(--text-secondary)',
            fontFamily: "'DM Sans', sans-serif",
          }}>{label}</button>
        ))}
      </div>

      {view === 'compose' && (
        <div>
          <div style={{ marginBottom: 16 }}>
            <LabelEl>Quick Templates</LabelEl>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {TEMPLATES.map(t => (
                <button key={t.label} onClick={() => { setTitle(t.title); setBody(t.body); }} style={{
                  padding: '6px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer',
                  background: 'var(--bg-input)', border: '1px solid var(--border)',
                  color: 'var(--text-secondary)', fontFamily: "'DM Sans', sans-serif",
                }}>{t.label}</button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <LabelEl>Banner Title</LabelEl>
            <input value={title} onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Round Today!" style={inputStyle} />
          </div>

          <div style={{ marginBottom: 16 }}>
            <LabelEl>Message</LabelEl>
            <textarea value={body} onChange={e => setBody(e.target.value)}
              placeholder="What do you want to tell your members?" rows={3}
              style={{ ...inputStyle, resize: 'vertical' }} />
          </div>

          {(title || body) && (
            <div style={{ marginBottom: 16, padding: '12px 14px', background: 'var(--bg-card)', border: '1px solid var(--border-card)', borderRadius: 12 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Preview</div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <div style={{ fontSize: 22, flexShrink: 0 }}>📣</div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 3 }}>{title || 'Title'}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{body || 'Message body'}</div>
                </div>
              </div>
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <LabelEl>Recipients</LabelEl>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              {[true, false].map(val => (
                <button key={String(val)} onClick={() => { setAllMembers(val); setSelected(new Set()); }} style={{
                  flex: 1, padding: '9px', borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                  background: allMembers === val ? BRAND.primary : 'var(--bg-card)',
                  border: `1px solid ${allMembers === val ? 'rgba(74,222,128,0.3)' : 'var(--border)'}`,
                  color: allMembers === val ? '#ffffff' : 'var(--text-secondary)',
                  fontFamily: "'DM Sans', sans-serif",
                }}>
                  {val ? `👥 All Members (${normalised.length})` : '🎯 Specific Members'}
                </button>
              ))}
            </div>

            {!allMembers && (
              <div>
                <input value={search} onChange={e => setSearch(e.target.value)}
                  placeholder="Search members..." style={{ ...inputStyle, marginBottom: 8 }} />
                <div style={{ maxHeight: 220, overflowY: 'auto', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 10 }}>
                  {filtered.length === 0 ? (
                    <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No members found</div>
                  ) : filtered.map(p => {
                    const isSelected = selected.has(p.id);
                    return (
                      <div key={p.id} onClick={() => togglePlayer(p.id)} style={{
                        display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px',
                        cursor: 'pointer', borderBottom: '1px solid var(--border)',
                        background: isSelected ? 'rgba(74,222,128,0.06)' : 'transparent',
                      }}>
                        <div style={{
                          width: 18, height: 18, borderRadius: 4, flexShrink: 0,
                          background: isSelected ? '#4ade80' : 'var(--bg-input)',
                          border: `1.5px solid ${isSelected ? '#4ade80' : 'var(--border-card)'}`,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          {isSelected && <span style={{ fontSize: 11, color: '#052e0f', fontWeight: 900 }}>✓</span>}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{formatName(p.name)}</div>
                      </div>
                    );
                  })}
                </div>
                {selected.size > 0 && (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>{selected.size} member{selected.size !== 1 ? 's' : ''} selected</div>
                )}
              </div>
            )}
          </div>

          <button onClick={handleSend} disabled={sending || !title || !body} style={{
            width: '100%', padding: '13px', borderRadius: 12, border: 'none',
            cursor: sending || !title || !body ? 'not-allowed' : 'pointer',
            background: sending || !title || !body ? 'var(--bg-input)' : BRAND.primary,
            color: sending || !title || !body ? 'var(--text-muted)' : '#ffffff',
            fontFamily: "'DM Sans', sans-serif", fontSize: 14, fontWeight: 800,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            opacity: sending || !title || !body ? 0.6 : 1,
          }}>
            <Send size={15} />{sending ? 'Sending...' : 'Send Banner'}
          </button>
        </div>
      )}

      {view === 'history' && (
        <div>
          {loadingHistory ? (
            <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 13 }}>Loading...</div>
          ) : history.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📭</div>
              <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>No banners sent yet</div>
            </div>
          ) : history.map(b => (
            <div key={b.id} style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', marginBottom: 8 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 3 }}>{b.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4, marginBottom: 6 }}>{b.body}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {b.all_members ? 'All members' : `${(b.recipient_ids || []).length} members`} · {formatDate(b.sent_at)}
                  </div>
                </div>
                <button onClick={() => deleteBanner(b.id)} style={{
                  flexShrink: 0, padding: '6px 10px', borderRadius: 8,
                  background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
                  color: '#f87171', cursor: 'pointer', fontSize: 11, fontFamily: "'DM Sans', sans-serif", fontWeight: 600,
                }}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// BINGO ICON
// ═══════════════════════════════════════════════════════════════════════════════

function BingoIcon({ size = 18, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="3" y1="9" x2="21" y2="9" />
      <line x1="3" y1="15" x2="21" y2="15" />
      <line x1="9" y1="3" x2="9" y2="21" />
      <line x1="15" y1="3" x2="15" y2="21" />
    </svg>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION: BAG TAGS
// ═══════════════════════════════════════════════════════════════════════════════

const BagTagsSection = ({ players, showToast, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [editVal, setEditVal] = useState('');
  const [saving, setSaving] = useState(false);

  const sorted = [...(players || [])]
    .filter(p => p.status === 'Active')
    .sort((a, b) => {
      if (a.bagTag && b.bagTag) return a.bagTag - b.bagTag;
      if (a.bagTag) return -1;
      if (b.bagTag) return 1;
      return (a.name || '').localeCompare(b.name || '');
    });

  const filtered = sorted.filter(p =>
    !search || formatName(p.name).toLowerCase().includes(search.toLowerCase())
  );

  const tagsInUse = new Set(players.map(p => p.bagTag).filter(Boolean));

  const startEdit = (p) => {
    setEditing(p.id);
    setEditVal(p.bagTag ? String(p.bagTag) : '');
  };

  const cancelEdit = () => { setEditing(null); setEditVal(''); };

  const saveTag = async (p) => {
    const newTag = editVal.trim() ? parseInt(editVal.trim()) : null;
    if (editVal.trim() && (isNaN(newTag) || newTag < 1)) {
      showToast('Tag must be a positive number', 'error'); return;
    }
    if (newTag && tagsInUse.has(newTag) && p.bagTag !== newTag) {
      const clash = players.find(x => x.bagTag === newTag && x.id !== p.id);
      if (clash) { showToast(`#${newTag} is held by ${formatName(clash.name)}`, 'error'); return; }
    }
    setSaving(true);
    const { error } = await supabase
      .from('players')
      .update({ bag_tag: newTag, updated_at: new Date().toISOString() })
      .eq('player_id', p.id);
    setSaving(false);
    if (error) { showToast(`Error: ${error.message}`, 'error'); return; }
    showToast(newTag ? `#${newTag} assigned to ${formatName(p.name)}` : `Tag cleared for ${formatName(p.name)}`);
    setEditing(null);
    setEditVal('');
    onRefresh?.();
  };

  const clearTag = async (p) => {
    if (!window.confirm(`Clear tag #${p.bagTag} from ${formatName(p.name)}?`)) return;
    setSaving(true);
    await supabase.from('players').update({ bag_tag: null }).eq('player_id', p.id);
    setSaving(false);
    showToast(`Tag cleared for ${formatName(p.name)}`);
    onRefresh?.();
  };

  const tagged = sorted.filter(p => p.bagTag).length;
  const untagged = sorted.length - tagged;

  return (
    <div>
      <SectionHead>Bag Tags ({tagged} assigned · {untagged} untagged)</SectionHead>

      <div style={{ marginBottom: 12 }}>
        <Inp value={search} onChange={e => setSearch(e.target.value)} placeholder="Search players..." />
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 13 }}>No players found</div>
      ) : filtered.map(p => {
        const isEditing = editing === p.id;
        return (
          <div key={p.id} style={{
            background: 'var(--bg-card)', border: '1px solid var(--border-card)',
            borderRadius: 12, padding: '12px 14px', marginBottom: 8,
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <div style={{
              width: 40, height: 40, borderRadius: 10, flexShrink: 0,
              background: p.bagTag
                ? `linear-gradient(135deg, ${BRAND.primary}, ${BRAND.accent})`
                : 'var(--bg-input)',
              border: p.bagTag ? '1px solid rgba(74,222,128,0.3)' : '1px solid var(--border-card)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {p.bagTag
                ? <span style={{ fontSize: 13, fontWeight: 800, color: '#ffffff', fontFamily: "'Syne', sans-serif" }}>#{p.bagTag}</span>
                : <Tag size={16} color="var(--text-muted)" />
              }
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {formatName(p.name)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>{p.division}</div>
            </div>

            {isEditing ? (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                <input
                  type="number" min="1" value={editVal}
                  onChange={e => setEditVal(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') saveTag(p); if (e.key === 'Escape') cancelEdit(); }}
                  placeholder="Tag #"
                  autoFocus
                  style={{
                    width: 70, padding: '6px 8px', borderRadius: 8,
                    background: 'var(--bg-input)', border: '1px solid var(--border-card)',
                    color: 'var(--text-primary)', fontFamily: "'DM Sans', sans-serif",
                    fontSize: 13, fontWeight: 700, outline: 'none', textAlign: 'center',
                  }}
                />
                <button onClick={() => saveTag(p)} disabled={saving} style={{
                  padding: '6px 10px', borderRadius: 8, cursor: 'pointer',
                  background: `linear-gradient(135deg, ${BRAND.primary}, ${BRAND.accent})`,
                  border: '1px solid rgba(74,222,128,0.3)', color: '#ffffff',
                  fontSize: 12, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
                }}>Save</button>
                <button onClick={cancelEdit} style={{
                  padding: '6px 8px', borderRadius: 8, cursor: 'pointer',
                  background: 'var(--bg-input)', border: '1px solid var(--border-card)',
                  color: 'var(--text-secondary)', fontSize: 12, fontFamily: "'DM Sans', sans-serif",
                }}>✕</button>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button onClick={() => startEdit(p)} style={{
                  padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
                  background: 'var(--bg-input)', border: '1px solid var(--border-card)',
                  color: 'var(--text-secondary)', fontSize: 12, fontWeight: 600,
                  fontFamily: "'DM Sans', sans-serif",
                }}>{p.bagTag ? 'Change' : 'Assign'}</button>
                {p.bagTag && (
                  <button onClick={() => clearTag(p)} style={{
                    padding: '6px 8px', borderRadius: 8, cursor: 'pointer',
                    background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)',
                    color: '#f87171', fontSize: 12, fontFamily: "'DM Sans', sans-serif",
                  }}>✕</button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ─── ANALYTICS SECTION ───────────────────────────────────────────────────────
const AnalyticsSection = ({ players }) => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState([]);
  const [summary, setSummary] = useState({ totalRounds: 0, totalPlayers: 0, activeThisMonth: 0 });
  const [sort, setSort] = useState('rounds'); // rounds | name | last_active

  useEffect(() => { loadAnalytics(); }, []);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const { data: scores } = await supabase
        .from('round_scores')
        .select('player_id, round_id, submitted_at');

      const { data: rounds } = await supabase
        .from('rounds')
        .select('id, scheduled_date, status')
        .eq('status', 'complete');

      const { data: rawPlayers } = await supabase
        .from('players')
        .select('player_id, player_name, last_seen')
        .eq('player_status', 'Active');

      const completedIds = new Set((rounds || []).map(r => r.id));
      const roundDateMap = {};
      (rounds || []).forEach(r => { roundDateMap[r.id] = r.scheduled_date; });

      const now = new Date();
      const monthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate()).toISOString();

      const playerMap = {};
      (rawPlayers || []).forEach(p => {
        playerMap[p.player_id] = { id: p.player_id, name: p.player_name, rounds: 0, lastRound: null, lastSeen: p.last_seen };
      });

      (scores || []).forEach(s => {
        if (!completedIds.has(s.round_id)) return;
        if (!playerMap[s.player_id]) return;
        playerMap[s.player_id].rounds++;
        const d = roundDateMap[s.round_id] || s.submitted_at;
        if (!playerMap[s.player_id].lastRound || d > playerMap[s.player_id].lastRound)
          playerMap[s.player_id].lastRound = d;
      });

      const rows = Object.values(playerMap);
      const activeThisMonth = rows.filter(r => r.lastSeen && r.lastSeen > monthAgo).length;

      setSummary({
        totalRounds: (scores || []).filter(s => completedIds.has(s.round_id)).length,
        totalPlayers: rows.length,
        activeThisMonth,
      });
      setStats(rows);
    } catch (e) {
      console.error('Analytics load error:', e);
    }
    setLoading(false);
  };

  const sorted = [...stats].sort((a, b) => {
    if (sort === 'rounds') return b.rounds - a.rounds;
    if (sort === 'name') return (a.name || '').localeCompare(b.name || '');
    if (sort === 'last_active') {
      const al = a.lastSeen || a.lastRound || '';
      const bl = b.lastSeen || b.lastRound || '';
      return bl.localeCompare(al);
    }
    return 0;
  });

  const StatPill = ({ label, value, color = BRAND.light }) => (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', borderRadius: 14, padding: '14px 16px', textAlign: 'center', flex: 1 }}>
      <div style={{ fontSize: 24, fontWeight: 800, color, fontFamily: "'Syne', sans-serif" }}>{value}</div>
      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginTop: 2 }}>{label}</div>
    </div>
  );

  const SortBtn = ({ id, label }) => (
    <button onClick={() => setSort(id)} style={{
      padding: '6px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
      background: sort === id ? BRAND.primary : 'var(--bg-input)',
      color: sort === id ? '#fff' : 'var(--text-secondary)',
      fontFamily: "'DM Sans', sans-serif",
    }}>{label}</button>
  );

  const daysSince = (dateStr) => {
    if (!dateStr) return null;
    const diff = Math.floor((Date.now() - new Date(dateStr)) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff < 7) return `${diff}d ago`;
    if (diff < 30) return `${Math.floor(diff / 7)}w ago`;
    if (diff < 365) return `${Math.floor(diff / 30)}mo ago`;
    return `${Math.floor(diff / 365)}y ago`;
  };

  return (
    <div style={{ padding: '0 0 40px' }}>
      <SectionHead>App Analytics</SectionHead>

      <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
        <StatPill label="Members" value={summary.totalPlayers} />
        <StatPill label="Total Rounds" value={summary.totalRounds} color="#60a5fa" />
        <StatPill label="Active (30d)" value={summary.activeThisMonth} color="#4ade80" />
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
        <SortBtn id="rounds" label="Most Rounds" />
        <SortBtn id="last_active" label="Last Active" />
        <SortBtn id="name" label="Name" />
      </div>

      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', borderRadius: 14, overflow: 'hidden' }}>
        {loading ? (
          [1,2,3,4,5].map(i => (
            <div key={i} style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 12, alignItems: 'center' }}>
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-input)' }} />
              <div style={{ flex: 1 }}>
                <div style={{ width: '40%', height: 13, borderRadius: 4, background: 'var(--bg-input)', marginBottom: 6 }} />
                <div style={{ width: '25%', height: 11, borderRadius: 4, background: 'var(--bg-input)' }} />
              </div>
            </div>
          ))
        ) : sorted.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No data yet</div>
        ) : sorted.map((p, i) => {
          const lastActive = p.lastSeen || p.lastRound;
          const recentDays = lastActive ? Math.floor((Date.now() - new Date(lastActive)) / 86400000) : 999;
          const activityColor = recentDays <= 7 ? '#4ade80' : recentDays <= 30 ? '#fbbf24' : 'var(--text-muted)';
          return (
            <div key={p.id} style={{
              padding: '11px 16px', display: 'flex', alignItems: 'center', gap: 12,
              borderBottom: i < sorted.length - 1 ? '1px solid var(--border)' : 'none',
            }}>
              <div style={{
                width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                background: `linear-gradient(135deg, ${BRAND.primary}40, ${BRAND.accent}40)`,
                border: `1px solid ${BRAND.primary}30`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, fontWeight: 700, color: BRAND.light,
              }}>
                {formatName(p.name).charAt(0).toUpperCase()}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {formatName(p.name)}
                </div>
                <div style={{ fontSize: 11, color: activityColor, marginTop: 1 }}>
                  {lastActive ? `Last active ${daysSince(lastActive)}` : 'Never logged in'}
                </div>
              </div>

              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: p.rounds > 0 ? '#60a5fa' : 'var(--text-muted)', fontFamily: "'Syne', sans-serif" }}>
                  {p.rounds}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.8 }}>rounds</div>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 10 }}>
        Last active = most recent login or scored round
      </div>
    </div>
  );
};

// ─── MEMBER REQUESTS ADMIN SECTION ───────────────────────────────────────────
const MemberRequestsAdminSection = ({ currentUser, showToast }) => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending');
  const [notes, setNotes] = useState({});
  const [acting, setActing] = useState(null);

  useEffect(() => { loadRequests(); }, [filter]);

  const loadRequests = async () => {
    setLoading(true);
    const q = supabase.from('member_requests').select('*').order('created_at', { ascending: false });
    if (filter !== 'all') q.eq('status', filter);
    const { data } = await q;
    setRequests(data || []);
    setLoading(false);
  };

  const handleAction = async (id, status) => {
    setActing(id + status);
    const { error } = await supabase.from('member_requests').update({
      status,
      admin_notes: notes[id] || null,
      reviewed_at: new Date().toISOString(),
      reviewed_by: currentUser?.id,
    }).eq('id', id);
    if (error) { showToast('Error updating request', 'error'); }
    else { showToast(status === 'approved' ? 'Request approved ✓' : 'Request declined', status === 'approved' ? 'success' : 'info'); loadRequests(); }
    setActing(null);
  };

  const statusColor = { pending: '#fbbf24', approved: '#4ade80', declined: '#f87171' };
  const FilterBtn = ({ id, label }) => (
    <button onClick={() => setFilter(id)} style={{
      padding: '6px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
      background: filter === id ? BRAND.primary : 'var(--bg-input)',
      color: filter === id ? '#fff' : 'var(--text-secondary)',
      fontFamily: "'DM Sans', sans-serif",
    }}>{label}</button>
  );
return (
    <div style={{ padding: '0 0 40px' }}>
      <SectionHead>Member Requests</SectionHead>
      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        <FilterBtn id="pending" label="Pending" />
        <FilterBtn id="approved" label="Approved" />
        <FilterBtn id="declined" label="Declined" />
        <FilterBtn id="all" label="All" />
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Loading…</div>
      ) : requests.length === 0 ? (
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', borderRadius: 14, padding: 32, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
          No {filter === 'all' ? '' : filter} requests
        </div>
      ) : requests.map(r => (
        <div key={r.id} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', borderRadius: 14, padding: 16, marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>{r.full_name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{formatDate(r.created_at)}</div>
            </div>
            <span style={{
              fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1,
              padding: '3px 8px', borderRadius: 6,
              color: statusColor[r.status],
              background: `${statusColor[r.status]}18`,
              border: `1px solid ${statusColor[r.status]}40`,
            }}>{r.status}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
            {r.email && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>📧 {r.email}</div>}
            {r.phone && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>📱 {r.phone}</div>}
            {r.message && (
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', background: 'var(--bg-input)', borderRadius: 8, padding: '8px 10px', marginTop: 4 }}>
                💬 {r.message}
              </div>
            )}
          </div>

          {r.status === 'pending' && (
            <>
              <textarea
                placeholder="Admin notes (optional)…"
                value={notes[r.id] || ''}
                onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))}
                rows={2}
                style={{
                  width: '100%', padding: '8px 10px', borderRadius: 8, marginBottom: 10,
                  background: 'var(--bg-input)', border: '1px solid var(--border)',
                  color: 'var(--text-primary)', fontSize: 13, resize: 'vertical',
                  fontFamily: "'DM Sans', sans-serif", boxSizing: 'border-box',
                }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => handleAction(r.id, 'approved')} disabled={!!acting} style={{
                  flex: 1, padding: '9px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: 'rgba(74,222,128,0.15)', color: '#4ade80',
                  fontSize: 13, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
                }}>
                  {acting === r.id + 'approved' ? '…' : '✓ Approve'}
                </button>
                <button onClick={() => handleAction(r.id, 'declined')} disabled={!!acting} style={{
                  flex: 1, padding: '9px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: 'rgba(248,113,113,0.1)', color: '#f87171',
                  fontSize: 13, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
                }}>
                  {acting === r.id + 'declined' ? '…' : '✕ Decline'}
                </button>
              </div>
            </>
          )}
          {r.admin_notes && r.status !== 'pending' && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, fontStyle: 'italic' }}>Notes: {r.admin_notes}</div>
          )}
        </div>
      ))}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN ADMIN PANEL
// ═══════════════════════════════════════════════════════════════════════════════

const NAV_ITEMS = [
  { id: 'tournaments',      label: 'Tournaments',    icon: Trophy },
  { id: 'members',          label: 'Members',        icon: Users },
  { id: 'bagtags',          label: 'Bag Tags',       icon: Tag },
  { id: 'courses',          label: 'Courses',        icon: MapPin },
  { id: 'requests',         label: 'Requests',       icon: FileText },
  { id: 'announcements',    label: 'Announcements',  icon: Megaphone },
  { id: 'achievements',     label: 'Achievements',   icon: Award },
  { id: 'messages',         label: 'Messages',       icon: Mail },
  { id: 'bingo',            label: 'Bingo',          icon: BingoIcon },
  { id: 'memberrequests',   label: 'Join Requests',  icon: UserPlus },
  { id: 'analytics',        label: 'Analytics',      icon: BarChart2 },
];

export const AdminPanel = ({ currentUser, tournaments, rounds: roundsProp, courses, players, onDataChanged, onBack, onForceSyncStandings,  syncingStandings = false,  syncSummary = '', pendingRequestsCount = 0 }) => {
  const [rounds, setRounds] = React.useState(roundsProp || []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (roundsProp && roundsProp.length > 0) { setRounds(roundsProp); return; }
    supabase.from('rounds').select('*').then(({ data }) => { if (data) setRounds(data); });
  }, [(roundsProp || []).map(r => r.id).join(',')]);

  const [activeSection, setActiveSection] = useState('tournaments');
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ message: msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const activeItem = NAV_ITEMS.find(n => n.id === activeSection);

  return (
    <div style={containerStyle}>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Header */}
      <div style={{
        background: 'var(--bg-header)',
        padding: '52px 20px 16px',
        borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ maxWidth: 520, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.light, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 4 }}>⚙️ Admin</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)', fontFamily: "'Syne', sans-serif" }}>{activeItem?.label}</div>
          </div>
          {/* Hamburger menu */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {onBack && (
              <button onClick={onBack} style={{
                background: 'var(--bg-input)', border: '1px solid var(--border-card)',
                borderRadius: 10, padding: '8px 12px', cursor: 'pointer', color: 'var(--text-secondary)',
                fontFamily: "'DM Sans', sans-serif", fontSize: 13, display: 'flex', alignItems: 'center', gap: 4,
              }}>
                <ChevronLeft size={15} /> Home
              </button>
            )}
            <button onClick={() => setMenuOpen(s => !s)} style={{
              background: 'var(--bg-input)', border: '1px solid var(--border)',
              borderRadius: 10, padding: '8px 12px', cursor: 'pointer', color: 'var(--text-primary)',
              display: 'flex', flexDirection: 'column', gap: 4,
            }}>
              {[0, 1, 2].map(i => <div key={i} style={{ width: 18, height: 2, background: 'var(--text-primary)', borderRadius: 1 }} />)}
            </button>
          </div>
        </div>
      </div>

      {/* Slide-out side menu */}
      {menuOpen && (
        <>
          <div onClick={() => setMenuOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 90 }} />
          <div style={{
            position: 'fixed', top: 0, right: 0, bottom: 0, width: 240,
            background: 'var(--bg-nav)', borderLeft: '1px solid var(--border-card)',
            zIndex: 100, paddingTop: 60, display: 'flex', flexDirection: 'column',
          }}>
            <div style={{ padding: '0 16px 16px', borderBottom: '1px solid var(--border)', marginBottom: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>Admin Panel</div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{formatName(currentUser.name)}</div>
            </div>
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const hasBadge = id === 'requests' && pendingRequestsCount > 0;
              return (
                <button key={id} onClick={() => { setActiveSection(id); setMenuOpen(false); }} style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '13px 20px',
                  background: activeSection === id ? 'rgba(74,222,128,0.1)' : 'transparent',
                  borderLeft: `3px solid ${activeSection === id ? BRAND.light : 'transparent'}`,
                  border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%',
                  fontFamily: "'DM Sans', sans-serif",
                }}>
                  <Icon size={18} color={activeSection === id ? BRAND.light : 'var(--text-secondary)'} />
                  <span style={{ flex: 1, fontSize: 14, fontWeight: activeSection === id ? 700 : 500, color: activeSection === id ? BRAND.light : 'var(--text-primary)' }}>
                    {label}
                  </span>
                  {hasBadge && (
                    <span style={{
                      background: '#f87171', color: 'var(--text-primary)', borderRadius: 10,
                      padding: '1px 7px', fontSize: 11, fontWeight: 800, marginRight: 8,
                    }}>
                      {pendingRequestsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Content */}
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '24px 20px' }}>
        {activeSection === 'tournaments' && (
          <TournamentsSection tournaments={tournaments} rounds={rounds} courses={courses} players={players} onRefresh={onDataChanged} showToast={showToast} onForceSyncStandings={onForceSyncStandings}
    syncingStandings={syncingStandings} syncSummary={syncSummary} />
        )}
        {activeSection === 'members' && (
          <MembersSection players={players} onRefresh={onDataChanged} showToast={showToast} />
        )}
        {activeSection === 'bagtags' && (
          <BagTagsSection players={players} onRefresh={onDataChanged} showToast={showToast} />
        )}
        {activeSection === 'courses' && (
          <CoursesSection courses={courses} onRefresh={onDataChanged} showToast={showToast} />
        )}
        {activeSection === 'requests' && (
          <RequestsSection courses={courses} currentUser={currentUser} players={players} showToast={showToast} />
        )}
        {activeSection === 'announcements' && (
          <AnnouncementsSection currentUser={currentUser} showToast={showToast} />
        )}
        {activeSection === 'achievements' && (
          <AchievementsSection players={players} showToast={showToast} />
        )}
        {activeSection === 'bingo' && (
          <BingoAdminSection currentUser={currentUser} showToast={showToast} />
        )}
        {activeSection === 'messages' && (
          <MessagesSection currentUser={currentUser} players={players} showToast={showToast} />
        )}
        {activeSection === 'analytics' && (
          <AnalyticsSection players={players} />
        )}
        {activeSection === 'memberrequests' && (
          <MemberRequestsAdminSection currentUser={currentUser} showToast={showToast} />
        )}
      </div>

      <GlobalStyles />
    </div>
  );
};

const containerStyle = {
  minHeight: '100vh',
  background: 'var(--bg-page)',
  fontFamily: "'DM Sans', sans-serif", color: 'var(--text-primary)', paddingBottom: 90,
};

const GlobalStyles = () => (
  <style>{`
    @import url('https://googleapis.com');
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'DM Sans', sans-serif; } body { background: var(--bg-base); color: var(--text-primary); }
    button { font-family: 'DM Sans', sans-serif; }
    button:active { transform: scale(0.97); }
    textarea { font-family: 'DM Sans', sans-serif; }
    select option { background: var(--bg-nav); }
    input[type="date"] { color-scheme: dark; }
    input[type="checkbox"] { accent-color: ${BRAND.light}; width: 16px; height: 16px; }
  `}</style>
);


