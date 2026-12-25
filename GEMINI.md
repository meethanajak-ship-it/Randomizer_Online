# GEMINI.md — RANDOMIZER ONLINE (`randomizer-online`)

กฎประจำโปรเจกต์สำหรับ AI Agent ทุก Session — **อ่านไฟล์นี้ก่อนเริ่มงานทุกครั้ง**

## 1. กฎการสื่อสารและการแก้บั๊ก

- Implementation Plan, Walkthrough, คำอธิบายบั๊ก และวิธีทดสอบ → **ภาษาไทย 100%**
- โค้ด, ชื่อไฟล์, ตัวแปร, คอมเมนต์ในโค้ด และ Git Commit Message → **ภาษาอังกฤษ** (Conventional Commits เช่น `feat(shared): ...`)
- UI ในเกมใช้ชื่อ **"RANDOMIZER ONLINE"** ข้อความเป็นภาษาไทยผสมศัพท์เกมมาตรฐาน (HP, SP, ASPD, CRIT, Gold, Base LV, Job LV)
- **กติกาแก้บั๊ก/Desync:** วิเคราะห์สาเหตุเป็นภาษาไทยไม่เกิน 3 บรรทัดก่อนแก้ แล้วแก้เฉพาะจุดที่เป็นต้นเหตุ ห้ามรื้อไฟล์อื่นที่ทำงานปกติ

## 2. ภาพรวมโปรเจกต์

เกม Real-time Multiplayer บนเบราว์เซอร์ ธีม **Chaos Multiverse** (แฟนตาซี + ไซเบอร์พังก์ + ซามูไร + ไซไฟ + เรโทร)
งานภาพแบบ HD-2D (Octopath Traveler 2) และเกมเพลย์แบบ Ragnarok Online

| หมวด | ID |
|---|---|
| อาชีพ | `drifter`, `samurai`, `cybermage`, `gunner` |
| มอนสเตอร์ | `pixel_slime` (Passive), `mecha_wolf` (Aggressive), `oni_overlord` (Mini-Boss ประกาศทั้งแมป) |
| สกิล | `iaido_slash`, `plasma_bolt` (Cast Bar), `rapid_shot`, `nano_heal` |
| ไอเทม | `red_potion`, `energy_drink`, `slime_core`, `cyber_chip`, `cursed_talisman`, `laser_katana`, `chaos_dice` |
| แมป | `rift_nexus_01` (Rift Nexus), `cyber_shrine_02` (Cyber Sakura Shrine) |
| กิมมิก | Mutated Monsters 17% (Chaos ต้าน 50%), Chaos Field Shift ทุก 5 นาที, Chaos Dice & Affix (Keep/Replace) |

## 3. โครงสร้าง Monorepo (Modular Blueprint)

```
randomizer-online/
├─ GEMINI.md, DEPLOY.md, package.json, tsconfig.base.json, .gitignore, .dockerignore
├─ supabase/schema.sql
├─ scripts/check-forbidden.mjs
├─ shared/     @game/shared  — src/{types.ts, gameData.ts, formulas.ts, index.ts}
├─ server/     @game/server  — Express + Socket.io, port 3001, Dockerfile
│  └─ src/{index.ts, config.ts, supabase.ts, sessionManager.ts, socket.ts, characterService.ts,
│          worldTypes.ts, worldManager.ts, gameLoop.ts, monsterManager.ts, combatManager.ts, lootManager.ts,
│          fieldEventManager.ts, chaosDiceService.ts, shopService.ts, partyManager.ts, gmService.ts, antiCheat.ts}
└─ client/     @game/client  — Vite + React + Tailwind v4 + Three.js, port 5173
   ├─ public/assets/{sprites/, monsters/, models/}
   └─ src/
      ├─ lib/{supabase.ts, socket.ts, audio.ts, pixelAvatar.ts, settings.ts, uiTheme.ts}
      ├─ game/{GameEngine.ts, SceneBuilder.ts, RealmScenes.ts, sceneAtmosphere.ts, SpriteFactory.ts, EntityRenderer.ts, VfxManager.ts, tiltShiftPass.ts}
      └─ components/
         ├─ ui/{RpgPanel.tsx, RpgBar.tsx, RarityFrame.tsx, GameIcon.tsx, index.ts}
         └─ {AuthScreen.tsx, CharacterSelectScreen.tsx, GameWorldScreen.tsx, FloatingHudPanel.tsx, PixelAvatar.tsx,
             HudOverlay.tsx, FieldEventBanner.tsx, Hotbar.tsx, MinimapPanel.tsx, WorldMapModal.tsx,
             StatusChaosModal.tsx, InventoryPanel.tsx, ChatBox.tsx, NpcShopModal.tsx, PartyPanel.tsx,
             SkillTreeModal.tsx, QuestPanel.tsx, JobAdvanceModal.tsx, TradeModal.tsx, PlayerStallModal.tsx,
             MarketplaceModal.tsx, CraftingModal.tsx, BankModal.tsx, RiftDungeonModal.tsx, RiftHudOverlay.tsx,
             SettingsModal.tsx, GmToolsDrawer.tsx}
```

