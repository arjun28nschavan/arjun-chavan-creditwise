# CreditWise · Arjun Chavan

[Try the browser demo](https://arjun-chavan-creditwise.vercel.app) · Use fictional data. The online preview keeps profiles in the browser. AI, n8n, SQLite and reminders run in the local version below.

A local full-stack credit improvement assistant. CreditWise builds a checklist from self-reported financial information, drafts a weekly plan with a local language model and tracks progress by month.

![CreditWise preview](dashboard.png)

## Run the complete project

Tested on Windows with Node.js 24 and Chrome. From the repository root run these commands. The model download is about 491 MB and n8n needs additional storage.

```sh
npm ci
npm install --prefix .automation n8n@2.50.18 --legacy-peer-deps
npm run model
npm start
```

Keep the terminal open. Allow several minutes for the first import. Visit [CreditWise](http://127.0.0.1:3030) and [the extended n8n workflow](http://127.0.0.1:5678/workflow/CreditWiseCoach2). Create the local n8n owner account if prompted. The app uses its own sign-in. Chrome runs the local model in an isolated headless profile. Set CHROME_PATH if Chrome is installed outside its standard Windows location. Use Ctrl+C to stop the launcher.

For just the dashboard, run `node server.js` or open CreditWise.html for a browser-only preview. The standalone preview uses local storage and omits background jobs, AI and SMTP. Run `node build.js` to rebuild it. Run `npm test` to check the rules, API, progress and local mail transport.

## Three-minute demonstration

1. Choose Explore demo profile. For a fresh profile use a fictional email and a unique test password, a limit of ₹1,00,000, ₹60,000 outstanding, two loans, one missed payment, three enquiries and 36 months of history. The score is optional.
2. Explain how the server divides outstanding balance by credit limit. This example gives 60% utilisation. A ₹30,000 reduction would reach the example target of 30%. The app prioritises missed bills. Actual due dates always take precedence.
3. Select AI plan with n8n. The model drafts a short checklist. The backend keeps exact figures in the app and uses the returned offsets to date each action. Mark one action done, then generate again to see the remaining work.
4. Choose Monthly progress & email reminders. Enable reminders for the local test inbox. After the next minute tick, refresh the inbox. Show the saved completion count and the corresponding execution in n8n. A fresh account starts with one real monthly snapshot. Subsequent months accumulate over time.
5. Open Executions for CreditWise · AI plans and reminders. Select a successful webhook execution to inspect the five planning nodes. A separate scheduled execution shows the three background nodes.

## Workflow design

```mermaid
flowchart LR
 A[Receive plan request] --> B[Validate pending tasks] --> C[Prioritise credit factors] --> D[Generate plan with local Qwen] --> E[Schedule the week]
 F[Check every minute] --> G[Record monthly progress] --> H[Send due email reminders]
```

- **Planning** starts on POST /api/week. The Node server loads the signed-in account and sends pending task categories to the local published creditwise-coach webhook. n8n validates the IDs, orders the categories, calls the local model service and returns one JSON response. For index i and n tasks the day offset is floor(i × 7 / n). Empty lists produce a maintenance plan. The original count-only workflow remains available as a fallback.
- **AI** uses [Qwen2.5-0.5B-Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) and Wllama on localhost. It receives predefined action descriptions. Generated wording may be wrong. No external AI account is required. The model does not calculate a credit score or decide lending eligibility.
- **Tracking** saves one summary per account per month in SQLite, including the reported score if recorded that month, utilisation, and actions completed versus total. The scheduled branch refreshes snapshots and asks the backend to dispatch due mail. Only aggregate job counts return to n8n. Repeated ticks do not send another message on the same day under normal operation.
- **Privacy** uses fictional data only. Email, balances, scores and task text stay out of webhook requests. Local n8n execution history includes the task categories. The local demo uses salted scrypt password hashes and HttpOnly cookies. It lacks production controls such as verified email ownership, encrypted storage and hardened internal endpoints. Do not expose the local ports publicly.

## Email setup

For Gmail, run `node gmail-setup.cjs` locally. Visit http://127.0.0.1:3043 within 30 minutes. Use a Google app password with two-step verification, never the normal Gmail password. The form sends one test message to the same Gmail address and stores the app password in the local .env file in plain text. Keep it private. Sign in to local CreditWise with that address using a separate password and enable reminders. Revoke the app password in Google after testing.

By default messages go through an ephemeral loopback SMTP receiver, are parsed, and appear inside the app. No external mail leaves the laptop. To test real delivery, copy .env.example to .env privately. Configure SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASS, SMTP_FROM and a single permitted recipient SMTP_TO. Restart the stack and enable reminders from a registered profile matching that address. Never commit .env. Use only a recipient who consented. Disable and re-enable reminders after switching delivery modes.

The first opted-in check each month sends a check-in. Further reminders are due on days returned by the planner for unfinished tasks. A profile edit clears saved dates, so regenerate the plan. Both services must be running. The demonstration clock checks every minute and sends at most one message per account per day. No automatic payments are made.

## Limits and credits

The demo score bands, enquiry thresholds and utilisation target are illustrative. Use [CIBIL](https://www.cibil.com/freecibilscore) separately for a real score. General guidance is available in [CIBIL’s FAQ](https://www.cibil.com/frequent-queries). No guaranteed improvement. Ask Wise remains a keyword FAQ. The AI feature is the weekly planner. Icons by Lucide, see Lucide-LICENSE.txt.
