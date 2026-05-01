# 🚨 Disaster Management System

A full-stack, real-time disaster management platform with interactive maps, citizen reporting, agency alert publishing, admin moderation, and push notifications.

## Tech Stack

- **Frontend**: React.js + Vite + Tailwind CSS → Netlify
- **Backend**: Node.js + Express → Railway
- **Database/Auth/Realtime/Storage**: Supabase
- **Maps**: Leaflet.js + OpenStreetMap
- **Push Notifications**: web-push + VAPID

## Quick Start

### Backend
```bash
cd backend
cp .env.example .env
# Fill in your Supabase and VAPID keys
npm install
node index.js
```

### Frontend
```bash
cd frontend
cp .env.example .env
# Fill in your Supabase and VAPID public key
npm install
npm run dev
```

## Roles

- **Citizen** — View alerts, submit reports
- **Agency** — Publish alerts
- **Admin** — Moderate reports, manage system

## Deployment

- Frontend → Netlify (connect GitHub repo)
- Backend → Railway (connect GitHub repo)
- Database → Supabase (run `supabase/schema.sql`)