คำสั่งหลัก: `npm run build:shared` · `npm run typecheck` · `npm run dev:server` · `npm run dev:client`

## 4. กฎเหล็ก (ห้ามละเมิด)

1. **Strict TypeScript:** `strict: true` + `noUncheckedIndexedAccess` · **ห้ามใช้ `any`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`** (บังคับโดย `scripts/check-forbidden.mjs`) · ใช้ `import type` สำหรับ Type (`verbatimModuleSyntax`)
2. **ข้อมูลเกมอยู่ที่ `@game/shared` เท่านั้น:** ห้าม Hardcode ตัวเลขบาลานซ์/ID ใน server หรือ client — import จาก `@game/shared`
3. **แยก Three.js ออกจาก React 100%:** Render Loop 60 FPS, Raycaster, กล้อง, Interpolation อยู่ใน `client/src/game/*` เท่านั้น React ทำเฉพาะ UI Overlay (ห้ามอัปเดตตำแหน่งเฟรมต่อเฟรมใน `useState` และห้าม `import 'three'` ในไฟล์ React)
4. **มาตรฐาน HD-2D:**
   - ตัวละคร/มอนสเตอร์ = `THREE.PlaneGeometry` + Y-axis Billboard + `THREE.MeshStandardMaterial({ alphaTest: 0.5, transparent: false, side: THREE.DoubleSide })` ที่เปิด **`castShadow = true` และ `receiveShadow = true`**
   - **ห้ามใช้ `THREE.Sprite`**
   - Texture: `magFilter/minFilter = THREE.NearestFilter`, `generateMipmaps = false`, `colorSpace = THREE.SRGBColorSpace`
   - Pixel Placeholder วาดด้วย HTML5 Canvas ใน `SpriteFactory.ts` โดยออกแบบให้สลับไปโหลดไฟล์ PNG/`.glb` จาก `client/public/assets/` ได้ทันทีในภายหลัง
   - **Unified Icon Gateway (`client/src/components/ui/GameIcon.tsx`):** ไอคอนไอเทม สกิล และสัตว์ขี่ทั้งหมดต้องเรียกผ่าน `GameIcon` ที่ตั้งค่า `[image-rendering:pixelated]` เพื่อให้สลับไฟล์ PNG จาก `client/public/assets/icons/` ได้จากจุดเดียว
   - **Unified UI System (`client/src/components/ui/`):** หน้าต่างและ HUD ใหม่ทั้งหมดต้องใช้ `RpgPanel`, `RpgBar`, `RarityFrame`, `GameIcon` และ CSS Variables (`--ui-accent`, `--ui-glow`) เสมอ ห้ามสร้างกล่องพื้นสีทึบหรือกำหนดสีขอบแยกเองจนหลุดโทนฉาก HD-2D
5. **Server-Authoritative 20Hz (`TICK_MS = 50`):** Client ส่งได้แค่ **Intent** (`ClientToServerEvents`) — Server คำนวณตำแหน่ง, AI, ดาเมจ/ASPD, คูลดาวน์, ของดรอป, อีเวนต์แมป, EXP ทั้งหมด · การสุ่มทุกอย่างใช้ฟังก์ชันใน `formulas.ts` ที่รับ `Rng` จาก Server
6. **ของดรอปแบบ Atomic & กัน Login ซ้อน:** เก็บของ = ลบออกจาก Map State ทันทีในจังหวะเดียวกับที่ตรวจสอบ (กันของเบิ้ล) · หาก `user_id` เดียวกันล็อกอินซ้อน ให้ **Auto-Save ตัวละครเก่าก่อน** แล้วค่อยเตะ Socket เก่าด้วย `session:kicked`
7. **ความปลอดภัย Supabase:**
   - Client ใช้แค่ `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` ทำ Auth แล้วส่ง JWT ผ่าน `socket.auth.token`
   - Server ตรวจ JWT และเขียน DB ด้วย `SUPABASE_SERVICE_ROLE_KEY` เท่านั้น (**ห้ามมี Service Role Key ใน client เด็ดขาด**)
   - `characters` / `inventories` → RLS ให้ Client **SELECT ได้อย่างเดียว**
   - Auto-Save ทุก 60 วินาที / Level Up / ยืนยัน Affix / ซื้อขาย (Phase 6+) / ก่อนเตะ Login ซ้อน / Disconnect
8. **ห้ามทำข้าม Phase:** ทำทีละ Phase ตามลำดับเท่านั้น

## 5. แผนพัฒนาครบวงจร (Master Roadmap)

| Phase | หมวด | เนื้อหา | สถานะ |
|---|---|---|---|
| 0 | Core MVP | `GEMINI.md`, Monorepo, `supabase/schema.sql`, `@game/shared` | ✅ เสร็จ |
| 1 | Core MVP | Register/Login/Character Select (1-3 ช่อง, 4 อาชีพ) + Socket.io ตรวจ JWT + โหลด/สร้างตัวละคร | ✅ เสร็จ |
| 2 | Core MVP | ฉาก `rift_nexus_01` HD-2D, สลับกลางวัน/กลางคืน, คลิกเดิน/WASD 20Hz + Interpolation, แชตบอลลูน | ✅ เสร็จ |
| 3 | Core MVP | AI มอน 3 ระดับ + Mutated Monsters + Chaos Field Shift + ตีออโต้ ASPD, Hotbar 1-4, Cast Bar, ตัวเลขดาเมจ | ✅ เสร็จ |
| 4 | Core MVP | ของดรอปกันเบิ้ล + Base/Job Level Up (เสาแสง) + Status 6 ค่า (ปุ่ม C) + Chaos Dice Keep/Replace + Respawn + Auto-Save | ✅ เสร็จ |
| 5 | Core MVP | SFX (Web Audio API) + ปุ่มปิดเสียง + Anti-Cheat เบื้องต้น + `server/Dockerfile` + คู่มือ Deploy | ✅ เสร็จ |
| 6 | Post-MVP | Economy & Gear: NPC ร้านค้า (`NpcShopModal.tsx`) ซื้อยา/ขายของ, สวมใส่อาวุธ/เกราะเปลี่ยนภาพบนตัว, ระบบตีบวก (+1 ถึง +10) | ✅ เสร็จ |
| 7 | Post-MVP | Social & Bossing: ระบบ Party แชร์ EXP + หลอดเลือดเพื่อน, สกิลบอสวงแดงเตือนบนพื้น (AoE Telegraph), ประกาศทั้งเซิร์ฟเมื่อทอยได้ Legendary Affix | ✅ เสร็จ |
| 8 | Post-MVP | World, GM & Launch: ประตูวาร์ป (Warp Portal) แมปธีมใหม่, Skill Tree ใช้ `skill_points`, สิทธิ์ GM + คำสั่ง (`/announce`, `/event`, `/spawn`, `/kick`, `/ban`), Google/Discord OAuth | ✅ เสร็จ |

## 6. กติกาตรวจรับทุก Phase

1. เขียน **Implementation Plan ภาษาไทย** (รายการไฟล์สร้าง/แก้) แล้ว **รออนุมัติก่อนเขียนโค้ด**
2. หลังเขียนโค้ด: `npm run build:shared` และ `npm run typecheck` ต้องผ่าน **0 Errors** (และ `npm run build` ใน Phase 5 และ 8) พร้อมเปิด Browser ตรวจว่ามี **0 Console / React / WebGL Errors** แล้วปิด Process ค้าง
3. ปิดท้ายด้วย **Walkthrough ภาษาไทย**: รายการไฟล์, ผลตรวจ, วิธีเทส 2 แท็บ (ปกติ + Incognito), Git Commit Message (ภาษาอังกฤษ)

## 7. Naming Convention

- ID ในเกม: `snake_case` (เช่น `pixel_slime`) · TypeScript: `camelCase` ตัวแปร / `PascalCase` Type · DB: `snake_case`
- Socket event: `domain:action` (เช่น `move:to`, `dice:resolve`, `world:announce`)
- พิกัดโลก: ระนาบพื้น X/Z (`Vec2 { x, z }`)
