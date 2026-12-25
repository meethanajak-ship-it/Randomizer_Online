/**
 * PartyManager (Phase 7): server-authoritative session-scoped party system
 * supporting up to 4 members, invite/accept/decline with TTL, leader transfer,
 * member kick, disconnect cleanup, and 18m EXP-sharing lookup.
 */
import { randomUUID } from 'node:crypto';
import {
  PARTY_EXP_SHARE_RANGE,
  PARTY_INVITE_TTL_MS,
  PARTY_MAX_MEMBERS,
  distance2D,
} from '@game/shared';
import type {
  AckResult,
  PartyInviteEvent,
  PartyMemberInfo,
  PartyState,
  Vec2,
} from '@game/shared';
import type { WorldContext, WorldPlayer } from './worldTypes.js';

interface InternalParty {
  readonly id: string;
  leaderId: string;
  readonly memberIds: string[];
}

interface PendingInvite {
  readonly inviteId: string;
  readonly partyId: string;
  readonly fromId: string;
  readonly fromName: string;
  readonly toId: string;
  readonly expiresAt: number;
}

export type GlobalPlayerLookup = (characterId: string) => WorldPlayer | undefined;

export class PartyManager {
  private readonly parties = new Map<string, InternalParty>();
  private readonly invites = new Map<string, PendingInvite>();
  private globalLookup: GlobalPlayerLookup | null = null;

  setGlobalLookup(lookup: GlobalPlayerLookup): void {
    this.globalLookup = lookup;
  }

  getPartyOf(characterId: string): {
    readonly id: string;
    readonly leaderId: string;
    readonly memberIds: readonly string[];
  } | null {
    for (const party of this.parties.values()) {
      if (party.memberIds.includes(characterId)) {
        return {
          id: party.id,
          leaderId: party.leaderId,
          memberIds: [...party.memberIds],
        };
      }
    }
    return null;
  }

  private resolvePlayer(ctx: WorldContext, characterId: string): WorldPlayer | undefined {
    return this.globalLookup ? this.globalLookup(characterId) : ctx.players.get(characterId);
  }

  private buildPartyState(ctx: WorldContext, party: InternalParty): PartyState {
    const members: PartyMemberInfo[] = [];
    for (const memberId of party.memberIds) {
      const p = this.resolvePlayer(ctx, memberId);
      if (!p) continue;
      members.push({
        characterId: p.characterId,
        name: p.name,
        job: p.job,
        baseLevel: p.baseLevel,
        hp: p.hp,
        maxHp: p.derived.maxHp,
        sp: p.sp,
        maxSp: p.derived.maxSp,
      });
    }
    return {
      id: party.id,
      leaderId: party.leaderId,
      members,
    };
  }

  private broadcastParty(ctx: WorldContext, party: InternalParty): PartyState {
    const state = this.buildPartyState(ctx, party);
    for (const memberId of party.memberIds) {
      const member = this.resolvePlayer(ctx, memberId);
      if (member) {
        ctx.callbacks.onPartyUpdate?.(member.socketId, state);
      }
    }
    return state;
  }

  pruneExpiredInvites(now: number): void {
    for (const [id, invite] of this.invites.entries()) {
      if (now >= invite.expiresAt) {
        this.invites.delete(id);
      }
    }
  }

  getPartyStateForPlayer(ctx: WorldContext, player: WorldPlayer): PartyState | null {
    if (!player.partyId) return null;
    const party = this.parties.get(player.partyId);
    if (!party) return null;
    return this.buildPartyState(ctx, party);
  }

  createParty(ctx: WorldContext, player: WorldPlayer): AckResult<PartyState> {
    if (player.partyId !== null) {
      return { ok: false, error: 'คุณอยู่ในปาร์ตี้อยู่แล้ว' };
    }

    const party: InternalParty = {
      id: `party_${randomUUID()}`,
      leaderId: player.characterId,
      memberIds: [player.characterId],
    };
    this.parties.set(party.id, party);
    player.partyId = party.id;

    const state = this.broadcastParty(ctx, party);
    return { ok: true, data: state };
  }

