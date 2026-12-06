// src/utils/matchplayPools.js

/**
 * Generates up to `numRounds` (12) of round-robin pairings for a single pool.
 * Uses the standard circle method and loops/mirrors cycles if pool size < numRounds + 1.
 */
export function generatePoolSchedule(playerIds, numRounds = 12) {
  const list = [...playerIds];
  if (list.length < 2) return [];
  if (list.length % 2 === 1) list.push(null); // null = BYE

  const n = list.length;
  const singleCycleRounds = n - 1;
  const baseRounds = [];

  for (let r = 0; r < singleCycleRounds; r++) {
    const pairings = [];
    for (let i = 0; i < n / 2; i++) {
      const p1 = list[i];
      const p2 = list[n - 1 - i];
      if (p1 && p2) {
        pairings.push(r % 2 === 0 ? [p1, p2] : [p2, p1]);
      }
    }
    baseRounds.push(pairings);
    // Rotate all except index 0
    list.splice(1, 0, list.pop());
  }

  // Fill exact `numRounds` (e.g., 12 rounds -> 2 full cycles for 7 players)
  const schedule = [];
  for (let roundIdx = 0; roundIdx < numRounds; roundIdx++) {
    const cycle = Math.floor(roundIdx / singleCycleRounds);
    const template = baseRounds[roundIdx % singleCycleRounds];
    schedule.push(
      template.map(([p1, p2]) => (cycle % 2 === 1 ? [p2, p1] : [p1, p2]))
    );
  }
  return schedule;
}

/**
 * Calculates standings per pool from completed pool matches.
 * Points: Win = 2, Halve = 1, Loss = 0. Tiebreakers: Hole Diff -> Holes Won.
 */
export function calculatePoolStandings(pools, poolPlayers, matches, players) {
  const completedMatches = matches.filter(m => m.status === 'complete');

  return pools.map(pool => {
    const memberIds = poolPlayers
      .filter(pp => pp.pool_id === pool.id)
      .map(pp => pp.player_id);

    const rows = memberIds.map(pid => {
      const player = players.find(p => p.id === pid);
      const myMatches = completedMatches.filter(
        m => (m.pool_id === pool.id || m.pool_id == null) &&
             (m.player1_id === pid || m.player2_id === pid)
      );

      let played = 0, wins = 0, halves = 0, losses = 0, noShows = 0, points = 0;
      let holesFor = 0, holesAgainst = 0;

      myMatches.forEach(m => {
        const isP1 = m.player1_id === pid;
        const isNoShow = m.no_show_player_id === pid || m.is_no_show_for === pid;

        if (isNoShow) {
          noShows++;
          losses++;
          // 0 points for a no-show
          return;
        }

        played++;
        holesFor += isP1 ? (m.p1_holes_won || 0) : (m.p2_holes_won || 0);
        holesAgainst += isP1 ? (m.p2_holes_won || 0) : (m.p1_holes_won || 0);

        if (m.is_halved) {
          halves++;
          points += 2;
        } else if (m.winner_id === pid) {
          wins++;
          points += 4;
        } else {
          losses++;
          points += 1;
        }
      });

      const holeDiff = holesFor - holesAgainst;

      return {
        playerId: pid,
        player,
        poolId: pool.id,
        poolName: pool.name,
        played,
        wins,
        halves,
        losses,
        noShows,
        points,
        holesFor,
        holesAgainst,
        holeDiff,
      };
    });

    rows.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.holeDiff !== a.holeDiff) return b.holeDiff - a.holeDiff;
      return b.holesFor - a.holesFor;
    });

    return { pool, standings: rows };
  });
}

/**
 * Seeds Round 13 (Finals) from pool standings.
 * Rank #1s play for top spots, Rank #2s play next, etc.
 */
export function buildFinalsMatchups(poolStandings) {
  if (!poolStandings.length) return [];
  const maxRank = Math.max(...poolStandings.map(ps => ps.standings.length));
  const matchups = [];

  for (let rank = 0; rank < maxRank; rank++) {
    // Get all players at this rank across pools, ordered by pool points/diff
    const tierPlayers = poolStandings
      .map(ps => ps.standings[rank])
      .filter(Boolean)
      .sort((a, b) => (b.points - a.points) || (b.holeDiff - a.holeDiff));

    for (let i = 0; i + 1 < tierPlayers.length; i += 2) {
      const p1 = tierPlayers[i];
      const p2 = tierPlayers[i + 1];
      const placeStart = rank * poolStandings.length + i + 1;
      const label = placeStart === 1
        ? '🏆 Championship Final'
        : `Place ${placeStart}/${placeStart + 1} Playoff`;

      matchups.push({
        player1_id: p1.playerId,
        player2_id: p2.playerId,
        match_label: label,
      });
    }
  }
  return matchups;
}

