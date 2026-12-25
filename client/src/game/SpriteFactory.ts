/**
 * SpriteFactory: builds HD-2D pixel-art textures for all 4 jobs and 3 monsters.
 * Uses procedural HTML5 Canvas placeholders (driven by @game/shared palettes)
 * and supports drop-in PNG overrides from `client/public/assets/` without
 * changing EntityRenderer. All textures enforce HD-2D rules:
 * NearestFilter, generateMipmaps=false, SRGBColorSpace.
 */
import * as THREE from 'three';
import {
  JOBS,
  JOB_IDS,
  MONSTERS,
  MOUNTS,
  MOUNT_IDS,
  NPCS,
  NPC_IDS,
  RESOURCE_NODES,
  RESOURCE_NODE_KINDS,
} from '@game/shared';
import type {
  ItemId,
  JobId,
  JobTier,
  MonsterId,
  MonsterSpriteArchetype,
  MountId,
  NpcId,
  ResourceNodeKind,
  StarterJobId,
} from '@game/shared';

export type JobSpriteFrame = 'idle' | 'walkA' | 'walkB';
export type MonsterSpriteFrame = 'idle' | 'move';

interface JobSpriteSet {
  idle: THREE.Texture;
  walkA: THREE.Texture;
  walkB: THREE.Texture;
  emissiveIdle: THREE.Texture;
  emissiveWalkA: THREE.Texture;
  emissiveWalkB: THREE.Texture;
}

interface MonsterSpriteSet {
  idle: THREE.Texture;
  move: THREE.Texture;
  emissiveIdle: THREE.Texture;
  emissiveMove: THREE.Texture;
}

/**
 * Drop-in PNG asset overrides (Art Pass).
 * Example: `{ samurai: '/assets/sprites/samurai.png' }`
 */
const CUSTOM_JOB_SPRITES: Partial<Record<JobId, string>> = {};
const CUSTOM_MONSTER_SPRITES: Partial<Record<MonsterId, string>> = {};

const GRID_SIZE = 16;
const PIXEL_SCALE = 8;

const FAMILY_IDLE_GRIDS: Readonly<Record<StarterJobId, readonly string[]>> = {
  drifter: [
    '.....OOOOOO.....',
    '....OPPPPPPO....',
    '...OPPPPPPPO....',
    '...OPOKKKKPO....',
    '...OPOKOKKPO....',
    '....OOKKKOO.....',
    '...OOAAAAAOO....',
    '..OPPASSSAPPO...',
    '..OPPSSSSSPPO...',
    '..OP.SSSSS.PO...',
    '..O..SSSSS..O...',
    '.....OO.OO......',
    '....OSS.SSO.....',
    '....OSS.SSO.....',
    '....OOO.OOO.....',
    '................',
  ],
  samurai: [
    '...O........O...',
    '..OAO.OOOO.OAO..',
    '...OAOSSSSOAO...',
    '....OSSSSSSO....',
    '....OSKKKKSO....',
    '....OSKOKKSO....',
    '...OOPPPPPPOO...',
    '..OPPPPAAPPPPO..',
    '..OPPPPPPPO..O..',
    '..OSPPPPPSO.OAO.',
    '..O.OSSSSO..OAO.',
    '....OPO.OPO..O..',
    '....OSO.OSO.....',
    '....OSO.OSO.....',
    '....OOO.OOO.....',
    '................',
  ],
  cybermage: [
    '.....OOOOOO.....',
    '....OPPPPPPO....',
    '...OPPPPPPPO....',
    '...OSSSSSSSO....',
    '...OSAAAAASO....',
    '....OSKKKSO.....',
    '...OOPPPPPPOO...',
    '..OPPPAAPPPPO.A.',
    '..OPPPPPPPPPOAAA',
    '..OP.PPPPP.PO.A.',
    '..O..PAAAP..O...',
    '....OPPPPPO.....',
    '....OSSSSSO.....',
    '....OSS.SSO.....',
    '....OOO.OOO.....',
    '................',
  ],
  gunner: [
    '....OOOOOOOO....',
    '...OPPPPPPPPO...',
    '...OAAAAAAAOO...',
    '...OSKKKKKKSO...',
    '...OSKAAAKKSO...',
    '....OOKKKKOO....',
    '...OOPPPPPPOO...',
    '..OPPPSSSSPPPO..',
    '..OPPSSSSSSOAO..',
    '..OP.SSSSSOAAAO.',
    '..O..SSSSS.OOO..',
    '.....OO.OO......',
    '....OSS.SSO.....',
    '....OPP.PPO.....',
    '....OOO.OOO.....',
    '................',
  ],
  assassin: [
    '....OOOOOOOO....',
    '...OSSSSSSSSO...',
    '..OSSPPPPPPSSO..',
    '..OSOKKKKKKOSO..',
    '..OSOAOKKOAOSO..',
    '...OOSAAAASOO...',
    '..OOOPPPPPPOOO..',
    '.OPPPAAAAAAPPPO.',
    '.OP.OPPPPPPO.PO.',
    '.A..OSSSSSSO..A.',
    'A...OPPPPPPO...A',
    '....OSO..OSO....',
    '...OSSO..OSSO...',
    '...OPO....OPO...',
    '...OOO....OOO...',
    '................',
  ],
  acolyte: [
    '....OAAAAAAO....',
    '...OA......AO...',
    '....OOOOOOOO....',
    '...OPPPPPPPPO...',
    '...OPKKKKKKPO...',
    '...OPKOKKOKPO...',
    '...OOPPPPPPOO...',
    '..OPPPWAAWPPPO..',
    '..OPPPWAAWPPPO..',
    '..OP.PPWWPP.PO..',
    '..O..PPWWPP..O..',
    '....OPPPPPPO....',
    '....OPOAAOPO....',
    '....OSS..SSO....',
    '....OOO..OOO....',
    '................',
  ],
};

function drawTierOverlay(
  ctx: CanvasRenderingContext2D,
  tier: JobTier,
  accent: string,
): void {
  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x * PIXEL_SCALE, y * PIXEL_SCALE, w * PIXEL_SCALE, h * PIXEL_SCALE);
  };

  if (tier === 2) {
    px(2, 6, 2, 1, '#e2e8f0');
    px(12, 6, 2, 1, '#e2e8f0');
    px(6, 0, 4, 1, accent);
    px(7, 0, 2, 1, '#ffffff');
  } else if (tier === 3) {
    px(5, 0, 1, 2, '#fde047');
    px(7, 0, 2, 2, '#fde047');
    px(10, 0, 1, 2, '#fde047');
    px(5, 1, 6, 1, '#f59e0b');
    px(0, 6, 2, 4, accent);
    px(14, 6, 2, 4, accent);
    px(1, 5, 1, 2, '#ffffff');
    px(14, 5, 1, 2, '#ffffff');
  }
}

const MONSTER_ARCHETYPE_GRIDS: Readonly<
  Record<MonsterSpriteArchetype, Readonly<Record<MonsterSpriteFrame, readonly string[]>>>
