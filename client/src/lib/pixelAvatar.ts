/**
 * Procedural HTML5 Canvas pixel-art renderer for the 4 playable jobs.
 * Colors come directly from JOBS[job].palette in @game/shared.
 * Designed to be reused as HD-2D billboard textures in Phase 2.
 */
import { JOBS } from '@game/shared';
import type { JobId } from '@game/shared';

// 16x16 pixel grids using palette codes:
// '.' transparent | 'O' dark outline | 'P' primary | 'S' secondary | 'A' accent
// 'K' skin | 'W' highlight white | 'D' shadow
const JOB_GRIDS: Readonly<Record<JobId, readonly string[]>> = {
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
};

export const PIXEL_GRID_SIZE = 16;

export function drawJobPixelArt(
  ctx: CanvasRenderingContext2D,
  job: JobId,
  pixelScale = 4,
): void {
  const palette = JOBS[job].palette;
  const grid = JOB_GRIDS[job];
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
