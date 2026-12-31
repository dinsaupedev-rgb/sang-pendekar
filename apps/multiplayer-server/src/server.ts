import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import type { ClientMessage } from '@silat/shared';
import { MatchmakingHub, type ClientPeer } from './room.js';

const PORT = Number(process.env.WS_PORT || process.env.PORT || 8080);
const hub = new MatchmakingHub();

const httpServer = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'sang-pendekar-multiplayer-ws',
        ...hub.getStats(),
      })
    );
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws) => {
  const peer: ClientPeer = {
    id: crypto.randomBytes(4).toString('hex'),
    ws,
    roomCode: null,
    slot: null,
    fighterId: 'satria',
    stageId: 'keraton_pendopo',
  };

  ws.send(
    JSON.stringify({
      type: 'welcome',
      clientId: peer.id,
      serverTime: Date.now(),
    })
  );

  ws.on('message', (raw) => {
    try {
      const parsed = JSON.parse(raw.toString('utf8')) as ClientMessage;
      if (parsed && typeof parsed.type === 'string') {
        hub.handleMessage(peer, parsed);
      }
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid WebSocket JSON payload.' }));
    }
  });

  ws.on('close', () => {
    hub.handleDisconnect(peer);
  });

  ws.on('error', () => {
    hub.handleDisconnect(peer);
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[multiplayer-server] WebSocket arena server listening on ws://localhost:${PORT}`);
});
