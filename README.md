# DurCall — a self-hosted cold-calling softphone + CRM

One web app for making calls **and** tracking them. Calls go out from your browser over
[SignalWire](https://signalwire.com) (WebRTC), and every call, note, follow-up and recording is saved
with the contact. It installs on your phone like an app, and your laptop and phone share the same data.

Built with plain Node.js + Express, a Postgres database, and a no-framework frontend.

## Start here: let an AI walk you through it

Not a coder? Copy the prompt below and paste it into ChatGPT, Claude, Gemini or any AI chat.
It will guide you one step at a time, from installing Node.js to your first call.

```text
You are my setup guide for DurCall, an open-source cold-calling softphone + CRM:
https://github.com/isolatedpeep/durcall-softphone

First, read the README in that repo (if you can't open links, ask me to paste it to you).
Then guide me through setting it up, following the README.

How to guide me:
- Start by asking: what computer I use (Windows / Mac / Linux), whether I want it only on my
  laptop or also online on my phone, and whether I already have a SignalWire account.
- Give me ONE small step at a time. Tell me exactly what to click or type, then wait until I
  say "done" or tell you what I see before giving the next step.
- Assume I've never used a terminal. Explain where to type commands and what a normal result looks like.
- When something fails, ask me to paste the exact error message, then fix it with me.

Keep my accounts safe:
- NEVER ask me to paste my API token, project ID, passwords or database link into this chat.
  Tell me which file or which website box to paste them into myself (my .env file, or Render's
  settings), and I'll tell you when it's done.
- Remind me never to put real keys in .env.example, render.yaml, the README, or anything I upload to GitHub.

The order to follow:
1. Install Node.js and get the code (git clone or "Download ZIP").
2. npm install, then copy .env.example to .env.
3. SignalWire: buy a number, find my Space, Project ID and an API token with the Voice scope,
   and fill them into .env myself. Set USER_TZ to my time zone.
4. Run it (npm start, or "Start DurCall.bat" on Windows), open http://localhost:3100,
   check the green "Ready" dot, and make a test call to my own phone.
5. (Optional) Put it online: Neon database, then the "Deploy to Render" button in the README,
   set a long APP_PASSWORD, then add it to my phone's Home Screen.
6. Show me how to import contacts from a CSV and use "Call today".
7. Remind me about calling rules (Do Not Call list, calling hours, recording consent) for where I call.

Begin with step 0: ask me your three starting questions.
```

## What it does

| Tab | What it's for |
|---|---|
| **Today** | Calls made vs. your daily target, **Start calling** (dials down the list one after another), follow-ups due, new contacts |
| **Contacts** | Search, filter by stage, add one by hand, import a CSV |
| **Keypad** | Dial any number |
| **Recents** | Every call, newest first |
| **Stats** | Conversations, calls per day, pipeline, pick-up rate per caller number |

**Calling runs:** "Start calling" shows a pre-call card for each person (notes, last call, their local
time) and dials after a few seconds. After the call, one tap says what happened and the app sets the
next step for you:

| What happened | Next step set automatically |
|---|---|
| No answer / voicemail / gatekeeper | Try again in 2 days, then 3 days, then 30 days, then "No response" |
| Talked to the owner, nothing booked | Follow up in 2 days, stage → Talked |
| Call back on… | That date/time (picked in **their** time zone, shown in yours too) |
| Meeting booked ("Leak Check") | Stage → Leak Check, reminder at that time |
| Not interested / No fit / Wrong number | Closed, never on the list again |

The rules live in `src/logic.js` — change them to fit how you sell. "Leak Check" is just the name of
the booked meeting; rename it in `public/app.js` if you like. The **Roofing / Solar / Coaches** switch
keeps separate lists apart.

Also included: call recording, a call script ("cheat sheet") you can open during a call
(`public/cheat/*.html` — examples, put your own lines in), incoming calls + voicemail, push
notifications for call-backs, keyboard shortcuts on the laptop (number keys pick answers, Space/Enter
calls, S skips, Esc stops).

## What you need

- **Node.js 20+** — [nodejs.org](https://nodejs.org)
- A **SignalWire** account with a phone number (pay-as-you-go, a few dollars gets you started)
- Optional, to use it on your phone: free **Render** + **Neon** accounts (see below)

## 1. Run it on your laptop

```
git clone <this repo>
cd durcall
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Fill in `.env` (see the next section), then:

```
npm start                 → http://localhost:3100
```

On Windows you can just double-click **Start DurCall.bat**. On the laptop no password is needed —
only that computer can open it. Data is stored in `data/pg/` (created on first run).

Run the tests with `npm test`.

## 2. Get your SignalWire values

In your SignalWire dashboard:

| `.env` key | Where to find it |
|---|---|
| `SIGNALWIRE_SPACE` | Your space URL, e.g. `your-space.signalwire.com` |
| `SIGNALWIRE_PROJECT_ID` | API page → Project ID (not the phone number's ID) |
| `SIGNALWIRE_API_TOKEN` | API page → create a token with the **Voice** scope |
| `SIGNALWIRE_CALLER_ID` | The number you bought, as `+1XXXXXXXXXX` |
| `SIGNALWIRE_SUBSCRIBER` | Leave empty — the app creates one for you |

Also set `USER_TZ` to your own time zone (e.g. `America/Chicago`, `Europe/London`).

**Never commit your `.env`.** It's already in `.gitignore`.

## 3. Put it online so it works on your phone (free)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/isolatedpeep/durcall-softphone)

**Quick way:** make the Neon database (step 1 below), then click the button. Render reads
`render.yaml` and asks you for each value — paste them there, nothing goes into GitHub.
(If you want to change the code later, fork this repo first and deploy your fork instead.)

**Step by step:**

1. **Neon** (neon.tech): sign up, create a project, copy the **connection string**
   (`postgresql://…?sslmode=require`).
2. Fork this repo or push your copy to your own GitHub (a **private** repo is fine).
3. **Render**: New → Blueprint → pick the repo (it reads `render.yaml`). Fill in `APP_PASSWORD`
   (pick a long one — it's your login), `DATABASE_URL` (from Neon) and the `SIGNALWIRE_*` values.
   **Don't skip `DATABASE_URL`**: without it the app falls back to Render's temporary disk and your
   contacts vanish on the next restart.
4. Open your `onrender.com` link on your phone → Share / ⋮ → **Add to Home Screen**.

The free Render plan sleeps after 15 minutes idle, so the first open after that takes ~50 seconds.

## Adding contacts

- **Contacts → Add** for one, or **Import** a CSV. Any spreadsheet with a phone column works
  (Apollo exports, your own lists). Columns it understands: `company, owner_name, owner_title, phone,
  mobile, other_phones, city, state, timezone, website, linkedin_url, trade`.
- From a script: `POST /api/import` with the header `x-api-key: <APP_API_KEY>`.

## Incoming calls + voicemail

On the online (https) app: Settings → **Send my number's calls + texts to this app**. Calls then ring
the app for 20 seconds; if nobody answers, the caller hears your greeting (set it in Settings) and can
leave a voicemail. Missed calls, voicemails and texts show on Today.

## Notifications

Settings → **Turn on notifications** on each device. iPhone needs iOS 16.4+ and the app added to the
Home Screen. On Render's free plan, add a free cron-job.org job that opens
`https://<your-app>/sw/tick?k=<key>` every 5 minutes so reminders fire while the app sleeps (the key is
in any `/sw/` URL the app sets on your number in the SignalWire dashboard).

## Known limits

- Calls only work while the app is open on screen. A locked phone can drop the call.
- One line at a time (no parallel/predictive dialing).
- Recordings are stored in the database (~0.25 MB per minute) — Neon's free 0.5 GB holds ~30 hours.
- SignalWire allows US + Canada calls by default; other countries need their International Services form.

## Keeping your keys safe

Your SignalWire keys stay on **your** server. They're only used inside the server code; the browser
only ever gets a short-lived calling pass that expires by itself.

- **Put keys only in `.env` (laptop) or Render's Environment page (online).** `.env` is in
  `.gitignore`, so git won't upload it.
- **Never paste real keys into** `.env.example`, `render.yaml`, the README, or any file you commit —
  especially if your copy of the repo is public.
- **Set a long `APP_PASSWORD` on Render.** Without a password the app only opens on the computer
  running it; with one, every page needs a login (a few wrong tries and it pauses).
  Anyone who gets in can make calls on your account.
- **Don't show your `.env` or SignalWire dashboard** in screenshots or videos.
- **Keep a small balance on SignalWire** so a leaked key can't cost much.
- **If a key leaks:** delete that token in SignalWire, make a new one, and update `.env` / Render.
  Changing `APP_PASSWORD` + `APP_SECRET` signs everyone out.

## Please call responsibly

You are responsible for following the calling laws where you and the people you call are (in the US:
TCPA, the National Do Not Call list, state calling hours, and call-recording consent — some states
require **everyone** on the call to agree before recording). This app does not check that for you.

## License

MIT — see `LICENSE`.
