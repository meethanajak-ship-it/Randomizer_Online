/**
 * procedural HTML5 Canvas pixel-art renderer for all 18 playable jobs (6 families x 3 tiers).
 * Colors come directly from JOBS[job].palette in @game/shared.
 * Tier 2 adds silver crest & trim; Tier 3 adds a golden crown & radiant wing-cape highlights.
 */
import { JOBS } from '@game/shared';
import type { JobId, JobTier, StarterJobId } from '@game/shared';

// 16x16 pixel grids using palette codes:
// '.' transparent | 'O' dark outline | 'P' primary | 'S' secondary | 'A' accent
// 'K' skin | 'W' highlight white | 'D' shadow
const FAMILY_GRIDS: Readonly<Record<StarterJobId, readonly string[]>> = {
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

export const PIXEL_GRID_SIZE = 16;

function drawTierOverlay(
  ctx: CanvasRenderingContext2D,
  tier: JobTier,
  accent: string,
  pixelScale: number,
): void {
  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x * pixelScale, y * pixelScale, w * pixelScale, h * pixelScale);
  };

  if (tier === 2) {
    // Tier 2: Silver-cyan shoulder crest + glowing mantle accents
    px(2, 6, 2, 1, '#e2e8f0');
    px(12, 6, 2, 1, '#e2e8f0');
    px(6, 0, 4, 1, accent);
    px(7, 0, 2, 1, '#ffffff');
  } else if (tier === 3) {
    // Tier 3: Royal golden crown + radiant wing/cape energy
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

export function drawJobPixelArt(
  ctx: CanvasRenderingContext2D,
  job: JobId,
  pixelScale = 4,
): void {
  const jobDef = JOBS[job];
  const palette = jobDef.palette;
  const grid = FAMILY_GRIDS[jobDef.family];
  const colorMap: Readonly<Record<string, string>> = {
    O: '#11131d',
    P: palette.primary,
    S: palette.secondary,
    A: palette.accent,
    K: '#f2c8a2',
    W: '#ffffff',
    D: '#1b1d2e',
  };

  ctx.clearRect(0, 0, PIXEL_GRID_SIZE * pixelScale, PIXEL_GRID_SIZE * pixelScale);
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < grid.length; y += 1) {
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      const code = row[x];
      if (!code || code === '.') continue;
      const fill = colorMap[code];
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fillRect(x * pixelScale, y * pixelScale, pixelScale, pixelScale);
    }
  }

  drawTierOverlay(ctx, jobDef.tier, palette.accent, pixelScale);
}

export function createJobCanvas(job: JobId, pixelScale = 4): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PIXEL_GRID_SIZE * pixelScale;
  canvas.height = PIXEL_GRID_SIZE * pixelScale;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawJobPixelArt(ctx, job, pixelScale);
  }
  return canvas;
}
