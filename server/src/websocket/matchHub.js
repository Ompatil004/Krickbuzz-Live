import crypto from 'node:crypto';
import Ball from '../models/Ball.js';
import Match from '../models/Match.js';

const MAX_REPLAY_BUFFER = 500;
const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB slow-consumer limit

export function formatBallMessage(ball, match = null) {
  return JSON.stringify({
    type: 'ball',
    matchId: ball.matchId,
    seq: ball.seq,
    data: {
      matchCycleId: ball.matchCycleId || 1,
      innings: ball.innings,
      over: ball.over,
      ballInOver: ball.ballInOver,
      legalDelivery: ball.legalDelivery,
      batterRuns: ball.batterRuns,
      extraType: ball.extraType ?? null,
      extraRuns: ball.extraRuns,
      totalRuns: ball.totalRuns,
      wicket: ball.wicket,
      wicketType: ball.wicketType ?? null,
      batter: ball.batter,
      bowler: ball.bowler,
      commentary: ball.commentary ?? null,
      commentaryStatus: ball.commentaryStatus ?? 'pending',
    },
    ...(match
      ? {
          match: {
            title: match.title,
            venue: match.venue,
            matchNumber: match.matchNumber,
            scheduleIndex: match.scheduleIndex,
            teamA: match.teamA,
            teamB: match.teamB,
            toss: match.toss,
            status: match.status,
            currentInnings: match.currentInnings,
            battingTeam: match.battingTeam,
            bowlingTeam: match.bowlingTeam,
            target: match.target ?? null,
            winner: match.winner ?? null,
            firstInningsScore: match.firstInningsScore ?? null,
            scoreboard: match.scoreboard,
            matchCycleId: match.matchCycleId || 1,
            lastSeq: match.lastSeq || 0,
            striker: match.striker,
            nonStriker: match.nonStriker,
            currentBowler: match.currentBowler,
            inningsStats: match.inningsStats || [],
            inningsSummaries: match.inningsSummaries || [],
            ...((match.scoreboard?.legalBalls || 0) <= 1 && (match.currentInnings || 1) === 1
              ? { squads: match.squads || {} }
              : {}),
          },
        }
      : {}),
  });
}

export class MatchHub {
  constructor(instanceId = crypto.randomUUID().slice(0, 8)) {
    // Map<matchId, Set<ClientState>>
    this.rooms = new Map();
    this.instanceId = instanceId;
    this.pubSub = null;
  }

  attachPubSub(adapter) {
    this.pubSub = adapter;
  }

  detachPubSub() {
    this.pubSub = null;
  }

