import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { GameState } from '@catan/engine';

export interface MatchHistoryRow {
  id: number;
  room_code: string;
  mode: string;
  winner_name: string;
  winner_vp: number;
  players_json: string;
  total_turns: number;
  finished_at: number;
}

export class Storage {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        state_json TEXT NOT NULL,
        tokens_json TEXT NOT NULL,
        recorded_win INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS match_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_code TEXT NOT NULL,
        mode TEXT NOT NULL,
        winner_name TEXT NOT NULL,
        winner_vp INTEGER NOT NULL,
        players_json TEXT NOT NULL,
        total_turns INTEGER NOT NULL,
        finished_at INTEGER NOT NULL
      );
    `);
  }

  saveRoom(code: string, state: GameState, tokens: Record<string, string>, recordedWin: boolean): void {
    const stmt = this.db.prepare(`
      INSERT INTO rooms (code, state_json, tokens_json, recorded_win, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET
        state_json = excluded.state_json,
        tokens_json = excluded.tokens_json,
        recorded_win = excluded.recorded_win,
        updated_at = excluded.updated_at
    `);
    stmt.run(code, JSON.stringify(state), JSON.stringify(tokens), recordedWin ? 1 : 0, Date.now());
  }

  loadActiveRooms(): Array<{
    code: string;
    state: GameState;
    tokens: Record<string, string>;
    recordedWin: boolean;
  }> {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000; // last 24h
    const rows = this.db
      .prepare('SELECT code, state_json, tokens_json, recorded_win FROM rooms WHERE updated_at > ?')
      .all(cutoff) as Array<{ code: string; state_json: string; tokens_json: string; recorded_win: number }>;

    const result: Array<{ code: string; state: GameState; tokens: Record<string, string>; recordedWin: boolean }> = [];
    for (const row of rows) {
      try {
        result.push({
          code: row.code,
          state: JSON.parse(row.state_json) as GameState,
          tokens: JSON.parse(row.tokens_json) as Record<string, string>,
          recordedWin: row.recorded_win === 1,
        });
      } catch {
        // Skip corrupted room JSON
      }
    }
    return result;
  }

  pruneOldRooms(): void {
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    this.db.prepare('DELETE FROM rooms WHERE updated_at < ?').run(cutoff);
  }

  recordMatch(
    roomCode: string,
    mode: string,
    winnerName: string,
    winnerVp: number,
    players: Array<{ name: string; color: string; vp: number }>,
    totalTurns: number,
  ): void {
    this.db
      .prepare(
        `INSERT INTO match_history (room_code, mode, winner_name, winner_vp, players_json, total_turns, finished_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(roomCode, mode, winnerName, winnerVp, JSON.stringify(players), totalTurns, Date.now());
  }

  getStats(): {
    recentMatches: Array<{
      id: number;
      roomCode: string;
      mode: string;
      winnerName: string;
      winnerVp: number;
      players: Array<{ name: string; color: string; vp: number }>;
      totalTurns: number;
      finishedAt: number;
    }>;
    leaderboard: Array<{ name: string; wins: number; games: number }>;
  } {
    const rows = this.db
      .prepare('SELECT * FROM match_history ORDER BY finished_at DESC LIMIT 30')
      .all() as unknown as MatchHistoryRow[];

    const recentMatches = rows.map((r) => ({
      id: r.id,
      roomCode: r.room_code,
      mode: r.mode,
      winnerName: r.winner_name,
      winnerVp: r.winner_vp,
      players: JSON.parse(r.players_json) as Array<{ name: string; color: string; vp: number }>,
      totalTurns: r.total_turns,
      finishedAt: r.finished_at,
    }));

    const counts = new Map<string, { wins: number; games: number }>();
    for (const m of recentMatches) {
      for (const p of m.players) {
        const key = p.name.trim();
        const entry = counts.get(key) ?? { wins: 0, games: 0 };
        entry.games += 1;
        if (key === m.winnerName.trim()) entry.wins += 1;
        counts.set(key, entry);
      }
    }

    const leaderboard = Array.from(counts.entries())
      .map(([name, c]) => ({ name, wins: c.wins, games: c.games }))
      .sort((a, b) => b.wins - a.wins || b.games - a.games)
      .slice(0, 15);

    return { recentMatches, leaderboard };
  }
}
