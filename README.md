# WeChat

A full-stack social networking and real-time communication platform built with React, TypeScript, Tailwind CSS, Express, WebSockets, WebRTC, Drizzle ORM, PostgreSQL (Cloud SQL), and Firebase Authentication.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (Light & Dark themes), Lucide icons, PWA manifest.
- **Backend**: Node.js + Express (`server.ts`), WebSocket server (`ws` on `/ws`), secure file upload handling (`multer` with extension/MIME allowlist and path-traversal confinement).
- **Database**: PostgreSQL (Cloud SQL) managed via Drizzle ORM (`src/db/schema.ts`, 37 normalized tables).
- **Real-Time Communication**: WebSocket messaging, typing indicators, delivery/read receipts, presence, live-stream chat rooms, and WebRTC signaling for audio & video calls (`RTCPeerConnection`).
- **End-to-End Encryption**: Optional browser-native Web Crypto API (`ECDH` P-256 + `AES-GCM` 256-bit) for direct conversations. Private keys remain in browser IndexedDB.
- **Authentication & Security**: Firebase Google Sign-In + WeChat email/phone/password registration (`scrypt` salted hashes), revocable sessions (`HttpOnly; Secure; SameSite=None; Partitioned` cookie + Bearer header), optional TOTP 2FA with QR setup, CSRF header/origin checks, rate limiting, role-based access control (`user`, `moderator`, `admin`, `super_admin`), audit logs, GDPR JSON data export, and account deletion.

## Required & Optional Environment Variables

See `.env.example`:
- `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` — PostgreSQL connection (automatically injected in AI Studio / Cloud Run).
- `TURN_SERVER_URL`, `TURN_SERVER_USERNAME`, `TURN_SERVER_CREDENTIAL` — Optional TURN relay for WebRTC calls across strict NATs/firewalls.
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — Optional SFU for large group video calls.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` — Optional email delivery for OTP & notifications.
- `SMS_PROVIDER_SID`, `SMS_PROVIDER_AUTH_TOKEN`, `SMS_FROM_NUMBER` — Optional SMS OTP delivery.

## Database Backups

For self-hosted PostgreSQL:
```bash
pg_dump -h "$SQL_HOST" -U "$SQL_USER" -d "$SQL_DB_NAME" -Fc > wechat_backup_$(date +%Y%m%d).dump
```
For Cloud SQL, enable automated daily backups and point-in-time recovery in the Google Cloud Console.

## Key API Groups

- `/api/auth/*` — Register, login, Google Sign-In, sessions, 2FA, OTP, password reset/change, E2EE public key, export & delete account.
- `/api/profile`, `/api/users/*`, `/api/friends/*`, `/api/follow/*`, `/api/block/*`, `/api/contacts/match`, `/api/invite/:code`, `/api/referrals`.
- `/api/conversations/*`, `/api/messages/*`, `/api/groups/discover`, `/api/calls/*`, `/api/rtc/config`.
- `/api/feed`, `/api/posts/*`, `/api/save`, `/api/saved`, `/api/stories/*`, `/api/reels/*`.
- `/api/events/*`, `/api/streams/*`, `/api/marketplace/*`, `/api/pages/*`, `/api/notifications/*`, `/api/search`, `/api/reports`, `/api/announcements`.
- `/api/upload`, `/api/files/:storedName`.
- `/api/admin/*` — Role-protected staff dashboard APIs.