> = {
  slime: {
    idle: [
      '................',
      '................',
      '................',
      '................',
      '.....OOOOOO.....',
      '...OOPPPPPPOO...',
      '..OPPAAPPPPPPO..',
      '..OPPAPPPPPPPO..',
      '.OPPPPPPPPPPPPO.',
      '.OPPPOOPPPPOOPO.',
      '.OPPPOOPPPPOOPO.',
      '.OPPPPPPPPPPPPO.',
      '.OSSPPPPPPPPSSO.',
      '..OSSSSSSSSSSO..',
      '...OOOOOOOOOO...',
      '................',
    ],
    move: [
      '................',
      '................',
      '.....OOOOOO.....',
      '...OOPPPPPPOO...',
      '..OPPAAPPPPPPO..',
      '..OPPAPPPPPPPO..',
      '..OPPPPPPPPPPO..',
      '..OPPOOPPPOOPO..',
      '..OPPOOPPPOOPO..',
      '..OPPPPPPPPPPO..',
      '..OSPPPPPPPPSO..',
      '...OSSSSSSSSO...',
      '....OOOOOOOO....',
      '................',
      '................',
      '................',
    ],
  },
  goblin: {
    idle: [
      '......OOOO......',
      '.....OSSSSO.....',
      '....OSSSSSSO....',
      '...OSSSSSSSSO...',
      '.OOOPPPPPPPPOOO.',
      'OPPPPOAPPAOPPPPO',
      '.OOOPPPPPPPPOOO.',
      '....OSSSSSSO..A.',
      '...OSSSSSSSSOAAA',
      '...OSSSAASSSO.A.',
      '...OS.SSSS.SO.O.',
      '...O..SSSS..O.O.',
      '.....OP..PO...O.',
      '....OPO..OPO....',
      '....OOO..OOO....',
      '................',
    ],
    move: [
      '.......OOOO.....',
      '......OSSSSO....',
      '.....OSSSSSSO...',
      '....OSSSSSSSSO..',
      '..OOOPPPPPPPPOOO',
      '.OPPPPOAPPAOPPPO',
      '..OOOPPPPPPPPOOO',
      '.....OSSSSSSO.A.',
      '....OSSSSSSSSAAA',
      '....OSSSAASSSO..',
      '....OS.SSSS.SO..',
      '.....OSSSSSSO...',
      '....OPO...OPO...',
      '...OPO.....OPO..',
      '...OOO.....OOO..',
      '................',
    ],
  },
  wolf: {
    idle: [
      '................',
      '...........OO...',
      '..........OPO...',
      '.........OPPSO..',
      '...OOOOOOPPPPSO.',
      '..OPPPPPPPPAAPO.',
      '.OPSSSSPPPPPPPOO',
      '.OPPPPPPPPPPPPO.',
      '.OPPPSSSSSPPPPO.',
      '.OOPPSSSSSPPOO..',
      '..OPO.OOO.OPO...',
      '..OSO.....OSO...',
      '..OSO.....OSO...',
      '..OOO.....OOO...',
      '................',
      '................',
    ],
    move: [
      '................',
      '..........OO....',
      '.........OPO....',
      '........OPPSO...',
      '..OOOOOOPPPPSO..',
      '.OPPPPPPPPAAPO..',
      'OPSSSSPPPPPPPOO.',
      'OPPPPPPPPPPPPO..',
      '.OPPPSSSSSPPPO..',
      '..OPPSSSSSPPO...',
      '.OPO..OOO..OPO..',
      'OSO........OSO..',
      'OOO........OOO..',
      '................',
      '................',
      '................',
    ],
  },
  fairy: {
    idle: [
      '................',
      '..OO........OO..',
      '.OAAO.OOOO.OAAO.',
      'OAAAOOPPPPOOAAAO',
      '.OAAOPAWWAPOOAA.',
      '..OOOPPPPPPOOO..',
      '....OOPPPPOO....',
      '...OPPAWWAPPO...',
      '...OPPPPPPPPO...',
      '....OSSSSSSO....',
      '.....OSSSSO.....',
      '......OAAO......',
      '.......OO.......',
      '................',
      '................',
      '................',
    ],
    move: [
      '..OO........OO..',
      '.OAAO.OOOO.OAAO.',
      'OAAAOOPPPPOOAAAO',
      '.OAAOPAWWAPOOAA.',
      '..OOOPPPPPPOOO..',
      '....OOPPPPOO....',
      '...OPPAWWAPPO...',
      '...OPPPPPPPPO...',
      '....OSSSSSSO....',
      '.....OSSSSO.....',
      '......OAAO......',
      '.......OO.......',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  skeleton: {
    idle: [
      '.....OOOOOO.....',
      '....OPPPPPPO....',
      '...OPOAPPAOPO...',
      '...OPPPPPPPPO...',
      '....OPOWWOPO....',
      '.....OOOOOO.....',
      '...OOPPPPPPOO.W.',
      '..OP.PSSSSP.POW.',
      '..O..PPPPPP..OA.',
      '.....O.PP.O..O..',
      '....OPOOOOOPO...',
      '....OP....PO....',
      '....OP....PO....',
      '....OO....OO....',
      '................',
      '................',
    ],
    move: [
      '.....OOOOOO.....',
      '....OPPPPPPO....',
      '...OPOAPPAOPO...',
      '...OPPPPPPPPO...',
      '....OPOWWOPO..W.',
      '.....OOOOOO..OW.',
      '...OOPPPPPPOOAW.',
      '..OP.PSSSSP.PO..',
      '.....PPPPPP.....',
      '.....O.PP.O.....',
      '....OPOOOOOPO...',
      '...OP......PO...',
      '...OO......OO...',
      '................',
      '................',
      '................',
    ],
  },
  knight: {
    idle: [
      '.....OOOOOO.....',
      '....OAAAAAOO....',
      '...OPPPPPPPPO...',
      '...OPOAAAAOPO...',
      '....OSSSSSSO....',
      '..OOOPPPPPPOOO..',
      '.OPPPSSSSSSPPPO.',
      '.OPPPSSAASSPPPO.',
      '.OP.OPPPPPPO.POW',
      '.O..OSSSSSSO..AW',
      '....OPO..OPO..A.',
      '....OSO..OSO....',
      '....OSO..OSO....',
      '....OOO..OOO....',
      '................',
      '................',
    ],
    move: [
      '.....OOOOOO.....',
      '....OAAAAAOO....',
      '...OPPPPPPPPO...',
      '...OPOAAAAOPO...',
      '....OSSSSSSO..W.',
      '..OOOPPPPPPOOW..',
      '.OPPPSSSSSSPPPA.',
      '.OPPPSSAASSPPPO.',
      '.OP.OPPPPPPO.PO.',
      '....OSSSSSSO....',
      '...OPO....OPO...',
      '...OSO....OSO...',
      '...OOO....OOO...',
      '................',
      '................',
      '................',
    ],
  },
  golem: {
    idle: [
      '....OOOOOOOO....',
      '...OPPPPPPPPO...',
      '..OPPPAAAAPPPO..',
      '..OPPPWWWWPPPO..',
      '.OOPPPPPPPPPPOO.',
      'OPPPSSAAAASSPPPO',
      'OPPPSSAWWASSPPPO',
      'OPPPSSAAAASSPPPO',
      'OP..SSSSSSSS..PO',
      'OO..OSSSSSSO..OO',
      '....OPOOOOOPO...',
      '...OPSO..OSPO...',
      '...OSSO..OSSO...',
      '..OSSO....OSSO..',
      '..OOOO....OOOO..',
      '................',
    ],
    move: [
      '....OOOOOOOO....',
      '...OPPPPPPPPO...',
      '..OPPPAAAAPPPO..',
      '..OPPPWWWWPPPO..',
      '.OOPPPPPPPPPPOO.',
      'OPPPSSAAAASSPPPO',
      'OPPPSSAWWASSPPPO',
      'OPPPSSAAAASSPPPO',
      'OP..SSSSSSSS..PO',
      '....OSSSSSSO....',
      '...OPO.OO.OPO...',
      '..OPSO....OSPO..',
      '..OSSO....OSSO..',
      '..OOOO....OOOO..',
      '................',
      '................',
    ],
  },
  dragon: {
    idle: [
      'O..O..OOOO..O..O',
      'OA.O.OPPPPO.O.AO',
      'OAAOOPWWWWPOOAAO',
      'OAAAPPPPPPPPAAAO',
      'OPAAOPAAAAPOAAOP',
      'OPPPOPPPPPPOPPPO',
      'OPP.OPAAAAOP.PPO',
      'OP..OPPPPPPO..PO',
      'O...OSSSSSSO...O',
      '....OPAAAAPO....',
      '...OPPPPPPPPO...',
      '...OPO.OO.OPO...',
      '..OSSO....OSSO..',
      '..OAAO....OAAO..',
      '..OOOO....OOOO..',
      '................',
    ],
    move: [
      'O.OO..OOOO..OO.O',
      'OAAO.OPPPPO.OAAO',
      'OAAOOPWWWWPOOAAO',
      'OPAAAPPPPPPPAAOP',
      'OPPPOPAAAAPOPPPO',
      'OPP.OPPPPPPO.PPO',
      'OP..OPAAAAOP..PO',
      '....OPPPPPPO....',
      '...OSSSSSSSSO...',
      '...OPAAAAAAPO...',
      '..OPPPPPPPPPPO..',
      '..OPO..OO..OPO..',
      '.OSSO......OSSO.',
      '.OOOO......OOOO.',
      '................',
      '................',
    ],
  },
  samurai: {
    idle: [
      '...O........O...',
      '..OAO.OOOO.OAO..',
      '...OAOSSSSOAO...',
      '....OSSSSSSO....',
      '....OSAWWASO....',
      '....OSSSSSSO..W.',
      '...OOPPPPPPOO.W.',
      '..OPPPPAAPPPPOAW',
      '..OPPPPPPPPPPOAO',
      '..OSPPPPPPPSO.O.',
      '..O.OSSSSSSO....',
      '....OPO..OPO....',
      '....OSO..OSO....',
      '....OOO..OOO....',
      '................',
      '................',
    ],
    move: [
      '...O........O...',
      '..OAO.OOOO.OAO..',
      '...OAOSSSSOAO...',
      '....OSSSSSSO..W.',
      '....OSAWWASO.OW.',
      '....OSSSSSSO.AW.',
      '...OOPPPPPPOOA..',
      '..OPPPPAAPPPPO..',
      '..OPPPPPPPPPPO..',
      '....OSSSSSSO....',
      '...OPO....OPO...',
      '...OSO....OSO...',
      '...OOO....OOO...',
      '................',
      '................',
      '................',
    ],
  },
  yokai: {
    idle: [
      '.....OOOOOO.....',
      '...OOPPPPPPOO...',
      '..OPPPAAAAPPPO..',
      '..OPPAWWWWAPPO..',
      '..OPPAWOOAWPPO..',
      '..OPPPWWWWPPPO..',
      '..OPPPPPPPPPPO..',
      '...OPPSOOSSPO...',
      '...OPSSSSSSPO...',
      '....OPPPPPPO....',
      '...OP.OP.PO.O...',
      '...O..O..O......',
      '................',
      '................',
      '................',
      '................',
    ],
    move: [
      '...OOPPPPPPOO...',
      '..OPPPAAAAPPPO..',
      '..OPPAWWWWAPPO..',
      '..OPPAWOOAWPPO..',
      '..OPPPWWWWPPPO..',
      '..OPPPPPPPPPPO..',
      '...OPPSOOSSPO...',
      '...OPSSSSSSPO...',
      '....OPPPPPPO....',
      '..O..OP.PO..O...',
      '.....O...O......',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  tengu: {
    idle: [
      '....OOOOOOOO....',
      '..OOAAAAAAAOO...',
      '.OAAAAAAAAAAAAO.',
      '..OOSSSSSSSSOO..',
      '....OSWSSWSO....',
      '....OSSSSSSO..W.',
      '...OOPPPPPPOO.W.',
      '..OPPPPAAPPPPOAW',
      '..OPPPPPPPPPPOAO',
      '..OP.PPPPP.PO.O.',
      '..O..SSSSS..O...',
      '....OSSSSSO.....',
      '...OSS...SSO....',
      '...O.O...O.O....',
      '................',
      '................',
    ],
    move: [
      '.....OOOOOOOO...',
      '...OOAAAAAAAOO..',
      '..OAAAAAAAAAAAAO',
      '...OOSSSSSSSSOO.',
      '.....OSWSSWSO.W.',
      '.....OSSSSSSOW..',
      '....OOPPPPPPOAW.',
      '...OPPPPAAPPPPO.',
      '...OPPPPPPPPPPO.',
      '...OP.PPPPP.PO..',
      '.....OSSSSSSO...',
      '....OSS..SSSO...',
      '...OS......SO...',
      '................',
      '................',
      '................',
    ],
  },
  oni: {
    idle: [
      '..O..........O..',
      '.OAO..OOOO..OAO.',
      '..OAOOPPPPOOAO..',
      '...OOPPPPPPOO...',
      '..OPPOAOOAOPPO..',
      '..OPPPWWWWPPPO..',
      '..OOPPPPPPPPOO.A',
      '.OPPPSSSSSSPPPOA',
      '.OPPPSSAASSPPPAA',
      '.OP..SSSSSS.POOA',
      '.O..OSSSSSSO..O.',
      '....OPOOOOOPO...',
      '...OPSO..OSPO...',
      '...OSSO..OSSO...',
      '...OOOO..OOOO...',
      '................',
    ],
    move: [
      '..O..........O.A',
      '.OAO..OOOO..OAOA',
      '..OAOOPPPPOOAOAA',
      '...OOPPPPPPOO.OA',
      '..OPPOAOOAOPPO.O',
      '..OPPPWWWWPPPO..',
      '..OOPPPPPPPPOO..',
      '.OPPPSSSSSSPPPO.',
      '.OPPPSSAASSPPPO.',
      '.OP..SSSSSS..PO.',
      '.O..OSSSSSSO..O.',
      '...OPO.OO.OPO...',
      '..OPSO....OSPO..',
      '..OOOO....OOOO..',
      '................',
      '................',
    ],
  },
  drone: {
    idle: [
      '................',
      '....OOOOOOOO....',
      '..OOPPPPPPPPOO..',
      '.OPPPSSSSSSPPPO.',
      'OPPPSSAAAASSPPPO',
      'OPPSSAAWWAAASPPO',
      'OPPPSSAAAASSPPPO',
      '.OPPPSSSSSSPPPO.',
      '..OOPPPPPPPPOO..',
      '.OAAO..OO..OAAO.',
      '..OO...AA...OO..',
      '.......AA.......',
      '................',
      '................',
      '................',
      '................',
    ],
    move: [
      '....OOOOOOOO....',
      '..OOPPPPPPPPOO..',
      '.OPPPSSSSSSPPPO.',
      'OPPPSSAAAASSPPPO',
      'OPPSSAAWWAAASPPO',
      'OPPPSSAAAASSPPPO',
      '.OPPPSSSSSSPPPO.',
      '..OOPPPPPPPPOO..',
      '.OAAO..OO..OAAO.',
      '..AA...AA...AA..',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  mech: {
    idle: [
      '.A............A.',
      '..AA..OOOO..AA..',
      '...AAOPPPPOAA...',
      '....OOPPPPOO....',
      '...OPPAWWAPPO...',
      '..OOPPPPPPPPOO.A',
      '.OPPPSSSSSSPPPOA',
      'OPPPSSAWWASSPPPA',
      'OP.OPSSSSSSPO.PA',
      'O..OPPPPPPPPO..A',
      '...OSSSSSSSSO...',
      '...OPO.OO.OPO...',
      '..OPSO....OSPO..',
      '..OAAO....OAAO..',
      '..OOOO....OOOO..',
      '................',
    ],
    move: [
      'A..............A',
      '.AA...OOOO...AA.',
      '..AA.OPPPPO.AA..',
      '....OOPPPPOO...A',
      '...OPPAWWAPPO.AA',
      '..OOPPPPPPPPOOAA',
      '.OPPPSSSSSSPPPOA',
      'OPPPSSAWWASSPPPO',
      'OP.OPSSSSSSPO.PO',
      '...OPPPPPPPPO...',
      '...OSSSSSSSSO...',
      '..OPO..OO..OPO..',
      '.OPSO......OSPO.',
      '.OOOO......OOOO.',
      '................',
      '................',
    ],
  },
  cyborg: {
    idle: [
      '....OOOOOOOO....',
      '...OPPPPPPPPO...',
      '...OAAAAAAAOO...',
      '...OSAWWWWASO...',
      '....OSSSSSSO....',
      '..OOOPPPPPPOOO..',
      '.OPPPSSSSSSPPPO.',
      '.OPPPSSAASSPPOAO',
      '.OP..SSSSSS.OAAO',
      '.O...SSSSSS..OO.',
      '....OPO..OPO....',
      '....OSO..OSO....',
      '....OPO..OPO....',
      '....OOO..OOO....',
      '................',
      '................',
    ],
    move: [
      '....OOOOOOOO....',
      '...OPPPPPPPPO...',
      '...OAAAAAAAOO...',
      '...OSAWWWWASO...',
      '....OSSSSSSO....',
      '..OOOPPPPPPOOO..',
      '.OPPPSSSSSSPPPO.',
      '.OPPPSSAASSPPOAO',
      '.....SSSSSS.OAAO',
      '....OPO..OPO....',
      '...OSO....OSO...',
      '...OPO....OPO...',
      '...OOO....OOO...',
      '................',
      '................',
      '................',
    ],
  },
  valkyrie: {
    idle: [
      'A...O.OOOO.O...A',
      'AA.OAAWWWWAAO.AA',
      '.AAO.OPPPPO.OAA.',
      '..AA.OPWWPO.AA..',
      '.AAOOPPPPPPOOAA.',
      'AAOPPPAAAAPPPOAA',
      'A.OPPPSSSSPPPO.A',
      '..OP.PPSSPP.PO.W',
      '..O..PSSSSP..O.W',
      '.....OPPPPO...AW',
      '....OPO..OPO..A.',
      '....OSO..OSO....',
      '....OSO..OSO....',
      '....OOO..OOO....',
      '................',
      '................',
    ],
    move: [
      'AA..O.OOOO.O..AA',
      '.AAOAAWWWWAAOAA.',
      '..AA.OPPPPO.AA..',
      '.AA..OPWWPO..AA.',
      'AA.OOPPPPPPOO.AA',
      'A.OPPPAAAAPPPO.A',
      '..OPPPSSSSPPPO.W',
      '..OP.PPSSPP.POAW',
      '.....PSSSSP...A.',
      '....OPPPPPPO....',
      '...OPO....OPO...',
      '...OSO....OSO...',
      '...OOO....OOO...',
      '................',
      '................',
      '................',
    ],
  },
  imp: {
    idle: [
      '....O......O....',
      '...OAO....OAO...',
      '....OOPPPPOO....',
      '...OPPAWWAPPO...',
      '...OPPPPPPPPO...',
      '..OOOPSSSSPOOO..',
      '.OA.OPPPPPPO.AO.',
      '.O..OPAAAAPO..O.',
      '....OPPPPPPO....',
      '.....OP..PO.....',
      '....OSO..OSO....',
      '....OOO..OOO....',
      '................',
      '................',
      '................',
      '................',
    ],
    move: [
      '...O........O...',
      '..OAO......OAO..',
      '....OOPPPPOO....',
      '...OPPAWWAPPO...',
      '...OPPPPPPPPO...',
      '.OO.OPSSSSPO.OO.',
      'OA..OPPPPPPO..AO',
      '....OPAAAAPO....',
      '....OPPPPPPO....',
      '....OP....PO....',
      '...OSO....OSO...',
      '...OOO....OOO...',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  demon: {
    idle: [
      'O..O..OOOO..O..O',
      'OA.O.OAAAAO.O.AO',
      'OAAOOPPPPPPOOAAO',
      'OAAOPPAWWAPPOAAO',
      'OPAOOPPPPPPOOAPO',
      'OPPPSSSSSSSSPPPO',
      'OPP.OSSAAASS.PPO',
      'OP..OSAWWASO..PO',
      '....OPPPPPPO....',
      '...OPO.OO.OPO...',
      '...OPSO..OSPO...',
      '..OSSO....OSSO..',
      '..OAAO....OAAO..',
      '..OOOO....OOOO..',
      '................',
      '................',
    ],
    move: [
      'O.OO..OOOO..OO.O',
      'OAAO.OAAAAO.OAAO',
      'OAAOOPPPPPPOOAAO',
      'OPPOPPAWWAPPOPPO',
      'OPP.OPPPPPPO.PPO',
      'OP..SSSSSSSS..PO',
      '....OSSAAASS....',
      '....OSAWWASO....',
      '...OPPPPPPPPO...',
      '..OPO..OO..OPO..',
      '..OPSO....OSPO..',
      '.OSSO......OSSO.',
      '.OOOO......OOOO.',
      '................',
      '................',
      '................',
    ],
  },
  mimic: {
    idle: [
      '................',
      '................',
      '...OOOOOOOOOO...',
      '..OPPPPPPPPPPO..',
      '.OPPAAAAAAAAPPO.',
      '.OPOOOOOOOOOOPO.',
      '.OPOWOWWWOWOWPO.',
      '.OPOAAOOOOAAOPO.',
      '.OPOWWWWWWWWOPO.',
      '.OPOOOOOOOOOOPO.',
      '.OPPPPPPPPPPPPO.',
      '.OPSSAAAAAASSPO.',
      '..OSSSSSSSSSSO..',
      '...OO......OO...',
      '................',
      '................',
    ],
    move: [
      '................',
      '...OOOOOOOOOO...',
      '..OPPPPPPPPPPO..',
      '.OPPAAAAAAAAPPO.',
      '.OPOOOOOOOOOOPO.',
      '.OPOWWWOWWWOWPO.',
      '.OPOAAOOOOAAOPO.',
      '.OPOWWWWWWWWOPO.',
      '.OPOOOOOOOOOOPO.',
      '.OPPPPPPPPPPPPO.',
      '.OPSSAAAAAASSPO.',
      '..OSSSSSSSSSSO..',
      '..OO........OO..',
      '................',
      '................',
      '................',
    ],
  },
  emperor: {
    idle: [
      '.A..O.O..O.O..A.',
      'AAA.OAAWWAAO.AAA',
      '.A..OAAAAAOO..A.',
      '...OOPPPPPPOO...',
      '..OPPAWOOAWPPO..',
      '..OPPPPPPPPPPO..',
      '.OOPPSSSSSSPPOO.',
      'OPPPSSAAAASSPPPO',
      'OPPPSSAWWASSPPPO',
      'OP.OPSSSSSSPO.PO',
      'A..OPPPPPPPPO..A',
      '...OPPPPPPPO....',
      '..OSSP.OO.PSSO..',
      '..OAAO....OAAO..',
      '..OOOO....OOOO..',
      '................',
    ],
    move: [
      'A...O.O..O.O...A',
      '.AA.OAAWWAAO.AA.',
      '....OAAAAAOO....',
      '.A.OOPPPPPPOO.A.',
      'AAOPPAWOOAWPPOAA',
      '.AOPPPPPPPPPPOA.',
      '..OPPSSSSSSPPO..',
      '.OPPPSSAAASPPPO.',
      '.OPPPSSWWSSPPPO.',
      '.OP.OSSSSSSO.PO.',
      '....OPPPPPPO....',
      '...OSS.OO.SSO...',
      '..OAAO....OAAO..',
      '..OOOO....OOOO..',
      '................',
      '................',
    ],
  },
};

function configureHd2dTexture<T extends THREE.Texture>(tex: T): T {
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildWalkGrid(idle: readonly string[], stride: 'A' | 'B'): readonly string[] {
  const upper = idle.slice(1, 12);
  const legA = [
    '...OSS...SSO....',
    '..OSS.....SSO...',
    '..OOO.....OOO...',
    '................',
    '................',
  ];
  const legB = [
    '.....OSSSSO.....',
    '....OSS..SSO....',
    '....OOO..OOO....',
    '................',
    '................',
  ];
  const topPad = stride === 'A' ? '................' : (idle[0] ?? '................');
  return [topPad, ...upper.slice(0, 10), ...(stride === 'A' ? legA : legB)];
}

function renderGrid(
  grid: readonly string[],
  palette: { readonly primary: string; readonly secondary: string; readonly accent: string },
  includeSkin: boolean,
  tier?: JobTier,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = GRID_SIZE * PIXEL_SCALE;
  canvas.height = GRID_SIZE * PIXEL_SCALE;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const colorMap: Readonly<Record<string, string>> = {
      O: '#11131d',
      P: palette.primary,
      S: palette.secondary,
      A: palette.accent,
      W: '#ffffff',
      ...(includeSkin ? { K: '#f2c8a2' } : {}),
    };

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;

    const isSolid = (gx: number, gy: number): boolean => {
      if (gy < 0 || gy >= grid.length) return false;
      const r = grid[gy];
      if (!r || gx < 0 || gx >= r.length) return false;
      const ch = r[gx];
      return Boolean(ch && ch !== '.');
    };

    // Pass 1: 1px crisp dark silhouette outline around solid sprite cells
    ctx.fillStyle = '#090b12';
    for (let y = 0; y < grid.length; y += 1) {
      const row = grid[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x += 1) {
        if (isSolid(x, y)) continue;
        if (
          isSolid(x - 1, y) ||
          isSolid(x + 1, y) ||
          isSolid(x, y - 1) ||
          isSolid(x, y + 1)
        ) {
          ctx.fillRect(x * PIXEL_SCALE, y * PIXEL_SCALE, PIXEL_SCALE, PIXEL_SCALE);
        }
      }
    }

    // Pass 2: Main pixel art body
    for (let y = 0; y < grid.length; y += 1) {
      const row = grid[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x += 1) {
        const code = row[x];
        if (!code || code === '.') continue;
        const color = colorMap[code];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x * PIXEL_SCALE, y * PIXEL_SCALE, PIXEL_SCALE, PIXEL_SCALE);
      }
    }

    if (tier !== undefined) {
      drawTierOverlay(ctx, tier, palette.accent);
    }
  }

  return configureHd2dTexture(new THREE.CanvasTexture(canvas));
}

/**
 * Generates a selective emissiveMap texture containing ONLY glowing accent/eye/visor
 * pixels ('A' and 'W') so Selective Bloom lights up neon visors, laser blades, and
 * glowing monster eyes without washing out the rest of the sprite.
 */
function renderEmissiveGrid(
  grid: readonly string[],
  accentColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = GRID_SIZE * PIXEL_SCALE;
  canvas.height = GRID_SIZE * PIXEL_SCALE;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < grid.length; y += 1) {
      const row = grid[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x += 1) {
        const code = row[x];
        if (code === 'A') {
          ctx.fillStyle = accentColor;
          ctx.fillRect(x * PIXEL_SCALE, y * PIXEL_SCALE, PIXEL_SCALE, PIXEL_SCALE);
        } else if (code === 'W') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x * PIXEL_SCALE, y * PIXEL_SCALE, PIXEL_SCALE, PIXEL_SCALE);
        }
      }
    }
  }

  return configureHd2dTexture(new THREE.CanvasTexture(canvas));
}

const NPC_GRIDS: Readonly<Record<NpcId, readonly string[]>> = {
  npc_potion_alchemist: [
    '.....OOOOOO.....',
    '....OPPPPPPO....',
    '...OPAAAAAAOO...',
    '...OSKKKKKKSO...',
    '...OSKOKKOKSO...',
    '....OOKKKKOO....',
    '...OOPPPPPPOO...',
    '..OPPPWAAWPPPO.A',
    '..OPPPWAAWPPPOAA',
    '..OP.PPWWPP.PO.A',
    '..O..PPPPPP..O..',
    '....OPPPPPPO....',
    '....OSSSSSSO....',
    '....OSS..SSO....',
    '....OOO..OOO....',
    '................',
  ],
  npc_weapon_dealer: [
    '...O........O...',
    '..OAO.OOOO.OAO..',
    '...OAOSSSSOAO...',
    '....OSKKKKSO....',
    '....OSKOKKSO....',
    '....OOKKKKOO....',
    '...OOPPPPPPOO..W',
    '..OPPPPAAPPPPO.W',
    '..OPPPPPPPPPO.AW',
    '..OSPPPPPPPSOAA.',
    '..O.OSSSSSSO.O..',
    '....OPO..OPO....',
    '....OSO..OSO....',
    '....OSO..OSO....',
    '....OOO..OOO....',
    '................',
  ],
  npc_armor_tailor: [
    '....OOOOOOOO....',
    '...OAAAAAAAOO...',
    '..OAPPPPPPPPAO..',
    '...OSKKKKKKSO...',
    '...OSKOKKOKSO...',
    '....OOKKKKOO....',
    '..OOAAPPPPAAOO..',
    '.OPPPAAWWAAAPPO.',
    '.OPPPAPPPPAPPPO.',
    '.OP.OAPPPPAO.PO.',
    '.O..OSSSSSSO..O.',
    '....OPPPPPPO....',
    '....OSO..OSO....',
    '....OSO..OSO....',
    '....OOO..OOO....',
    '................',
  ],
  npc_blacksmith: [
    '....OOOOOOOO....',
    '...OSSSSSSSSO...',
    '...OSKKKKKKSO...',
    '...OSKOKKOKSO...',
    '....OOKKKKOO..AA',
    '...OOPPPPPPO.AAA',
    '..OPPPSSSSPPPOAA',
    '..OPPPSSSSPPPO.O',
    '..OP.SSSSSS.PO.O',
    '..O..SSSSSS..O.O',
    '....OSSSSSSO....',
    '....OPO..OPO....',
    '....OSO..OSO....',
    '....OSO..OSO....',
    '....OOO..OOO....',
    '................',
  ],
  npc_quest_guild: [
    '....O.OOOO.O....',
    '...OAAAWWAAAO...',
    '....OPPPPPPO....',
    '...OSKKKKKKSO...',
    '...OSKOKKOKSO...',
    '....OOKKKKOO....',
    '..OOAAPPPPAAOO..',
    '.OPPPAAWWAAAPPO.',
    '.OPPPAPPPPAPPPO.',
    '.OP.OAPPPPAO.PO.',
    '.O..OSSSSSSO..O.',
    '....OPOAAOPO....',
    '....OSO..OSO....',
    '....OSO..OSO....',
    '....OOO..OOO....',
    '................',
  ],
  // Drop-in Art Pass path: client/public/assets/npcs/npc_rift_warden.png
  npc_rift_warden: [
    '....OAAAAAAO....',
    '...OAPPPPPPAO...',
    '..OAPPPPPPPPAO..',
    '..OOSKKKKKKSOO..',
    '...OSKAOOAKSO...',
    '....OOKKKKOO..A.',
    '..OOOPPPPPPOOAAA',
    '.OPPPAAWWAAAPPW.',
    '.OPPPAPPPPAPPPA.',
    '.OP.OAPPPPAO.PO.',
    '.A..OSSSSSSO..O.',
    '....OPPPPPPO....',
    '....OSSOSSO.....',
    '....OSS..SSO....',
    '....OOO..OOO....',
    '................',
  ],
  npc_market_broker: [
    '...OOOOOOOOOO...',
    '..OAAAAAAAAAO...',
    '..OPPPPPPPPPPO..',
    '...OSKKKKKKSO...',
    '...OSKOKKOKSO...',
    '....OOKKKKOO....',
    '..OOOPPPPPPOOO..',
    '.OPPPAAWWAAAPPO.',
    '.OPPPAPPPPAPPPO.',
    '.OP..AAAAAA..PO.',
    '.O..OSSSSSSO..O.',
    '....OPPPPPPO....',
    '....OSS..SSO....',
    '....OSS..SSO....',
    '....OOO..OOO....',
    '................',
  ],
  npc_artisan_crafter: [
    '....OOOOOOOO....',
    '...OPPPPPPPPO...',
    '...OAAAAAAAAO...',
    '...OSKKKKKKSO...',
    '...OSKOKKOKSO..A',
    '....OOKKKKOO..AA',
    '..OOOPSSSSPOOOA.',
    '.OPPPSSSSSSPPPO.',
    '.OP.PSSAASSP.PO.',
    '.O..SSSSSSSS..O.',
    '....OSSSSSSO....',
    '....OPO..OPO....',
    '....OSO..OSO....',
    '....OSO..OSO....',
    '....OOO..OOO....',
    '................',
  ],
  npc_town_banker: [
    '....OOOOOOOO....',
    '...OSSSSSSSSO...',
    '..OAAAAAAAAAAO..',
    '...OSKKKKKKSO...',
    '...OSKOKKOKSO...',
    '....OOKKKKOO....',
    '..OOOPPPPPPOOO..',
    '.OPPPWAAAAWPPPO.',
    '.OPPPWPPPPWPPPO.',
    '.OP..PPPPPP..PO.',
    '.O..OSSSSSSO..O.',
    '....OPOAAOPO....',
    '....OSO..OSO....',
    '....OSO..OSO....',
    '....OOO..OOO....',
    '................',
  ],
  npc_rift_merchant: [
    '....OOOOOOOO....',
    '...OAAAAAAAOO...',
    '..OAPPPPPPPPAO..',
    '...OSSSSSSSSO...',
    '...OSKKKKKKSO...',
    '...OSKOKKOKSO...',
    '....OOKKKKOO....',
    '..OOAAPPPPAAOO..',
    '.OPPPAAWWAAAPPO.',
    '.OPPPAPPPPAPPPO.',
    '.OP.OPPPPPPO.PO.',
    '.O..OSSSSSSO..O.',
    '....OPO..OPO....',
    '....OSO..OSO....',
    '....OOO..OOO....',
    '................',
  ],
};

function drawGearOverlay(
  ctx: CanvasRenderingContext2D,
  weapon: ItemId | null,
  offHand: ItemId | null,
  head: ItemId | null,
  armor: ItemId | null,
): void {
  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x * PIXEL_SCALE, y * PIXEL_SCALE, w * PIXEL_SCALE, h * PIXEL_SCALE);
  };

  // Headgear layer
  if (head === 'iron_kabuto') {
    px(4, 1, 8, 2, '#64748b'); // steel kabuto dome
    px(3, 2, 10, 1, '#334155'); // brim
    px(5, 0, 1, 2, '#fbbf24'); // left gold crest horn
    px(10, 0, 1, 2, '#fbbf24'); // right gold crest horn
    px(7, 1, 2, 1, '#fde047'); // center emblem
  } else if (head === 'neon_visor') {
    px(4, 3, 8, 2, '#06b6d4'); // cyan cyber visor
    px(5, 3, 6, 1, '#a5f3fc'); // bright neon scanline
    px(3, 3, 1, 1, '#f43f5e'); // side sensor LED
  } else if (head === 'brawler_bandana') {
    px(4, 2, 8, 2, '#ef4444'); // red street bandana
    px(11, 2, 3, 1, '#fca5a5'); // bandana knot tail
  } else if (head === 'mage_circlet') {
    px(4, 2, 8, 1, '#c084fc'); // arcane circlet band
    px(7, 1, 2, 2, '#38f6ff'); // glowing mana gem
  } else if (head === 'assassin_hood') {
    px(3, 1, 10, 3, '#1e1b4b'); // dark shadow cowl
    px(4, 2, 8, 1, '#7c3aed'); // violet trim
  } else if (head === 'acolyte_mitre') {
    px(5, 0, 6, 3, '#fef3c7'); // white-gold mitre
    px(7, 0, 2, 3, '#f59e0b'); // golden cross band
    px(6, 1, 4, 1, '#f59e0b');
  }

  // Armor layer over torso & shoulders
  if (armor === 'samurai_armor') {
    px(3, 6, 10, 1, '#f5c542'); // gold collar/shoulders
    px(2, 7, 3, 2, '#c82333'); // left crimson pauldron
    px(11, 7, 3, 2, '#c82333'); // right crimson pauldron
    px(4, 7, 8, 4, '#a61c2b'); // crimson cuirass
    px(5, 8, 6, 1, '#f5c542'); // gold chest trim
    px(5, 10, 6, 1, '#f5c542'); // gold belt
  } else if (armor === 'cyber_cloak') {
    px(3, 6, 10, 1, '#38f6ff'); // neon cyan collar
    px(2, 7, 12, 5, '#4c1d95'); // deep cyber cloak
    px(2, 7, 1, 5, '#38f6ff'); // left cyan trim
    px(13, 7, 1, 5, '#e879f9'); // right magenta trim
    px(6, 8, 4, 2, '#22d3ee'); // chest holo emblem
  } else if (armor === 'brawler_jacket') {
    px(3, 6, 10, 5, '#334155'); // street leather jacket
    px(4, 7, 8, 1, '#f59e0b'); // gold zip stripe
    px(6, 7, 4, 4, '#f8fafc'); // inner tee
  } else if (armor === 'gunner_coat') {
    px(3, 6, 10, 5, '#0f172a'); // tactical trench coat
    px(3, 6, 1, 5, '#22d3ee'); // left neon piping
    px(12, 6, 1, 5, '#22d3ee'); // right neon piping
    px(6, 8, 4, 1, '#f43f5e'); // chest rig LED
  } else if (armor === 'assassin_garb') {
    px(3, 6, 10, 5, '#1e1b4b'); // stealth nightlord suit
    px(4, 7, 8, 1, '#a855f7'); // crimson/violet sash
    px(5, 9, 6, 1, '#e879f9'); // waist belt
  } else if (armor === 'acolyte_robe') {
    px(3, 6, 10, 6, '#f8fafc'); // holy white vestment
    px(6, 6, 4, 6, '#fbbf24'); // golden stole
    px(7, 7, 2, 4, '#fef08a'); // bright halo core
  }

  // Off-Hand layer on left hand
  if (offHand === 'aegis_buckler') {
    px(0, 6, 4, 5, '#1d4ed8'); // shield body
    px(0, 6, 4, 1, '#fbbf24'); // gold top rim
    px(0, 10, 4, 1, '#fbbf24'); // gold bottom rim
    px(1, 7, 2, 3, '#38f6ff'); // glowing cyan core
  } else if (offHand === 'shadow_wakizashi') {
    px(2, 9, 2, 1, '#fbbf24'); // hilt guard
    px(1, 3, 1, 6, '#c084fc'); // left violet blade
    px(0, 2, 1, 5, '#f5d0fe'); // glowing edge
  } else if (offHand === 'samurai_wakizashi') {
    px(2, 9, 2, 1, '#f5c542'); // gold hilt
    px(1, 3, 1, 6, '#f43f5e'); // crimson blade
    px(0, 2, 1, 5, '#ffe4e6'); // edge shine
  } else if (offHand === 'arcane_grimoire') {
    px(0, 6, 3, 4, '#6d28d9'); // floating grimoire cover
    px(1, 7, 2, 2, '#38f6ff'); // glowing rune page
    px(1, 5, 1, 1, '#fde047'); // levitation spark
  } else if (offHand === 'brawler_knuckle') {
    px(0, 8, 3, 2, '#f59e0b'); // brass knuckle
    px(0, 7, 3, 1, '#fef08a'); // impact glow
  } else if (offHand === 'gunner_submachine') {
    px(0, 8, 4, 2, '#22d3ee'); // off-hand pulse SMG
    px(0, 7, 2, 1, '#f43f5e'); // laser sight
  } else if (offHand === 'holy_censer') {
    px(0, 6, 4, 5, '#fef3c7'); // sacred relic shield
    px(1, 7, 2, 3, '#f59e0b'); // gold cross core
    px(1, 6, 2, 1, '#ffffff');
  }

  // Weapon layer on right hand
  if (weapon === 'laser_katana') {
    px(12, 9, 2, 1, '#f5c542'); // gold guard
    px(13, 2, 1, 7, '#ff3b5c'); // glowing crimson plasma blade
    px(14, 1, 1, 7, '#ffe4e6'); // bright core edge
  } else if (weapon === 'plasma_staff') {
    px(13, 3, 1, 10, '#38bdf8'); // metallic staff shaft
    px(12, 1, 3, 3, '#e879f9'); // glowing plasma orb
    px(13, 2, 1, 1, '#ffffff'); // bright orb core
  } else if (weapon === 'neon_blaster') {
    px(11, 8, 5, 2, '#22d3ee'); // neon cyan rail barrel
    px(12, 7, 3, 1, '#fde047'); // yellow energy rail
    px(11, 10, 2, 2, '#1e293b'); // grip
  } else if (weapon === 'ronin_blade') {
    px(12, 9, 2, 1, '#94a3b8'); // iron guard
    px(13, 3, 1, 6, '#e2e8f0'); // steel katana blade
    px(14, 2, 1, 5, '#ffffff'); // honed silver edge
  } else if (weapon === 'apprentice_wand') {
    px(13, 4, 1, 8, '#a78bfa'); // wand shaft
    px(12, 2, 3, 2, '#38f6ff'); // holo crystal tip
    px(13, 2, 1, 1, '#ffffff');
  } else if (weapon === 'arcade_pistol') {
    px(11, 8, 4, 2, '#f59e0b'); // retro gold-amber barrel
    px(14, 8, 1, 1, '#38f6ff'); // cyan muzzle
    px(11, 10, 2, 2, '#334155'); // grip
  } else if (weapon === 'rift_dagger') {
    px(12, 9, 2, 1, '#c084fc'); // rift hilt
    px(13, 5, 1, 4, '#34d399'); // emerald dimensional blade
    px(14, 4, 1, 3, '#a7f3d0');
  } else if (weapon === 'shadow_katar') {
    px(0, 7, 2, 3, '#a855f7'); // left shadow claw
    px(1, 5, 1, 3, '#f0abfc'); // left glowing edge
    px(14, 7, 2, 3, '#a855f7'); // right shadow claw
    px(14, 5, 1, 3, '#f0abfc'); // right glowing edge
  } else if (weapon === 'night_blade') {
    px(12, 9, 2, 1, '#7c3aed'); // shadow fang hilt
    px(13, 2, 1, 7, '#a855f7'); // guillotine violet blade
    px(14, 1, 1, 6, '#38f6ff'); // venomous glowing edge
  } else if (weapon === 'holy_mace') {
    px(13, 4, 1, 8, '#f59e0b'); // golden mace shaft
    px(12, 2, 3, 2, '#fde047'); // radiant cross head
    px(13, 1, 1, 4, '#ffffff'); // holy cross light
  } else if (weapon === 'seraph_staff') {
    px(13, 3, 1, 10, '#fbbf24'); // archangel golden scepter
    px(11, 1, 5, 2, '#fef08a'); // seraph wings
    px(13, 0, 1, 4, '#ffffff'); // divine beacon
  }
}

const MOUNT_GRIDS: Readonly<Record<MountId, readonly string[]>> = {
  forest_steed: [
    '................',
    '................',
    '..........OOO...',
    '.........OPPSO..',
    '........OPPPAAO.',
    '..OOOOOOPPPPPO..',
    '.OPPPPPPPPPPO...',
    'OSPPPPPPAAAAPO..',
    'O.OPPPPPPPPPPO..',
    '..OPPPSSSSPPPO..',
    '..OPO..OO..OPO..',
    '..OPO......OPO..',
    '..OSO......OSO..',
    '..OOO......OOO..',
    '................',
    '................',
  ],
  shadow_wolf_mount: [
    '................',
    '................',
    '..........OO....',
    '.........OPAO...',
    '........OPPPAO..',
    '..OOOOOOPPPPPO..',
    '.OAPPPPPPPPPPO..',
    'O.OPPPSSSSPPPO..',
    '..OPPPAAAAPPPO..',
    '..OOPPSSSSPPO...',
    '..OPO..OO..OPO..',
    '.OPO........OPO.',
    '.OOO........OOO.',
    '................',
    '................',
    '................',
  ],
  cyber_hoverbike: [
    '................',
    '................',
    '................',
    '................',
    '.........OOOO...',
    '........OAAAAO..',
    '..OOOOOOOPPPPO..',
    '.OAAAPPPPPPPAAO.',
    'OAAWPPPPPPPPWAAO',
    '.OSSSSSSSSSSSSO.',
    '..OOAAA..AAAOO..',
    '...OAA....AAO...',
    '................',
    '................',
    '................',
    '................',
  ],
};

const RESOURCE_NODE_GRIDS: Readonly<
  Record<'tree' | 'ore' | 'herb', { readonly ready: readonly string[]; readonly depleted: readonly string[] }>
> = {
  tree: {
    ready: [
      '.....OOOOOO.....',
      '...OOPPPPPPOO...',
      '..OPPAAPPPPPPO..',
      '.OPPAAPPPPPPPPO.',
      '.OPPPPPPPPAPPPO.',
      '.OPPPPPPPPPPPPO.',
      '..OPPPPPPPPPPO..',
      '...OOSPPPPSSO...',
      '....OOSSSSOO....',
      '......OSSO......',
      '......OSSO......',
      '......OSSO......',
      '.....OOSSOO.....',
      '....OSSSSSSO....',
      '....OOOOOOOO....',
      '................',
    ],
    depleted: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '.....OOOOOO.....',
      '....OAAAAAAO....',
      '....OSSSSSSO....',
      '....OSSSSSSO....',
      '....OOOOOOOO....',
      '................',
    ],
  },
  ore: {
    ready: [
      '................',
      '................',
      '................',
      '................',
      '......OOOO......',
      '....OOPPPPOO....',
      '...OPPAAAPPPO...',
      '..OPPAAWWAPPPO..',
      '.OPPPPAAAPPPPPO.',
      '.OPPSPPPPPPAPPO.',
      '.OSSPPPPPPAAASO.',
      '.OSSSSSSSSSSSSO.',
      '..OOOOOOOOOOOO..',
      '................',
      '................',
      '................',
    ],
    depleted: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '....OOOOOOOO....',
      '...OSSSSSSSSO...',
      '..OSSSSSSSSSSO..',
      '..OOOOOOOOOOOO..',
      '................',
      '................',
      '................',
    ],
  },
  herb: {
    ready: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '.....O....O.....',
      '....OAO..OAO....',
      '...OAWO..OWAO...',
      '..OO.OP..PO.OO..',
      '.OPO.OP..PO.OPO.',
      '..OPOOPPPPOOPO..',
      '...OPPPPPPPPO...',
      '....OSSSSSSO....',
      '.....OOOOOO.....',
      '................',
      '................',
    ],
    depleted: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '.....OOOOOO.....',
      '....OSSSSSSO....',
      '.....OOOOOO.....',
      '................',
      '................',
      '................',
    ],
  },
};

