# คู่มือ Deploy — RANDOMIZER ONLINE (`randomizer-online`)

## 0. วิธีง่ายที่สุด: เปิดเป็นลิงก์เว็บเดียวครบทั้งเกมบน Render (ฟรี ไม่ต้องเปิดคอมทิ้งไว้)

โปรเจกต์รองรับโหมด **All-in-One Single URL** (`server` เสิร์ฟทั้ง Socket.io 20Hz และหน้าเว็บ `client/dist` บนลิงก์เดียว) พร้อมไฟล์ `render.yaml` สำเร็จรูป:

1. Push โฟลเดอร์ `d:\Randomizer Online` ขึ้น **GitHub Repository** (Public หรือ Private ก็ได้ — ไฟล์ `.env` ถูกกันไม่ให้ขึ้น Git ไว้ใน `.gitignore` แล้ว)
2. เข้า https://dashboard.render.com → กด **New +** → เลือก **Blueprint** → เชื่อมต่อ GitHub Repo ของคุณ (Render จะอ่านไฟล์ `render.yaml` ให้อัตโนมัติ)
3. กรอกคีย์ 4 ตัวจาก Supabase:
   - `SUPABASE_URL` และ `VITE_SUPABASE_URL` = Project URL ของ Supabase
   - `SUPABASE_SERVICE_ROLE_KEY` = คีย์ `service_role` (secret)
   - `VITE_SUPABASE_ANON_KEY` = คีย์ `anon` (public)
4. กด **Apply** รอ Build ~2–3 นาที จะได้ลิงก์ถาวรเช่น **`https://randomizer-online.onrender.com`**
5. นำลิงก์ที่ได้ไปใส่ใน **Supabase → Authentication → URL Configuration** (`Site URL` และ `Redirect URLs` เพิ่ม `https://randomizer-online.onrender.com/**`) และใน Google Cloud OAuth (ถ้าใช้ Google Login)
6. ส่งลิงก์ให้ใครก็ได้เปิดผ่านเบราว์เซอร์เล่นออนไลน์พร้อมกัน 24 ชั่วโมงทันที!

> หมายเหตุแพ็กเกจ Free ของ Render: ถ้าไม่มีคนเล่นเกิน 15 นาทีเซิร์ฟจะพักเครื่อง (Sleep) และตื่นเองใน ~30–50 วินาทีเมื่อมีคนเปิดลิงก์คนแรก (หากต้องการออนไลน์ตลอดเวลาไม่มีช่วงพัก อัปเกรดเป็น Starter Plan ของ Render หรือแยกใช้ VPS)

---

เอกสารด้านล่างเป็นทางเลือกแบบแยก Server (Docker) + Client (Vercel):
1. **ฐานข้อมูล & Auth:** Supabase (PostgreSQL + RLS + JWT)
2. **Game Server (`@game/server`):** Docker Container (`server/Dockerfile`) บน Railway / Render / Fly.io
3. **Web Client (`@game/client`):** Static Build (Vite + React + Three.js) บน Vercel / Cloudflare Pages (`vercel.json`)

---

## 1. เตรียม Supabase (Production)

