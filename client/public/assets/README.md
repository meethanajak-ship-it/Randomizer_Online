# RANDOMIZER ONLINE — Art Assets Directory (`client/public/assets/`)

โฟลเดอร์นี้เตรียมไว้สำหรับรอบ **Art Pass** เพื่อสลับจาก Procedural Canvas Pixel Placeholder ไปใช้ไฟล์ภาพจริง (`.png`) หรือโมเดล 3D Low-Poly (`.glb`) ได้ทันทีโดยไม่ต้องรื้อ `EntityRenderer` หรือ `SceneBuilder`

## โครงสร้างที่รองรับ

- `sprites/` — ภาพตัวละคร 2D Pixel Art (พื้นหลังโปร่งใส, แนะนำ 32×32 หรือ 64×64):
  - `drifter.png`, `samurai.png`, `cybermage.png`, `gunner.png`
- `monsters/` — ภาพมอนสเตอร์ 2D Pixel Art:
  - `pixel_slime.png`, `mecha_wolf.png`, `oni_overlord.png`
- `models/` — โมเดล 3D Low-Poly (`.glb`) สำหรับฉาก Diorama:
  - เช่น `torii.glb`, `ruin_arch.glb`, `neon_billboard.glb`

## วิธีเปิดใช้งาน Custom PNG Sprite

เปิดไฟล์ `client/src/game/SpriteFactory.ts` แล้วใส่พาธลงใน `CUSTOM_JOB_SPRITES` หรือ `CUSTOM_MONSTER_SPRITES` เช่น:

```ts
const CUSTOM_JOB_SPRITES: Partial<Record<JobId, string>> = {
  samurai: '/assets/sprites/samurai.png',
};
```

`SpriteFactory` จะตั้งค่า `THREE.NearestFilter`, `generateMipmaps = false` และ `THREE.SRGBColorSpace` ตามมาตรฐาน HD-2D ให้อัตโนมัติ (และ fallback กลับไปใช้ Canvas Placeholder หากโหลดไฟล์ไม่พบ)
