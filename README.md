# NINJA FIT

แอปติดตามการเปลี่ยนแปลงรูปร่าง: ร่างกาย อาหาร แผนอาหาร 7 วัน ตารางฝึกพร้อมหุ่น 3 มิติ เลือกเครื่องเล่นได้ และโค้ช AI

- หน้าเว็บ: ไฟล์ static ในโฟลเดอร์นี้ (ไม่ต้อง build)
- เก็บข้อมูล: Firebase Authentication (Google) + Cloud Firestore ที่ `ninjafit_users/{uid}/{collection}/{doc}`
- รูปถ่ายร่างกาย: เก็บใน IndexedDB ของเครื่องนั้นเท่านั้น ไม่อัปโหลด
- โค้ช AI: Vercel Function `api/coach.js` เรียก Anthropic API ด้วย key ที่เก็บใน Vercel

## สถานะการตั้งค่า
- Firebase project: `sportday-siamsmile` (เข้าสู่ระบบด้วย Google เปิดแล้ว, Firestore `(default)` ที่ asia-southeast1, กฎจาก `firestore.rules` แล้ว, โดเมน `ninjafit.vercel.app` อนุญาตแล้ว)
- Vercel: https://ninjafit.vercel.app

## ตั้งค่าครั้งแรก

### 1. Firebase
1. สร้างโปรเจกต์ที่ https://console.firebase.google.com
2. **Authentication › Sign-in method** › เปิด **Google**
3. **Firestore Database** › Create database (production mode)
4. **Firestore › Rules** › วางเนื้อหาจาก `firestore.rules` แล้ว Publish
5. **Project settings › Your apps** › เพิ่ม Web app › คัดลอก `firebaseConfig` ไปใส่ใน `firebase-config.js` แทน `null`
6. หลัง deploy: **Authentication › Settings › Authorized domains** › เพิ่มโดเมน Vercel ของคุณ (เช่น `ninja-fit.vercel.app`)

### 2. Vercel
1. https://vercel.com/new › Import Git Repository › เลือก `NINJA-BG/ninja-fit`
2. Framework Preset: **Other** · ไม่ต้องตั้ง Build Command · Output Directory เว้นว่าง
3. **Settings › Environment Variables**
   - `ANTHROPIC_API_KEY` = API key จาก https://console.anthropic.com (โค้ช AI)
   - `FIREBASE_SERVICE_ACCOUNT` = เนื้อหาไฟล์ JSON ทั้งไฟล์จาก Firebase › Project settings › Service accounts › Generate new private key (ใช้ตรวจการเข้าสู่ระบบและส่งแจ้งเตือน)
   - (ไม่บังคับ) `ANTHROPIC_MODEL` = ค่าเริ่มต้น `claude-sonnet-5-5`
4. Deploy ทุกครั้งที่ push เข้า branch `main` Vercel จะ deploy ให้อัตโนมัติ

## แจ้งเตือนบนมือถือ
- ผู้ใช้เปิดได้ที่ โปรไฟล์ › ตั้งค่า › การแจ้งเตือน › เปิดแจ้งเตือนบนมือถือ (ต้องเข้าสู่ระบบ)
- iPhone/iPad: ต้อง iOS 16.4 ขึ้นไป และต้องกด แชร์ › เพิ่มไปยังหน้าจอโฮม แล้วเปิดแอปจากไอคอนก่อน
- Android: Chrome เปิดได้ทันที
- `.github/workflows/reminders.yml` เรียก `/api/push-cron` ทุก 30 นาที แจ้งเตือนจึงอาจช้ากว่าเวลาที่ตั้งได้ถึงราว 30 นาที (GitHub อาจหน่วงเพิ่มเล็กน้อยช่วงคนใช้เยอะ)
- กุญแจ VAPID สร้างอัตโนมัติครั้งแรกและเก็บใน Firestore `ninjafit_server/vapid` (ไคลเอนต์อ่านไม่ได้)

## สายรัด HK50
- โปรไฟล์ › เชื่อมสายรัด อ่านแบตเตอรี่ ก้าว และชีพจรย้อนหลัง 7 วันผ่าน Web Bluetooth (อ่านอย่างเดียว) โค้ดอยู่ใน `ble/`
- ใช้ได้ใน Chrome บน Mac, Windows และ Android ส่วน iPhone ต่อสายรัดเองไม่ได้ แต่เห็นข้อมูลที่ซิงก์จากเครื่องอื่น
- Chrome ให้เลือกสายรัดหนึ่งครั้งต่อการเปิดหน้า จากนั้นซิงก์เองทุก 30 นาทีขณะเปิดอยู่ แล้วปล่อยสายรัดทุกครั้งหลังอ่าน
- เก็บที่ `ninjafit_users/{uid}/band/{วันที่}` ใช้ `firestore.rules` เดิม

## ความปลอดภัย
- `firebaseConfig` เป็นค่าสาธารณะของเว็บแอป ไม่ใช่รหัสลับ ข้อมูลถูกป้องกันด้วย `firestore.rules` (อ่าน/เขียนได้เฉพาะเจ้าของ)
- ห้ามใส่ `ANTHROPIC_API_KEY` ในโค้ดหรือ commit ลง repo ให้ใส่ใน Vercel เท่านั้น
- `api/coach.js` รับเฉพาะผู้ที่เข้าสู่ระบบในโปรเจกต์ Firebase นี้ (ตรวจ Firebase ID token)

## สัญญาอนุญาต
หุ่นและท่า 3 มิติจาก talktofit-3d-exercises (MIT) และเครื่องเล่นยิมจาก gym3d (MIT) ดู `licenses.txt`