  invitePlayer(
    ctx: WorldContext,
    inviter: WorldPlayer,
    targetCharacterId: string,
    now: number,
  ): AckResult<{ invitedName: string }> {
    this.pruneExpiredInvites(now);

    if (targetCharacterId === inviter.characterId) {
      return { ok: false, error: 'ไม่สามารถเชิญตัวเองเข้าปาร์ตี้ได้' };
    }

    const target = this.resolvePlayer(ctx, targetCharacterId);
    if (!target) {
      return { ok: false, error: 'ไม่พบผู้เล่นดังกล่าวในเซิร์ฟเวอร์' };
    }

    if (target.partyId !== null) {
      return { ok: false, error: `${target.name} อยู่ในปาร์ตี้อื่นอยู่แล้ว` };
    }

    let party: InternalParty | undefined;
    if (inviter.partyId === null) {
      const created = this.createParty(ctx, inviter);
      if (!created.ok) return created;
      party = this.parties.get(created.data.id);
    } else {
      party = this.parties.get(inviter.partyId);
    }

    if (!party) {
      return { ok: false, error: 'ไม่พบข้อมูลปาร์ตี้' };
    }

    if (party.leaderId !== inviter.characterId) {
      return { ok: false, error: 'เฉพาะหัวหน้าปาร์ตี้เท่านั้นที่เชิญเพื่อนได้' };
    }

    if (party.memberIds.length >= PARTY_MAX_MEMBERS) {
      return { ok: false, error: `ปาร์ตี้เต็มแล้ว (สูงสุด ${PARTY_MAX_MEMBERS} คน)` };
    }

    // Prevent duplicate pending invites to the same target from the same party
    for (const existing of this.invites.values()) {
      if (existing.partyId === party.id && existing.toId === target.characterId) {
        return { ok: false, error: `ส่งคำเชิญถึง ${target.name} ไปแล้ว กรุณารอการตอบรับ` };
      }
    }

    const invite: PendingInvite = {
      inviteId: `inv_${randomUUID()}`,
      partyId: party.id,
      fromId: inviter.characterId,
      fromName: inviter.name,
      toId: target.characterId,
      expiresAt: now + PARTY_INVITE_TTL_MS,
    };
    this.invites.set(invite.inviteId, invite);

    const event: PartyInviteEvent = {
      inviteId: invite.inviteId,
      partyId: invite.partyId,
      fromId: invite.fromId,
      fromName: invite.fromName,
      expiresAt: invite.expiresAt,
    };
    ctx.callbacks.onPartyInvite?.(target.socketId, event);
    return { ok: true, data: { invitedName: target.name } };
  }

  respondInvite(
    ctx: WorldContext,
    responder: WorldPlayer,
    inviteId: string,
    accept: boolean,
    now: number,
  ): AckResult<PartyState | null> {
    this.pruneExpiredInvites(now);

    const invite = this.invites.get(inviteId);
    if (!invite || invite.toId !== responder.characterId) {
      return { ok: false, error: 'คำเชิญเข้าปาร์ตี้หมดอายุหรือไม่ถูกต้อง' };
    }

    this.invites.delete(inviteId);
    const inviter = this.resolvePlayer(ctx, invite.fromId);

    if (!accept) {
      if (inviter) {
        ctx.callbacks.onNotice?.(
          inviter.socketId,
          'invalid_intent',
          `${responder.name} ปฏิเสธคำเชิญเข้าปาร์ตี้`,
        );
      }
      return { ok: true, data: null };
    }

    if (responder.partyId !== null) {
      return { ok: false, error: 'คุณอยู่ในปาร์ตี้อื่นอยู่แล้ว' };
    }

    const party = this.parties.get(invite.partyId);
    if (!party) {
      return { ok: false, error: 'ปาร์ตี้นี้ถูกยุบไปแล้ว' };
    }

    if (party.memberIds.length >= PARTY_MAX_MEMBERS) {
      return { ok: false, error: 'ปาร์ตี้เต็มแล้ว' };
    }

    party.memberIds.push(responder.characterId);
    responder.partyId = party.id;

    // Clear any other pending invites for this responder
    for (const [id, pending] of this.invites.entries()) {
      if (pending.toId === responder.characterId) {
        this.invites.delete(id);
      }
    }

    const state = this.broadcastParty(ctx, party);
    return { ok: true, data: state };
  }

  leaveParty(ctx: WorldContext, player: WorldPlayer): AckResult<{ left: true }> {
    if (!player.partyId) {
      return { ok: false, error: 'คุณไม่ได้อยู่ในปาร์ตี้' };
    }
    this.removeMemberFromParty(ctx, player.characterId, player.partyId, player.socketId);
    return { ok: true, data: { left: true } };
  }