function resourceArchetype(kind: ResourceNodeKind): 'tree' | 'ore' | 'herb' {
  if (kind === 'oak_tree' || kind === 'sakura_tree') return 'tree';
  if (kind === 'moon_herb') return 'herb';
  return 'ore';
}

export class SpriteFactory {
  private readonly jobs: Record<JobId, JobSpriteSet>;
  private readonly monsters = new Map<MonsterId, MonsterSpriteSet>();
  private readonly npcs: Record<NpcId, THREE.Texture>;
  private readonly mounts: Record<MountId, THREE.Texture>;
  private readonly resources: Record<ResourceNodeKind, { ready: THREE.Texture; depleted: THREE.Texture }>;
  private readonly equippedCache = new Map<string, THREE.CanvasTexture>();
  private readonly loader = new THREE.TextureLoader();
  private readonly extraTextures: THREE.Texture[] = [];

  constructor() {
    const jobMap = {} as Record<JobId, JobSpriteSet>;
    for (const jobId of JOB_IDS) {
      const jobDef = JOBS[jobId];
      const idleGrid = FAMILY_IDLE_GRIDS[jobDef.family];
      const pal = jobDef.palette;
      const walkAGrid = buildWalkGrid(idleGrid, 'A');
      const walkBGrid = buildWalkGrid(idleGrid, 'B');
      const set: JobSpriteSet = {
        idle: renderGrid(idleGrid, pal, true, jobDef.tier),
        walkA: renderGrid(walkAGrid, pal, true, jobDef.tier),
        walkB: renderGrid(walkBGrid, pal, true, jobDef.tier),
        emissiveIdle: renderEmissiveGrid(idleGrid, pal.accent),
        emissiveWalkA: renderEmissiveGrid(walkAGrid, pal.accent),
        emissiveWalkB: renderEmissiveGrid(walkBGrid, pal.accent),
      };
      jobMap[jobId] = set;

      const customUrl = CUSTOM_JOB_SPRITES[jobId];
      if (customUrl) {
        this.loader.load(customUrl, (tex) => {
          configureHd2dTexture(tex);
          this.extraTextures.push(tex);
          set.idle = tex;
          set.walkA = tex;
          set.walkB = tex;
        });
      }
    }
    this.jobs = jobMap;

    const npcMap = {} as Record<NpcId, THREE.Texture>;
    for (const npcId of NPC_IDS) {
      npcMap[npcId] = renderGrid(NPC_GRIDS[npcId], NPCS[npcId].palette, true);
    }
    this.npcs = npcMap;

    const mountMap = {} as Record<MountId, THREE.Texture>;
    for (const mountId of MOUNT_IDS) {
      mountMap[mountId] = renderGrid(MOUNT_GRIDS[mountId], MOUNTS[mountId].palette, false);
    }
    this.mounts = mountMap;

    const resourceMap = {} as Record<ResourceNodeKind, { ready: THREE.Texture; depleted: THREE.Texture }>;
    for (const kind of RESOURCE_NODE_KINDS) {
      const def = RESOURCE_NODES[kind];
      const arch = resourceArchetype(kind);
      const pal =
        arch === 'tree'
          ? { primary: def.color, secondary: '#78350f', accent: '#fef08a' }
          : arch === 'herb'
            ? { primary: '#16a34a', secondary: '#14532d', accent: def.color }
            : { primary: '#475569', secondary: '#1e293b', accent: def.color };
      resourceMap[kind] = {
        ready: renderGrid(RESOURCE_NODE_GRIDS[arch].ready, pal, false),
        depleted: renderGrid(RESOURCE_NODE_GRIDS[arch].depleted, pal, false),
      };
    }
    this.resources = resourceMap;
  }

