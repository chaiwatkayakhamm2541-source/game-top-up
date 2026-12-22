# ย้ายร้านไป Cloudflare Workers (แผนฟรี) — ขั้นตอนทีละคลิก

ทำครั้งเดียว ใช้เวลาประมาณ 30–45 นาที ทำบนคอมจะง่ายที่สุด
ฐานข้อมูล Neon ใช้ตัวเดิม ลูกค้า ออเดอร์ ยอด R coin ราคา และการตั้งค่าร้านอยู่ครบ ไม่ต้องย้าย

> ห้ามส่งคีย์หรือรหัสใดๆ ในแชท ให้วางในหน้าเว็บ Cloudflare เท่านั้น

---

## ขั้นที่ 1: สมัคร Cloudflare (ฟรี)

1. เปิด https://dash.cloudflare.com/sign-up
2. ใส่อีเมลและตั้งรหัสผ่าน กด **Sign up**
3. เปิดอีเมลจาก Cloudflare แล้วกดลิงก์ยืนยัน
4. ถ้าถามว่าจะทำอะไร ให้กดข้าม (Skip) ได้เลย ไม่ต้องใส่บัตร ไม่ต้องซื้อโดเมน

## ขั้นที่ 2: เตรียมค่าที่ต้องใช้ (เปิดแท็บรอไว้)

| ชื่อ | เอามาจากไหน | จำเป็น? |
| --- | --- | --- |
| `DATABASE_URL` | https://console.neon.tech → โปรเจกต์ **game-top-up** → ปุ่ม **Connect** → กดรูปตาเพื่อโชว์รหัส → กด **Copy** (ข้อความขึ้นต้นด้วย `postgresql://`) | ✅ ต้องมี |
| `BETTER_AUTH_SECRET` | ตัวสุ่มใหม่ (ของเดิมใน Vercel ถูกซ่อน ดูไม่ได้): เปิด https://1password.com/password-generator → เลือก **Random password** → ความยาว 64 → กด **Copy** | ไม่บังคับ (ไม่ใส่ = ระบบสร้างจาก `DATABASE_URL` ให้เอง) |
| `ADMIN_EMAILS` | อีเมลแอดมินของคุณ (อีเมลเดียวกับที่ใช้ใน Vercel) | ไม่บังคับ (อีเมลแอดมินอยู่ในฐานข้อมูลแล้ว) |
| `BETTER_AUTH_URL` | ใส่ไว้ใน `wrangler.jsonc` แล้ว (`https://game-top-up.chaiwatkayakhamm-2541.workers.dev`) ไม่ต้องใส่ในหน้า Cloudflare | ✅ มีแล้ว |
| `PLERNPAY_CLIENT_ID` + `PLERNPAY_CLIENT_SECRET` | หน้าเว็บ PlernPay ของร้าน (ตัวเดียวกับที่เคยใส่ใน Vercel) | แนะนำ (ไม่มี = ลูกค้าแนบสลิป) |
| `SLIPOK_BRANCH_ID` + `SLIPOK_API_KEY` | หน้าเว็บ SlipOK ของร้าน | แนะนำ |
| `SMTP_USER` + `SMTP_PASS` | `SMTP_USER` = Gmail ของร้าน, `SMTP_PASS` = App Password ใหม่: https://myaccount.google.com/apppasswords → ตั้งชื่อ `SPACE TOPUP` → **Create** → คัดลอก 16 ตัว | แนะนำ (ใช้ส่งเมลยืนยัน/ลืมรหัส/ใบเสร็จ) |
| `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` | https://console.cloud.google.com → **APIs & Services** → **Credentials** → OAuth client ของร้าน (ดูขั้นที่ 6) | ถ้าจะใช้ปุ่ม Google |
| `SUPERSIX_API_KEY` | ตอน SuperSix ให้คีย์ | ยังไม่ต้อง |

ไม่ต้องใส่แล้ว: `VAPID_*` (ร้านสร้างคีย์แจ้งเตือนเอง), `CRON_SECRET` (งานตั้งเวลาวิ่งใน Cloudflare เอง), `ZAAPI_*`

## ขั้นที่ 3: ให้ Cloudflare ดึงโค้ดจาก GitHub แล้วสร้างเว็บ

1. เข้า https://dash.cloudflare.com → เมนูซ้าย **Compute (Workers)** หรือ **Workers & Pages**
2. กด **Create application** (ปุ่มสีน้ำเงิน)
3. เลือก **Import a repository** / **GitHub** → กด **Connect GitHub** → เลือกบัญชี `chaiwatkayakhamm2541-source` → เลือก **Only select repositories** → เลือก `game-top-up` → **Install & Authorize**
4. กลับมาที่ Cloudflare เลือก repo **game-top-up**
5. ตั้งค่าตามนี้ (ช่องไหนไม่มีในรายการให้ปล่อยตามเดิม)
   - **Project name**: `game-top-up` (ต้องพิมพ์ตรงนี้เป๊ะ ไม่งั้น build ไม่ผ่าน)
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy`
   - **Root directory**: ว่างไว้ (หรือ `/`)
   - กด **Advanced settings** → **Build variables** → **Add variable** → ชื่อ `DATABASE_URL` ค่า = ที่คัดลอกจาก Neon → ติ๊ก **Encrypt** (ตัวนี้ใช้อัปเดตตารางฐานข้อมูลตอน build)
6. กด **Create and deploy** / **Save and Deploy** แล้วรอ 2–4 นาทีจนขึ้น **Success**

## ขั้นที่ 4: จดที่อยู่เว็บใหม่

1. ในหน้า Worker **game-top-up** จะเห็นลิงก์แบบ `https://game-top-up.<ชื่อบัญชี>.workers.dev`
2. คัดลอกไว้ นี่คือค่า `BETTER_AUTH_URL` (ไม่มี `/` ท้าย)
3. ตอนนี้เปิดเว็บยังขึ้น error ได้ เพราะยังไม่ได้ใส่คีย์ ปกติครับ