1. สร้างโปรเจกต์บน [Supabase](https://supabase.com) และเลือก Region ที่ใกล้ผู้เล่น (เช่น Singapore `ap-southeast-1`)
2. เปิด **SQL Editor** → คัดลอกเนื้อหาทั้งหมดจาก `supabase/schema.sql` → กด **Run**
3. ตรวจสอบความปลอดภัยใน **Authentication → Policies**:
   - ตาราง `public.characters` ต้องมีเฉพาะ Policy `SELECT` (`characters_select_own`)
   - ตาราง `public.inventories` ต้องมีเฉพาะ Policy `SELECT` (`inventories_select_own`)
   - **ห้าม** เพิ่ม Policy `INSERT` / `UPDATE` / `DELETE` ให้ `anon` หรือ `authenticated` เพราะการเขียนข้อมูลทั้งหมดทำผ่าน Game Server (`service_role`) เท่านั้น
4. ไปที่ **Authentication → URL Configuration**:
   - ตั้ง `Site URL` เป็นโดเมนหน้าเว็บ Client ของคุณ เช่น `https://randomizer-online.vercel.app`
   - เพิ่มโดเมนเดียวกันใน `Redirect URLs`
5. เก็บคีย์จาก **Project Settings → API**:
   - `SUPABASE_URL` → ใช้ทั้ง Client และ Server
   - `anon` (`public`) key → ใช้เฉพาะ **Client** (`VITE_SUPABASE_ANON_KEY`)
   - `service_role` (`secret`) key → ใช้เฉพาะ **Server** (`SUPABASE_SERVICE_ROLE_KEY`) **ห้ามใส่ใน Client เด็ดขาด!**

---

## 2. Deploy Game Server (`@game/server`) ด้วย `server/Dockerfile`

> **สำคัญ:** `server/Dockerfile` ต้อง Build จาก **Root ของ Monorepo (`.` )** เพื่อให้รวมแพ็กเกจ `@game/shared` เข้าไปด้วย

### 2.1 ทดสอบ Build และรัน Docker ในเครื่อง

```bash
# Build จาก root ของโปรเจกต์
docker build -f server/Dockerfile -t randomizer-online-server .

# ทดสอบรัน Container พร้อมส่ง Environment Variables
docker run --rm -p 3001:3001 \
  -e PORT=3001 \
  -e CLIENT_ORIGIN="http://localhost:5173" \
  -e SUPABASE_URL="https://<your-project-ref>.supabase.co" \
  -e SUPABASE_SERVICE_ROLE_KEY="<your-service-role-key>" \
  randomizer-online-server
```

ตรวจสถานะเซิร์ฟเวอร์ที่ `http://localhost:3001/health` ต้องตอบกลับ JSON ที่มี `"ok": true`

### 2.2 ขึ้นระบบจริงบน Railway / Render / Fly.io

- **Railway / Render:**
  - เชื่อมต่อ Git Repository ของโปรเจกต์
  - ตั้ง **Root Directory** = `.` (Root ของ Monorepo)
  - ตั้ง **Dockerfile Path** = `server/Dockerfile`
  - ตั้ง **Health Check Path** = `/health`
  - ตั้ง **Environment Variables**:
    - `PORT` = `3001` (หรือใช้พอร์ตที่แพลตฟอร์มกำหนด)
    - `CLIENT_ORIGIN` = `https://<your-client-domain>` *(ห้ามมี `/` ต่อท้าย)*
    - `SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
    - `SUPABASE_SERVICE_ROLE_KEY` = `<your-service-role-key>`
- **ข้อควรรู้เรื่อง Instance Count:** เกมนี้เก็บสถานะโลก 20Hz (`rift_nexus_01`) อยู่ในหน่วยความจำของ Server จึงควรรัน **1 Instance** ต่อ 1 แชแนล/เวิลด์ (หากต้องการขยายหลาย Instance ในอนาคตให้แบ่งเป็น Channel Server หรือเพิ่ม Redis Adapter)

---

## 3. Deploy Web Client (`@game/client`) บน Vercel / Cloudflare Pages

1. เชื่อมต่อ Git Repository เดียวกันเข้ากับ **Vercel** หรือ **Cloudflare Pages**
2. ตั้งค่าการ Build:
   - **Root Directory:** `.` (Root ของ Monorepo)
   - **Install Command:** `npm ci`
   - **Build Command:** `npm run build:shared && npm run build -w @game/client`
   - **Output Directory:** `client/dist`
3. ตั้ง **Environment Variables** (เฉพาะค่าสาธารณะ `VITE_*` เท่านั้น):
   - `VITE_SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `<your-anon-key>`
   - `VITE_SERVER_URL` = `https://<your-game-server-domain>` *(Socket.io จะอัปเกรดเป็น `wss://` ให้อัตโนมัติ)*
4. หลัง Deploy Client เสร็จ ให้กลับไปอัปเดต `CLIENT_ORIGIN` บน Game Server ให้ตรงกับโดเมนจริงของ Client

---

## 4. Checklist ตรวจสอบหลัง Deploy

- [ ] เปิด `https://<your-game-server-domain>/health` → ตอบ `{ "ok": true, "tickRate": 20, ... }`
- [ ] เปิดหน้าเว็บ Client → ไม่มี Console Error / WebGL Error / CORS Error
- [ ] สมัครสมาชิก + ล็อกอิน → สถานะขึ้น **"เชื่อมต่อเซิร์ฟเวอร์แล้ว (JWT Verified)"**
- [ ] ทดสอบ 2 แท็บ (ปกติ + Incognito) บัญชีเดียวกัน → แท็บเก่าถูกเตะด้วย `session:kicked`
- [ ] ทดสอบ 2 แท็บคนละบัญชี → เดินตีมอน, เห็นมอนกลายพันธุ์, เห็นเสาแสง Level Up, เก็บของดรอปไม่เบิ้ล, แชตบอลลูน และเสียง SFX ทำงานครบ
- [ ] ตรวจใน DevTools → Network / Sources ว่า **ไม่มี** `SUPABASE_SERVICE_ROLE_KEY` หลุดอยู่ในไฟล์ JavaScript ฝั่ง Client

---

## 5. ตั้งค่า Google OAuth และสิทธิ์ GM (Phase 8)

### 5.1 เปิดใช้งาน Google OAuth ใน Supabase
1. ไปที่ **Supabase Dashboard → Authentication → Providers → Google** แล้วเปิดสวิตช์ **Enable Sign in with Google**
2. ไปที่ **Google Cloud Console → APIs & Services → Credentials → Create Credentials → OAuth client ID (Web application)**:
   - ใส่ **Authorized JavaScript origins**: `http://localhost:5173` (และโดเมนจริงเมื่อ Deploy)
   - ใส่ **Authorized redirect URIs**: คัดลอก **Callback URL** จากหน้า Google Provider ใน Supabase (`https://<project-ref>.supabase.co/auth/v1/callback`) มาวาง
3. นำ **Client ID** และ **Client Secret** จาก Google Cloud กลับไปวางในหน้า **Supabase → Authentication → Providers → Google** แล้วกด **Save**
4. ไปที่ **Supabase → Authentication → URL Configuration** เพิ่ม **Site URL** (`http://localhost:5173` หรือโดเมนจริง) และเพิ่ม `http://localhost:5173/**` ใน **Redirect URLs** แล้วกด **Save**

### 5.2 ตั้งค่าสิทธิ์ GM (2 วิธี — เลือกใช้อย่างใดอย่างหนึ่งหรือทั้งคู่)
- **วิธีที่ 1 (ผ่าน Environment Variable บน Server):** ใส่ UUID ของบัญชีผู้ใช้จาก Supabase Auth → Users ลงใน `GM_USER_IDS` ใน `server/.env` (คั่นหลายบัญชีด้วยเครื่องหมาย `,`)
- **วิธีที่ 2 (ผ่านฐานข้อมูล Supabase SQL Editor):**
  ```sql
  insert into public.account_roles (user_id, role, is_banned)
  values ('<YOUR-USER-UUID>', 'gm', false)
  on conflict (user_id) do update set role = 'gm', is_banned = false;
  ```
- เมื่อเข้าเกมแล้ว GM จะเห็นป้าย `[GM]` สีทอง และสามารถพิมพ์คำสั่งในช่องแชตได้ทันที: `/help`, `/announce <ข้อความ>`, `/event <eventId>`, `/spawn <monsterId> [mutation]`, `/kick <ชื่อตัวละคร>`, `/ban <ชื่อตัวละคร> [เหตุผล]`