  private getOrBuildMonsterSet(monsterId: MonsterId): MonsterSpriteSet {
    const cached = this.monsters.get(monsterId);
    if (cached) return cached;

    const monDef = MONSTERS[monsterId];
    const frames = MONSTER_ARCHETYPE_GRIDS[monDef.spriteArchetype];
    const tierOverlay: JobTier | undefined = monDef.tier === 'boss' ? 3 : undefined;
    const set: MonsterSpriteSet = {
      idle: renderGrid(frames.idle, monDef.palette, false, tierOverlay),
      move: renderGrid(frames.move, monDef.palette, false, tierOverlay),
      emissiveIdle: renderEmissiveGrid(frames.idle, monDef.palette.accent),
      emissiveMove: renderEmissiveGrid(frames.move, monDef.palette.accent),
    };
    this.monsters.set(monsterId, set);

    const customUrl = CUSTOM_MONSTER_SPRITES[monsterId];
    if (customUrl) {
      this.loader.load(customUrl, (tex) => {
        configureHd2dTexture(tex);
        this.extraTextures.push(tex);
        set.idle = tex;
        set.move = tex;
      });
    }
    return set;
  }

  getJobTexture(job: JobId, frame: JobSpriteFrame): THREE.Texture {
    return this.jobs[job][frame];
  }