## ขั้นที่ 5: ใส่คีย์ (Variables and Secrets)

1. หน้า Worker **game-top-up** → แท็บ **Settings** → หัวข้อ **Variables and Secrets** → กด **+ Add**
2. ทีละตัว: **Type** = `Secret`, **Variable name** = ชื่อในตารางขั้นที่ 2, **Value** = วางค่า → กด **Save** / **Deploy**
3. ตัวที่ต้องมีจริงมีตัวเดียว: `DATABASE_URL`
4. แล้วใส่ตัวอื่นที่มี: PlernPay 2 ตัว, SlipOK 2 ตัว, SMTP 2 ตัว, Google 2 ตัว
5. ทุกครั้งที่กด Save/Deploy เว็บจะอัปเดตเองภายในไม่กี่วินาที

## ขั้นที่ 6: ปุ่ม Google (ถ้าใช้)

1. https://console.cloud.google.com → เลือกโปรเจกต์ของร้าน → **APIs & Services** → **Credentials**
2. กดชื่อ OAuth client ของร้าน (ใต้ **OAuth 2.0 Client IDs**)
3. **Authorized JavaScript origins** → **+ Add URI** → วาง `https://game-top-up.<ชื่อบัญชี>.workers.dev`
4. **Authorized redirect URIs** → **+ Add URI** → วาง `https://game-top-up.<ชื่อบัญชี>.workers.dev/api/auth/callback/google`
5. กด **Save**
6. คัดลอก **Client ID** ไปใส่ `GOOGLE_CLIENT_ID` ใน Cloudflare; ถ้ามองไม่เห็น Client secret ให้กด **Add secret** แล้วคัดลอกตัวใหม่ไปใส่ `GOOGLE_CLIENT_SECRET`
7. (การเปลี่ยนใน Google อาจใช้เวลา 5 นาทีถึงจะมีผล)

## ขั้นที่ 7: ตรวจว่าทุกอย่างทำงาน

1. เปิดเว็บใหม่ → เข้าสู่ระบบด้วยอีเมลแอดมิน (ทุกคนต้องล็อกอินใหม่ 1 ครั้ง เพราะใช้ `BETTER_AUTH_SECRET` ใหม่)
2. ลองกดปุ่ม Google เข้าสู่ระบบ
3. **/admin → ตั้งค่าร้าน**: กด **ส่งเมลทดสอบ**, **ทดสอบการเชื่อมต่อ PlernPay**, ดูการ์ด SlipOK, กด **ส่งแจ้งเตือนทดสอบ** (Discord)
4. **แอปแชทแอดมินบนมือถือ**: ลบแอปเดิมออกจากหน้าจอโฮม → เปิด `<เว็บใหม่>/admin/chat` → ติดตั้งใหม่ → กด **เปิดแจ้งเตือน** → **ทดสอบแจ้งเตือน**
5. อัปเดตลิงก์ร้านที่อื่นให้เป็นที่อยู่ใหม่: เพจ Facebook, LINE, Discord, ไบโอ แล้วใช้ https://developers.facebook.com/tools/debug/ วางลิงก์ใหม่ กด **Debug** เพื่อให้รูปการ์ดขึ้น

## ถ้าเจอปัญหา

- **Build ไม่ผ่าน (Failed)**: เปิด build นั้น → ดู log → ส่งภาพหน้าจอให้ Claude (ห้ามมีคีย์ในภาพ)
- **หน้าเว็บขึ้น "Error 1102 Worker exceeded resource limits"**: แผนฟรีให้ CPU 10 มิลลิวินาทีต่อครั้ง การล็อกอินด้วยรหัสผ่านใช้ราว 85 มิลลิวินาที ถ้าเจอบ่อย ให้ไปที่ **Workers & Pages → Plans** → **Workers Paid** ($5/เดือน) ไม่ต้องแก้โค้ด
- **โควตาฟรี**: 100,000 ครั้งต่อวัน ดูได้ที่หน้า Worker → **Metrics**
- งานตั้งเวลา (ดึงเรต SuperSix ทุกชั่วโมง, รายงาน Discord 8 โมงเช้า) ดูได้ที่ **Settings → Trigger events** (ต้องเห็น `7 * * * *` และ `0 1 * * *`)
- **เข้าหลังร้านไม่ได้ เพราะหายรหัส 2FA / เปลี่ยนมือถือ**: ไปที่ Worker → **Settings → Runtime variables and secrets** → **+ Add** → ชื่อ `ADMIN_2FA` ค่า `off` → **Deploy** (ปิดการล็อกชั่วคราว) → เข้า /profile ปิดแล้วเปิด 2FA ใหม่ด้วยมือถือเครื่องใหม่ → กลับมาลบตัวแปร `ADMIN_2FA` แล้ว **Deploy** อีกครั้ง (ล็อกกลับมาทำงาน)
