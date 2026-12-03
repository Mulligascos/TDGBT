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
import { generatePoolSchedule, calculatePoolStandings, buildFinalsMatchups } from '../../utils/matchplayPools';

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
const MatchplayPoolsManager = ({ tournament, rounds, players, onRefresh, showToast }) => {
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
    const existingPoolMatches = matches.filter(m => m.pool_id);
    if (existingPoolMatches.length > 0 && !window.confirm('Regenerate all 12 pool rounds? Existing pool match results will be overwritten.')) {
      return;
    }

    setWorking(true);
    await supabase.from('matches').delete().eq('tournament_id', tournament.id).not('pool_id', 'is', null);

    const matchRows = [];
    pools.forEach(pool => {
      const pIds = poolPlayers.filter(pp => pp.pool_id === pool.id).map(pp => pp.player_id);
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
            status: 'scheduled',
          });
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
    setWorking(false);
    showToast(`Generated ${matchRows.length} matches across 12 rounds!`);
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

const TournamentsSection = ({ tournaments, rounds, courses, players, onRefresh, showToast }) => {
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
