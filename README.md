# DurCall — a self-hosted cold-calling softphone + CRM

One web app for making calls **and** tracking them. Calls go out from your browser (WebRTC) through
your own [SignalWire](https://signalwire.com), [Twilio](https://twilio.com) or [Telnyx](https://telnyx.com)
account — pick whichever you have — and every call, note, follow-up and recording is saved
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
  laptop or also online on my phone, and which phone company I'll use: SignalWire, Twilio or Telnyx
  (if I don't have one yet, help me pick using the README's comparison table).
- Give me ONE small step at a time. Tell me exactly what to click or type, then wait until I
  say "done" or tell you what I see before giving the next step.
- Assume I've never used a terminal. Explain where to type commands and what a normal result looks like.
- When something fails, ask me to paste the exact error message, then fix it with me.

Keep my accounts safe:
- NEVER ask me to paste my API keys, tokens, secrets, SIDs, passwords or database link into this chat.
  Tell me which file or which website box to paste them into myself (my .env file, or Render's
  settings), and I'll tell you when it's done.
- Remind me never to put real keys in .env.example, render.yaml, the README, or anything I upload to GitHub.

The order to follow:
1. Install Node.js and get the code (git clone or "Download ZIP").
2. npm install, then copy .env.example to .env.
3. Set up ONE phone company, following the README section for it ("2a SignalWire", "2b Twilio" or
   "2c Telnyx"): buy a number, get the keys, fill them into .env myself, and set PROVIDER.
   Set USER_TZ to my time zone. (Twilio needs the app online first, so for Twilio do step 5 before
   the test call.)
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
| Meeting booked | Stage → Meeting, reminder at that time |
| Not interested / No fit / Wrong number | Closed, never on the list again |

The rules live in `src/logic.js` — change them to fit how you sell. The **Roofing / Solar / Coaches**
switch keeps separate lists apart (rename them in `public/app.js` to match your niches).

Also included: call recording, a call script ("cheat sheet") you can open during a call
(`public/cheat/*.html` — examples, put your own lines in), incoming calls + voicemail (SignalWire), push
notifications for call-backs, keyboard shortcuts on the laptop (number keys pick answers, Space/Enter
calls, S skips, Esc stops).

## What you need

- **Node.js 20+** — [nodejs.org](https://nodejs.org)
- An account with **one** of these, plus a phone number on it (all pay-as-you-go):

  | | SignalWire | Twilio | Telnyx |
  |---|---|---|---|
  | Outbound calls from the app | ✅ | ✅ | ✅ |
  | Incoming calls, voicemail, texts in the app | ✅ | — | — |
  | Works on the laptop without going online | ✅ | — (needs the online app) | ✅ |
  | Setup effort | easy | medium (TwiML App) | medium (SIP connection) |

  Not sure? Pick **SignalWire** — it's the one every feature was built on.
- Optional, to use it on your phone: free **Render** + **Neon** accounts (see below)

## 1. Run it on your laptop

```
git clone https://github.com/isolatedpeep/durcall-softphone.git
cd durcall-softphone
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Fill in `.env` (see the next section), then:

```
npm start                 → http://localhost:3100
```

On Windows you can just double-click **Start DurCall.bat**. On the laptop no password is needed —
only that computer can open it. Data is stored in `data/pg/` (created on first run).

Run the tests with `npm test` (no phone account needed — the phone companies are faked).

## 2. Connect your phone company

Fill in **one** block in `.env` (or on Render) and set `PROVIDER` to `signalwire`, `twilio` or
`telnyx`. (If you leave `PROVIDER` empty, the app uses whichever one has its keys filled in.)

### 2a. SignalWire

In your SignalWire dashboard:

| `.env` key | Where to find it |
|---|---|
| `SIGNALWIRE_SPACE` | Your space URL, e.g. `your-space.signalwire.com` |
| `SIGNALWIRE_PROJECT_ID` | API page → Project ID (not the phone number's ID) |
| `SIGNALWIRE_API_TOKEN` | API page → create a token with the **Voice** scope |
| `SIGNALWIRE_CALLER_ID` | The number you bought, as `+1XXXXXXXXXX` |
| `SIGNALWIRE_SUBSCRIBER` | Leave empty — the app creates one for you |

### 2b. Twilio

Twilio sends each browser call to your app's **Voice URL**, so the app has to be online (step 3) for
Twilio calls to work.

1. **Buy a number:** Console → Phone Numbers → Buy a number (voice-capable).
2. **API key:** Console → Account → API keys & tokens → **Create API key** (Standard). Copy the
   **SID** (starts `SK`) and the **Secret** — the secret is shown only once.
3. Put these on Render (or in `.env`): `PROVIDER=twilio`, `TWILIO_ACCOUNT_SID` (starts `AC`, on
   the Console home page), `TWILIO_API_KEY`, `TWILIO_API_SECRET`, `TWILIO_CALLER_ID` (your number,
   `+1XXXXXXXXXX`). Deploy.
4. Open the online app → **Settings**. Copy the **Twilio Voice URL** shown there.
5. **TwiML App:** Console → Voice → TwiML Apps → **Create**. Paste that URL as the **Voice Request
   URL** (HTTP POST), save, and copy the App's SID (starts `AP`) into `TWILIO_TWIML_APP_SID`.
   Redeploy.

Good to know: a **trial** Twilio account can only call numbers you've verified in the Console, and
calls to other countries need Voice → Settings → Geo permissions turned on. `TWILIO_EDGE` (optional)
pins the nearest Twilio region, e.g. `ashburn`, `dublin`, `sydney`.

### 2c. Telnyx

1. **Buy a number:** Portal → Numbers → Search & Buy.
2. **Outbound Voice Profile:** Portal → Voice → Outbound Voice Profiles → create one and tick the
   countries you'll call.
3. **SIP connection:** Portal → Voice → SIP Trunking → create a connection with **Credentials**
   authentication, attach the Outbound Voice Profile, and assign your number to it. Copy the
   connection's **ID**.
4. **API key:** Portal → API Keys → create one.
5. Fill in `PROVIDER=telnyx`, `TELNYX_API_KEY`, `TELNYX_CONNECTION_ID`, `TELNYX_CALLER_ID`
   (`+1XXXXXXXXXX`). The app creates its own login under that connection the first time it starts.

### For everyone

Also set `USER_TZ` to your own time zone (e.g. `America/Chicago`, `Europe/London`).
Then open the app: a **green dot** at the top means the phone is connected. Settings → **Fill in from
my … account** pulls in your numbers.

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
   (pick a long one — it's your login), `DATABASE_URL` (from Neon), `PROVIDER` and the keys for **your** phone company
   (leave the other companies' boxes empty).
   **Don't skip `DATABASE_URL`**: without it the app falls back to Render's temporary disk and your
   contacts vanish on the next restart.
4. Open your `onrender.com` link on your phone → Share / ⋮ → **Add to Home Screen**.

The free Render plan sleeps after 15 minutes idle, so the first open after that takes ~50 seconds.

## Adding contacts

- **Contacts → Add** for one, or **Import** a CSV. Any spreadsheet with a phone column works
  (Apollo exports, your own lists). Columns it understands: `company, owner_name, owner_title, phone,
  mobile, other_phones, city, state, timezone, website, linkedin_url, trade`.
- From a script: `POST /api/import` with the header `x-api-key: <APP_API_KEY>`.

## Incoming calls + voicemail (SignalWire only)

On the online (https) app: Settings → **Send my number's calls + texts to this app**. Calls then ring
the app for 20 seconds; if nobody answers, the caller hears your greeting (set it in Settings) and can
leave a voicemail. Missed calls, voicemails and texts show on Today.

## Notifications

Settings → **Turn on notifications** on each device. iPhone needs iOS 16.4+ and the app added to the
Home Screen. On Render's free plan, add a free cron-job.org job that opens the **reminder URL**
shown in Settings → Notifications (on the online app) every 5 minutes, so reminders fire while the app sleeps.

## Known limits

- Calls only work while the app is open on screen. A locked phone can drop the call.
- One line at a time (no parallel/predictive dialing).
- Recordings are stored in the database (~0.25 MB per minute) — Neon's free 0.5 GB holds ~30 hours.
- Incoming calls, voicemail and texts work with SignalWire only. On Twilio / Telnyx the app makes
  calls only (incoming calls go wherever your number is set to send them in that company's dashboard).
- "Did they really pick up?" is double-checked against SignalWire's call log; on Twilio / Telnyx the
  app goes by what the browser saw.
- SignalWire allows US + Canada calls by default; other countries need their International Services form.
  Twilio and Telnyx have similar country switches (Geo permissions / Outbound Voice Profile).

## Keeping your keys safe

Your phone-company keys (SignalWire, Twilio or Telnyx) stay on **your** server. They're only used inside the server code; the browser
only ever gets a short-lived calling pass that expires by itself.

- **Put keys only in `.env` (laptop) or Render's Environment page (online).** `.env` is in
  `.gitignore`, so git won't upload it.
- **Never paste real keys into** `.env.example`, `render.yaml`, the README, or any file you commit —
  especially if your copy of the repo is public.
- **Set a long `APP_PASSWORD` on Render.** Without a password the app only opens on the computer
  running it; with one, every page needs a login (a few wrong tries and it pauses).
  Anyone who gets in can make calls on your account.
- **Don't show your `.env` or your phone company's dashboard** in screenshots or videos.
- **Keep a small balance** on your phone-company account so a leaked key can't cost much.
- **If a key leaks:** delete that key/token in the phone company's dashboard, make a new one, and update `.env` / Render.
  Changing `APP_PASSWORD` + `APP_SECRET` signs everyone out.

## Please call responsibly

You are responsible for following the calling laws where you and the people you call are (in the US:
TCPA, the National Do Not Call list, state calling hours, and call-recording consent — some states
require **everyone** on the call to agree before recording). This app does not check that for you.

## License

MIT — see `LICENSE`.
