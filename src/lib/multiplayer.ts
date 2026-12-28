import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Move, Player } from '../game/types';
import { supabase } from './supabase';

export type OnlineRole = 'X' | 'O' | 'spectator';

export interface ReactionPayload {
  id: string;
  emoji: string;
  sender: string;
}

export interface RoomCallbacks {
  onMove: (boardIndex: number, cellIndex: number, player: Player) => void;
  onReset: () => void;
  onReaction: (reaction: ReactionPayload) => void;
  onSyncRequest: () => void;
  onSyncState: (history: Move[]) => void;
  onPresenceChange: (players: { x: boolean; o: boolean; spectators: number }) => void;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function createRoomChannel(
  roomCode: string,
  role: OnlineRole,
  clientId: string,
  callbacks: RoomCallbacks
): RealtimeChannel | null {
  if (!supabase) return null;

  const channel = supabase.channel(`room:${roomCode.toUpperCase()}`, {
    config: {
      broadcast: { self: false },
      presence: { key: clientId },
    },
  });

  channel
    .on('broadcast', { event: 'move' }, ({ payload }) => {
      if (payload && typeof payload.boardIndex === 'number' && typeof payload.cellIndex === 'number') {
        callbacks.onMove(payload.boardIndex, payload.cellIndex, payload.player);
      }
    })
    .on('broadcast', { event: 'reset' }, () => {
      callbacks.onReset();
    })
    .on('broadcast', { event: 'reaction' }, ({ payload }) => {
      if (payload && payload.emoji) {
        callbacks.onReaction(payload as ReactionPayload);
      }
    })
    .on('broadcast', { event: 'sync_request' }, () => {
      callbacks.onSyncRequest();
    })
    .on('broadcast', { event: 'sync_state' }, ({ payload }) => {
      if (payload && Array.isArray(payload.history)) {
        callbacks.onSyncState(payload.history as Move[]);
      }
    })
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<{ role: OnlineRole }>();
      let x = false;
      let o = false;
      let spectators = 0;

      Object.values(state).forEach((entries) => {
        entries.forEach((entry) => {
          if (entry.role === 'X') x = true;
          else if (entry.role === 'O') o = true;
          else spectators++;
        });
      });

      callbacks.onPresenceChange({ x, o, spectators });
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ role });
        // Ask existing host/players for the latest game history
        channel.send({
          type: 'broadcast',
          event: 'sync_request',
          payload: {},
        });
      }
    });

  return channel;
}