  kickMember(
    ctx: WorldContext,
    leader: WorldPlayer,
    targetCharacterId: string,
  ): AckResult<PartyState> {
    if (!leader.partyId) {
      return { ok: false, error: 'คุณไม่ได้อยู่ในปาร์ตี้' };
    }
    const party = this.parties.get(leader.partyId);
    if (!party) {
      leader.partyId = null;
      return { ok: false, error: 'ไม่พบข้อมูลปาร์ตี้' };
    }
    if (party.leaderId !== leader.characterId) {
      return { ok: false, error: 'เฉพาะหัวหน้าปาร์ตี้เท่านั้นที่เตะสมาชิกได้' };
    }
    if (targetCharacterId === leader.characterId) {
      return { ok: false, error: 'ไม่สามารถเตะตัวเองได้ กรุณาใช้ปุ่มออกจากปาร์ตี้' };
    }
    if (!party.memberIds.includes(targetCharacterId)) {
      return { ok: false, error: 'ผู้เล่นนี้ไม่ได้อยู่ในปาร์ตี้ของคุณ' };
    }

    const target = this.resolvePlayer(ctx, targetCharacterId);
    this.removeMemberFromParty(ctx, targetCharacterId, party.id, target?.socketId ?? null);
    if (target) {
      ctx.callbacks.onNotice?.(
        target.socketId,
        'invalid_intent',
        `คุณถูกเชิญออกจากปาร์ตี้โดย ${leader.name}`,
      );
    }

    const updated = this.parties.get(party.id);
    if (!updated) {
      return { ok: false, error: 'ปาร์ตี้ถูกยุบแล้ว' };
    }
    return { ok: true, data: this.buildPartyState(ctx, updated) };
  }

  handlePlayerRemoved(ctx: WorldContext, characterId: string, partyId: string | null): void {
    // Purge invites sent by or to this character
    for (const [id, pending] of this.invites.entries()) {
      if (pending.fromId === characterId || pending.toId === characterId) {
        this.invites.delete(id);
      }
    }
    if (partyId) {
      this.removeMemberFromParty(ctx, characterId, partyId, null);
    }
  }

  private removeMemberFromParty(
    ctx: WorldContext,
    characterId: string,
    partyId: string,
    removedSocketId: string | null,
  ): void {
    const party = this.parties.get(partyId);
    const player = this.resolvePlayer(ctx, characterId);
    if (player) {
      player.partyId = null;
    }
    if (removedSocketId) {
      ctx.callbacks.onPartyUpdate?.(removedSocketId, null);
    }
    if (!party) return;

    const idx = party.memberIds.indexOf(characterId);
    if (idx >= 0) {
      party.memberIds.splice(idx, 1);
    }

    // Purge any invites originating from this party if it is now empty
    if (party.memberIds.length === 0) {
      this.parties.delete(party.id);
      for (const [id, pending] of this.invites.entries()) {
        if (pending.partyId === party.id) {
          this.invites.delete(id);
        }
      }
      return;
    }

    // Transfer leadership if the leader left
    if (party.leaderId === characterId) {
      const nextLeader = party.memberIds[0];
      if (nextLeader) {
        party.leaderId = nextLeader;
        const nextLeaderPlayer = this.resolvePlayer(ctx, nextLeader);
        if (nextLeaderPlayer) {
          ctx.callbacks.onNotice?.(
            nextLeaderPlayer.socketId,
            'invalid_intent',
            'คุณได้รับตำแหน่งหัวหน้าปาร์ตี้คนใหม่',
          );
        }
      }
    }

    this.broadcastParty(ctx, party);
  }

  /**
   * Returns all living members of `player`'s party within `PARTY_EXP_SHARE_RANGE`
   * of `origin` (always returns `[player]` when solo).
   */
  getPartyMembersInRange(
    ctx: WorldContext,
    player: WorldPlayer,
    origin: Vec2,
  ): WorldPlayer[] {
    if (!player.partyId) {
      return player.state === 'dead' ? [] : [player];
    }
    const party = this.parties.get(player.partyId);
    if (!party) {
      return player.state === 'dead' ? [] : [player];
    }

    const eligible: WorldPlayer[] = [];
    for (const memberId of party.memberIds) {
      const member = ctx.players.get(memberId);
      if (!member || member.state === 'dead') continue;
      if (distance2D(member, origin) <= PARTY_EXP_SHARE_RANGE) {
        eligible.push(member);
      }
    }

    if (eligible.length === 0 && player.state !== 'dead') {
      eligible.push(player);
    }
    return eligible;
  }
}