  #publishRemote(event) {
    if (!this.pubSub) return;
    Promise.resolve(
      this.pubSub.publish({
        originInstanceId: this.instanceId,
        event,
      })
    ).catch((err) => {
      console.warn('[WS] Pub/sub publish error:', err.message);
    });
  }

  handleRemoteBroadcast(envelope) {
    if (!envelope || envelope.originInstanceId === this.instanceId || !envelope.event) {
      return;
    }
    const ev = envelope.event;
    if (ev.type === 'ball') {
      this.#broadcastBallLocal(ev.ball, ev.match || null);
    } else if (ev.type === 'leaderboard:update') {
      this.#broadcastRoomPayload(ev.matchId, JSON.stringify(ev));
    } else if (ev.type === 'commentary:update') {
      this.#broadcastRoomPayload(ev.matchId, JSON.stringify(ev));
    } else if (ev.type === 'chat:message') {
      this.#broadcastRoomPayload(ev.matchId, JSON.stringify(ev));
    } else if (ev.type === 'innings:summary') {
      this.#broadcastRoomPayload(ev.matchId, JSON.stringify(ev));
    } else if (ev.type === 'schedule:update') {
      this.#broadcastRoomPayload(ev.matchId, JSON.stringify(ev));
    }
  }

  getClientCount(matchId) {
    if (matchId) {
      return this.rooms.get(matchId)?.size || 0;
    }
    let total = 0;
    for (const clients of this.rooms.values()) {
      total += clients.size;
    }
    return total;
  }

  async addClient(ws, matchId, since = 0) {
    const client = {
      ws,
      matchId,
      replaying: true,
      replayBuffer: [],
      lastSentSeq: since,
      isAlive: true,
    };

    if (!this.rooms.has(matchId)) {
      this.rooms.set(matchId, new Set());
    }
    this.rooms.get(matchId).add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        JSON.parse(raw.toString());
      } catch {
        // Safely ignore malformed client messages
      }
    });

    ws.on('close', () => {
      this.removeClient(client);
    });

    ws.on('error', () => {
      this.removeClient(client);
    });

    console.log(
      `[WS] Client connected to match "${matchId}" (since=${since}). Active clients: ${this.getClientCount()}`
    );

    try {
      // Load missed historical balls for the active match cycle while live balls buffer
      const activeMatch = await Match.findOne({ matchId }).select('matchCycleId').lean();
      const query = {
        matchId,
        seq: { $gt: since },
      };
      if (activeMatch?.matchCycleId) {
        query.matchCycleId = activeMatch.matchCycleId;
      }
      const historicalBalls = await Ball.find(query)
        .sort({ seq: 1 })
        .lean();

      if (ws.readyState !== ws.OPEN) return;

      for (const ball of historicalBalls) {
        if (!this.#sendBallToClient(client, ball)) return;
      }

      // Drain buffered live balls in ascending seq order, deduplicating by seq
      client.replayBuffer.sort((a, b) => a.seq - b.seq);
      for (const ball of client.replayBuffer) {
        if (ball.seq > client.lastSentSeq) {
          if (!this.#sendBallToClient(client, ball)) return;
        }
      }

      client.replayBuffer = [];
      client.replaying = false;
    } catch (err) {
      console.error(`[WS] Replay failed for match "${matchId}":`, err.message);
      if (ws.readyState === ws.OPEN) {
        ws.close(1011, 'Replay failed');
      }
      this.removeClient(client);
    }
  }

  removeClient(client) {
    const clients = this.rooms.get(client.matchId);
    if (!clients) return;

    if (clients.delete(client)) {
      if (clients.size === 0) {
        this.rooms.delete(client.matchId);
      }
      console.log(
        `[WS] Client disconnected from match "${client.matchId}". Active clients: ${this.getClientCount()}`
      );
    }
  }

  /**
   * Broadcasts a persisted ball to all clients subscribed to ball.matchId
   * (and publishes across instances when pub/sub is attached).
   */
  broadcastBall(ball, match = null) {
    this.#broadcastBallLocal(ball, match);
    this.#publishRemote({
      type: 'ball',
      matchId: ball.matchId,
      ball: ball?.toObject ? ball.toObject() : ball,
      match: match?.toObject ? match.toObject() : match,
    });
  }

  #broadcastBallLocal(ball, match = null) {
    const clients = this.rooms.get(ball.matchId);
    if (!clients || clients.size === 0) return;

    const serialized = formatBallMessage(ball, match);

    for (const client of clients) {
      if (client.ws.readyState !== client.ws.OPEN) {
        this.removeClient(client);
        continue;
      }

      if (client.replaying) {
        if (client.replayBuffer.length >= MAX_REPLAY_BUFFER) {
          console.warn(`[WS] Replay buffer overflow for match "${ball.matchId}", closing client`);
          client.ws.close(1008, 'Replay buffer overflow');
          this.removeClient(client);
          continue;
        }
        client.replayBuffer.push(ball);
        continue;
      }

      if (ball.seq > client.lastSentSeq) {
        this.#sendSerializedToClient(client, ball.seq, serialized);
      }
    }
  }

  #broadcastRoomPayload(matchId, payload) {
    const clients = this.rooms.get(matchId);
    if (!clients || clients.size === 0) return;

    for (const client of clients) {
      if (client.ws.readyState !== client.ws.OPEN) {
        this.removeClient(client);
        continue;
      }
      if (!client.replaying) {
        client.ws.send(payload);
      }
    }
  }

  /**
   * Broadcasts a leaderboard:update event to all live clients in a match room.
   */
  broadcastLeaderboard(matchId, leaderboard) {
    const event = {
      type: 'leaderboard:update',
      matchId,
      data: { leaderboard },
    };
    this.#broadcastRoomPayload(matchId, JSON.stringify(event));
    this.#publishRemote(event);
  }

  /**
   * Broadcasts a commentary:update event to all live clients in a match room.
   */
  broadcastCommentary(matchId, seq, commentary) {
    const event = {
      type: 'commentary:update',
      matchId,
      seq,
      commentary,
    };
    this.#broadcastRoomPayload(matchId, JSON.stringify(event));
    this.#publishRemote(event);
  }

  /**
   * Broadcasts an innings:summary event (G2) when an innings completes.
   */
  broadcastInningsSummary(matchId, summary) {
    const event = {
      type: 'innings:summary',
      matchId,
      data: summary,
    };
    this.#broadcastRoomPayload(matchId, JSON.stringify(event));
    this.#publishRemote(event);
  }

  /**
   * Broadcasts a schedule:update event when demo transitions to the next World Cup match.
   */
  broadcastScheduleUpdate(matchId, data) {
    const event = {
      type: 'schedule:update',
      matchId,
      data,
    };
    this.#broadcastRoomPayload(matchId, JSON.stringify(event));
    this.#publishRemote(event);
  }

  /**
   * Broadcasts a chat:message event to all live clients in a match room.
   */
  broadcastChatMessage(matchId, messageData) {
    const event = {
      type: 'chat:message',
      matchId,
      data: messageData,
    };
    this.#broadcastRoomPayload(matchId, JSON.stringify(event));
    this.#publishRemote(event);
  }

  #sendBallToClient(client, ball) {
    if (ball.seq <= client.lastSentSeq) return true;
    return this.#sendSerializedToClient(client, ball.seq, formatBallMessage(ball));
  }

  #sendSerializedToClient(client, seq, serialized) {
    if (client.ws.readyState !== client.ws.OPEN) {
      this.removeClient(client);
      return false;
    }

    if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      console.warn(`[WS] Slow consumer detected on match "${client.matchId}", disconnecting`);
      client.ws.close(1008, 'Slow consumer');
      this.removeClient(client);
      return false;
    }

    client.ws.send(serialized);
    client.lastSentSeq = seq;
    return true;
  }

  pingAll() {
    for (const clients of this.rooms.values()) {
      for (const client of clients) {
        if (!client.isAlive) {
          client.ws.terminate();
          this.removeClient(client);
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === client.ws.OPEN) {
          client.ws.ping();
        }
      }
    }
  }

  closeAll() {
    for (const clients of this.rooms.values()) {
      for (const client of clients) {
        client.ws.close(1001, 'Server shutting down');
      }
    }
    this.rooms.clear();
  }
}

export const matchHub = new MatchHub();