  getJobEmissiveTexture(job: JobId, frame: JobSpriteFrame): THREE.Texture {
    const set = this.jobs[job];
    if (frame === 'walkA') return set.emissiveWalkA;
    if (frame === 'walkB') return set.emissiveWalkB;
    return set.emissiveIdle;
  }

  /**
   * Returns a cached HD-2D sprite texture with equipped main-hand weapon,
   * off-hand weapon/shield, headgear, and armor visually rendered onto the character.
   */
  getEquippedJobTexture(
    job: JobId,
    frame: JobSpriteFrame,
    weapon: ItemId | null,
    offHand: ItemId | null,
    head: ItemId | null,
    armor: ItemId | null,
  ): THREE.Texture {
    if (weapon === null && offHand === null && head === null && armor === null) {
      return this.jobs[job][frame];
    }

    const key = `${job}|${frame}|${weapon ?? 'none'}|${offHand ?? 'none'}|${head ?? 'none'}|${armor ?? 'none'}`;
    const cached = this.equippedCache.get(key);
    if (cached) return cached;

    const jobDef = JOBS[job];
    const idleGrid = FAMILY_IDLE_GRIDS[jobDef.family];
    const baseGrid =
      frame === 'idle'
        ? idleGrid
        : buildWalkGrid(idleGrid, frame === 'walkA' ? 'A' : 'B');
    const baseTex = renderGrid(baseGrid, jobDef.palette, true, jobDef.tier);
    const canvas = baseTex.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      drawGearOverlay(ctx, weapon, offHand, head, armor);
    }
    baseTex.needsUpdate = true;
    this.equippedCache.set(key, baseTex);
    return baseTex;
  }

  getMonsterTexture(monsterId: MonsterId, frame: MonsterSpriteFrame): THREE.Texture {
    return this.getOrBuildMonsterSet(monsterId)[frame];
  }

  getMonsterEmissiveTexture(monsterId: MonsterId, frame: MonsterSpriteFrame): THREE.Texture {
    const set = this.getOrBuildMonsterSet(monsterId);
    return frame === 'move' ? set.emissiveMove : set.emissiveIdle;
  }

  getNpcTexture(npcId: NpcId): THREE.Texture {
    return this.npcs[npcId];
  }

  getMountTexture(mountId: MountId): THREE.Texture {
    return this.mounts[mountId];
  }

  getResourceNodeTexture(kind: ResourceNodeKind, depleted: boolean): THREE.Texture {
    return depleted ? this.resources[kind].depleted : this.resources[kind].ready;
  }

  dispose(): void {
    for (const jobId of JOB_IDS) {
      this.jobs[jobId].idle.dispose();
      this.jobs[jobId].walkA.dispose();
      this.jobs[jobId].walkB.dispose();
      this.jobs[jobId].emissiveIdle.dispose();
      this.jobs[jobId].emissiveWalkA.dispose();
      this.jobs[jobId].emissiveWalkB.dispose();
    }
    for (const set of this.monsters.values()) {
      set.idle.dispose();
      set.move.dispose();
      set.emissiveIdle.dispose();
      set.emissiveMove.dispose();
    }
    this.monsters.clear();
    for (const npcId of NPC_IDS) {
      this.npcs[npcId].dispose();
    }
    for (const mountId of MOUNT_IDS) {
      this.mounts[mountId].dispose();
    }
    for (const kind of RESOURCE_NODE_KINDS) {
      this.resources[kind].ready.dispose();
      this.resources[kind].depleted.dispose();
    }
    for (const tex of this.equippedCache.values()) {
      tex.dispose();
    }
    this.equippedCache.clear();
    for (const tex of this.extraTextures) {
      tex.dispose();
    }
    this.extraTextures.length = 0;
  }
}
