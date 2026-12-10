import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { EngineError, type GameAction, type RoomConfig } from '@catan/engine';
import { Storage } from './db.js';
import { RoomManager } from './roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.DB_PATH || path.resolve(__dirname, '../../../data/catan.sqlite');
const WEB_DIST = process.env.WEB_DIST || path.resolve(__dirname, '../../web/dist');

const storage = new Storage(DB_PATH);
storage.pruneOldRooms();
const rooms = new RoomManager(storage);

const app = express();
app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.getRoomCount() });
});

app.get('/api/stats', (_req, res) => {
  res.json(storage.getStats());
});

app.post('/api/rooms', (req, res) => {
  try {
    const body = req.body as { name?: string; config?: Partial<RoomConfig> };
    const name = typeof body?.name === 'string' ? body.name : 'Игрок 1';
    const created = rooms.createRoom(name, body?.config);
    res.json(created);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ошибка создания комнаты';
    res.status(400).json({ error: msg });
  }
});

app.post('/api/rooms/:code/join', (req, res) => {
  try {
    const body = req.body as { name?: string; token?: string };
    const name = typeof body?.name === 'string' ? body.name : 'Игрок';
    const joined = rooms.joinRoom(req.params.code, name, body?.token);
    res.json(joined);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ошибка входа в комнату';
    res.status(400).json({ error: msg });
  }
});

if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST, { maxAge: '1h', index: false }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) return next();
    res.sendFile(path.join(WEB_DIST, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface AuthedMeta {
  roomCode: string;
  playerId: string;
  alive: boolean;
}

const metaByWs = new WeakMap<WebSocket, AuthedMeta>();

wss.on('connection', (ws) => {
  ws.on('pong', () => {
    const m = metaByWs.get(ws);
    if (m) m.alive = true;
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as
        | { type: 'AUTH'; roomCode: string; token: string }
        | { type: 'ACTION'; action: GameAction }
        | { type: 'ADD_BOT' }
        | { type: 'REACTION'; reaction: string }
        | { type: 'LEAVE' };

      if (msg.type === 'AUTH') {
        const info = rooms.attachSocket(msg.roomCode, msg.token, ws);
        metaByWs.set(ws, { ...info, alive: true });
        return;
      }

      const meta = metaByWs.get(ws);
      if (!meta) {
        ws.send(JSON.stringify({ type: 'ERROR', message: 'Требуется авторизация' }));
        return;
      }

      if (msg.type === 'LEAVE') {
        rooms.leaveRoom(meta.roomCode, meta.playerId);
        return;
      }

      if (msg.type === 'ADD_BOT') {
        rooms.addBot(meta.roomCode, meta.playerId);
        return;
      }

      if (msg.type === 'REACTION') {
        rooms.sendReaction(meta.roomCode, meta.playerId, msg.reaction);
        return;
      }

      if (msg.type === 'ACTION') {
        rooms.handleAction(meta.roomCode, meta.playerId, msg.action);
      }
    } catch (err) {
      const message = err instanceof EngineError ? err.message : 'Некорректный запрос';
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'ERROR', message }));
      }
    }
  });

  ws.on('close', () => {
    const meta = metaByWs.get(ws);
    if (meta) {
      rooms.detachSocket(meta.roomCode, ws);
    }
  });
});

// WebSocket heartbeat
const hb = setInterval(() => {
  for (const ws of wss.clients) {
    const m = metaByWs.get(ws);
    if (m) {
      if (!m.alive) {
        ws.terminate();
        continue;
      }
      m.alive = false;
    }
    ws.ping();
  }
}, 25_000);

server.on('close', () => {
  clearInterval(hb);
  rooms.destroy();
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[catan-server] listening on :${PORT}`);
});
