# Fudge People

HR and Indian payroll for Webfudge customers: employee records, joining and leaving, leave, attendance, payroll, expenses, policies, helpdesk, reviews and team signals.

SaaS only. Port **3012**, deployed from the `saas` branch only (`vercel.json`). `scripts/saas-only.js` makes `dev`, `build` and `start` do nothing unless `NEXT_PUBLIC_PLATFORM_MODE=saas`.

## Where things are

| What | Where |
| --- | --- |
| Screens | `apps/people/app`, shared pieces in `components/` (`screen()` guards a page by area, `RecordList` is list + add + edit + delete) |
| API | `apps/backend/src/api/people` (thin), logic in `apps/backend/src/utils/people` |
| Pay arithmetic and statutory rates | `apps/backend/src/utils/people/pay.js` |
| Tests | `apps/backend/tests/people`, `apps/people/tests` |

The server decides who can do what (`GET /api/people/me` returns the role and areas). The app only hides what the server would refuse.

## Links to other apps

- **Work:** approved leave and holidays lower capacity; salary gives an hourly cost when no rate is typed in Work; an expense can belong to a project.
- **Grow:** automatic lead assignment skips people who are away; a person's profile shows their open leads and deals.
- **Accounts:** plans are counted by employee, not by user.
- **Fudge Nexa:** answers questions about leave, who is away and policies, and can ask for leave after the person confirms.

## Setup

- `NEXT_PUBLIC_PEOPLE_APP_URL` in every app that links here.
- `PEOPLE_DATA_KEY` on the backend (32 random bytes, base64). Without it PAN, Aadhaar and bank details cannot be saved. Losing it makes saved ones unreadable.
- `PEOPLE_TIME_ZONE` on the backend, default `Asia/Kolkata`.
- `CORS_ORIGINS` on the backend must include this app's address.

## Before the first real payroll

- An accountant must check the PF, ESI, professional tax and income tax rates.
- Starting in the middle of a tax year: enter the salary and tax already paid on each employee record. Payroll warns when it is missing and matters.

## Not built

Biometric, selfie and QR check-in, field tracking, direct bank payouts, statutory return files (ECR, 24Q, Form 16), labour welfare fund, e-signatures, receipt scanning, WhatsApp, 360 reviews and surveys.
