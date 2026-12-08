# GridWatch GH — Community Power Outage Log & Backup Planner

**CS3139 Web Technologies — End of Semester Project**
**Student:** Andrew Tandoh

## Project Overview

GridWatch GH is a community platform for logging power outages  and
sharing backup power tips. Users can:

- Register, log in, and manage their profile (city/suburb/backup setup)
- Post live power status reports (Power On / Outage / Low Voltage / Fluctuating)
- Search and filter reports by area, status, and recency
- Confirm/upvote recent reports to improve reliability
- Browse and bookmark safety & energy-saving tips
- View a summary of recent activity in their own area
- Admins can verify/remove reports, publish official advisories, and view
  platform metrics

## Deployment Links

| Component | URL |
|---|---|
| **Frontend (GitHub Pages)** | https://andrew-tandoh.github.io/gridwatch-frontend/ |
| **Backend API (Render)** | https://gridwatch-backend.onrender.com |
| **Backend GitHub Repo** | https://github.com/andrew-tandoh/gridwatch-backend |
| **Frontend GitHub Repo** | https://github.com/andrew-tandoh/gridwatch-frontend |

> **Note on free tier:** the Render backend sleeps after 15 min of inactivity.
> The first request after sleep may take 30–50s. Open
> https://gridwatch-backend.onrender.com/api/health first to wake it.

## Login Details

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@example.com` | `adminpass123` |
| **Regular user** | `test@example.com` | `password123` |

## Feature Checklist

### Section 1 — Accounts & Location Profiles (15 marks)
- [☑] User registration
- [☑] User login with JWT
- [☑] Set city / suburb / neighborhood
- [☑] Set preferred backup setup (inverter / solar / power bank / none)
- [☑] Edit profile details

### Section 2 — Outage & Power Status Feed (15 marks)
- [☑] Post reports with area / status / est. duration / notes / timestamp
- [☑] Search by area (partial, case-insensitive)
- [☑] Filter by status
- [☑] Filter/sort by recency (newest / oldest / most confirmed)

### Section 3 — Advisories, Tips & Verification (15 marks)
- [☑] Confirm/upvote reports (one per user per report)
- [☑] Safety & Energy-Saving Tips section
- [☑] Filter tips by category; search by title/content
- [☑] Bookmark / unbookmark tips; view "My Bookmarks"
- [☑] Summary of recent reports for the user's chosen area

### Section 4 — Admin Moderation & Insights (15 marks)
- [☑] Admin role restricted — non-admins get 403 on API, redirected in UI
- [☑] Verify accurate reports
- [☑] Remove false/spam reports (soft delete)
- [☑] Publish / edit / delete official advisories
- [☑] Metrics: total reports, active outage areas, registered users
      (+ verified reports, total tips)

## Installation Instructions (Local)

### Prerequisites
- Node.js 18+
- A PostgreSQL database (Render's free tier works)
- Git

### Backend

```bash
git clone https://github.com/andrew-tandoh/gridwatch-backend.git
cd gridwatch-backend
npm install