# Derm Path

A personal, offline-first web app for training toward dermatology: textbook-based study with your own question bank, spaced repetition and timed essays; an interest-group activity log for your CV; and a PROSPERO systematic-review protocol builder.

It runs entirely in your browser. There is no backend and no login. All data is stored locally in IndexedDB.

## Run it

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and build a static production bundle into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Run the TypeScript checker only |

The production build in `dist/` is plain static files that you can host anywhere. It uses hash-based URLs (`#/study`), so it needs no server configuration. To host it under a sub-path, set `BASE_PATH` when you build, e.g. `BASE_PATH=/my-path/ npm run build`.

## Use it on iPhone

The app is published with GitHub Pages at **https://shougalothmansch-jpg.github.io/Dermatology-/**. Every push to `main` rebuilds and publishes it (`.github/workflows/deploy.yml`). The app shows an **Update now** bar when a new version is out.

To install it:
1. Open the link in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Always open Derm Path from the Home Screen icon. It runs full-screen and works offline after the first load.

Good to know on iPhone:
- **The Home Screen app and a Safari tab keep separate data.** Pick one, ideally the Home Screen icon, and stick with it.
- **Exports open the share sheet.** Exports let you choose **Save to Files**, AirDrop or Mail.
- **Import reads from Files.** "Import backup…" opens the Files picker, so you can restore a backup you saved there.

One-time setup (already done if the link works): in the GitHub repo, open **Settings → Pages** and set **Source** to **GitHub Actions**.

### Moving from the old Netlify address

The app used to live at `zippy-malasada-7512e5.netlify.app`. That copy now shows a **"Derm Path has moved to GitHub"** box:
1. Tap **Save a full backup** and save the `.dermpath` file to Files. It includes your textbook PDFs and Anki images.
2. Open the GitHub Pages link in Safari and **Add to Home Screen**.
3. In the new app, go to **Settings → Import backup…** and pick the file. Then delete the old icon.

## GitHub connection (comments and sync)

Everything that used to need a server now talks to GitHub directly from the app, with your own token. The token is stored on the device only, never in backups or sync. Set it up in **Settings → GitHub**:
1. Create a **private** repository called `derm-path-data`. This is only needed for sync.
2. Create a **fine-grained token**. Give it access to only `Dermatology-` and `derm-path-data`, with **Contents** and **Pull requests** set to read and write.
3. Paste the token on each device.

### Comment to Claude

The **💬** button on every page lets you tap any part of the app and describe a change. The app posts it as a comment on the inbox pull request (#4). Each comment carries a hidden `derm-feedback:<id>` marker. Claude Code watches that pull request and applies the change. It answers with a comment that carries `derm-reply:<id> status:<working|done|declined>`. The app shows those replies under **My comments**. Because the repository is public, only comments by the repository owner or collaborators count.

### Encrypted sync

Sync keeps your iPhone and Mac in step. Records are encrypted on the device with a key made from your username and passphrase (PBKDF2 → AES-GCM). They're stored as files under `vaults/<id>/` in your private `derm-path-data` repository, so GitHub only holds ciphertext. Textbook PDFs and Anki images aren't synced. Add them on each device, or move them with a full backup.

## Back up your data

Your data lives only in the browser profile you use. Clearing site data, using a private window, or switching browsers or devices will **not** bring it with you.

- **Export:** go to **Settings → Backup & restore → Export all data**. This downloads `derm-path-backup-YYYY-MM-DD.json` with every topic, question, quiz attempt, essay, club entry, protocol, task and dictionary term.
- **Full backup:** **Full backup with textbooks & images** saves a `.dermpath` file. It also contains your PDFs and Anki images. Use it to move to a new device or web address.
- **Import:** go to **Settings → Import backup…** and choose a `.json` or `.dermpath` file. You'll see a summary first. Confirming **replaces** all current data in this browser.
- Export regularly (weekly is a good habit) and keep the files somewhere synced, such as cloud storage.

The optional Anthropic API key and the GitHub token are **not** included in backups.

## What's inside

### Dashboard
- Topics mastered per syllabus section
- Questions due today
- Recent essays and scores
- Total club hours
- Active research protocols

### Study
- **Topic map:** a seeded dermatology syllabus with 17 sections and about 170 topics. You can add, rename, move, reorder and delete sections and topics. Each topic has a status (Not started → Reading → Questions done → Essay done → Mastered), a 1–5 confidence rating, notes, and a chapter reference for each textbook.
- **Textbooks:** comes with Bolognia, Andrews', Rook's and Fitzpatrick's. You can add, edit, reorder or remove them. Chapter numbers start blank so you can match your own editions.
- **Question bank:** write MCQs (4–5 options plus an explanation) or short-answer questions, tagged by topic, textbook and chapter.
- **Quiz modes:**
  - Due for review (spaced repetition)
  - By topic
  - By textbook/chapter
  - Mixed random
  - Weak areas (low-confidence topics and most-missed questions first)
- **Spaced repetition:** uses a simple SM-2 schedule. A missed question, or one rated "Again", comes back tomorrow. "Hard", "Good" and "Easy" each set a different interval.
- **Progress:** accuracy per topic, all-time and for the last 4 weeks, with an 8-week trend line.
- **Essays:** pick a topic and a prompt. Prompts come from generic templates that use a `{topic}` placeholder, or from your own topic-specific ones. You can set an optional countdown timer. The rich-text editor shows a live word count and autosaves as you write. When you finish, you score yourself 0–5 on a rubric: structure, pathogenesis, clinical features, differentials, investigations, management and references. Every essay is saved with its date and score.
- **Textbook PDFs:** add your own PDFs (whole books or chapters) under **Study → Textbooks**. They're stored only on your device and never uploaded to GitHub.
  - **Read in the app:** open a PDF to read it page by page, or in **Text** view.
  - **Make questions from a passage:** in **Text** view, select a passage and tap **Make question**. The question is saved with the exact quote and page number, and an **Open page** link takes you back to that page.
  - **Book page numbers:** if a PDF is a chapter, enter the printed page number of its first page so citations show real book pages.
  - **Scanned PDFs** (no text layer) can be read but not quoted.
- **Topics from your books:** on a PDF in **Study → Textbooks**, tap **Topics from chapters**. The app reads the PDF's bookmarks (its table of contents) and links each chapter to the matching syllabus topic, or creates a new one. You can choose which bookmark level counts as a topic, and review every match before applying. Each topic then knows which pages cover it. You can also add page ranges by hand in the topic editor.
- **Book quotes after every answer:** after you add a PDF, the app saves its text in the background to make it searchable. When you answer any question (your own, AI-drafted or an Anki card), it shows the best-matching passage from your books, with the book and page.
  - **Where it looks:** it searches the topic's own chapter first, then all your books.
  - **Your options:** tap **Use as source** to save the quote with the question, **Next match** to see another, or **✦ Find exact quote with AI** to have Claude pick the exact passage. The AI's quote is checked word-for-word against the book before it's saved.
  - **No forced matches:** if nothing in your books really matches, it says so rather than showing an unrelated passage.
- **Anki import:** **Question bank → Import Anki deck** takes an `.apkg` file exported from Anki, in either the old or new format.
  - **Cards keep their look:** images and deck styling come across, and basic, reversed and cloze cards are all supported.
  - **Subdecks become topics:** each subdeck is matched to a syllabus topic with the same name, or gets a new topic under an "Anki: …" section.
  - **Fresh scheduling:** cards start fresh in Derm Path's spaced repetition.
  - **Daily new-card limit:** **Settings → New cards per day** (default 20) controls how many unseen cards join each day's "Due today" queue, like Anki.
  - **Safe to re-import:** importing the same deck again updates cards without duplicating them or losing your progress.
- **Generate questions (optional):** turn it on in Settings and paste your Anthropic API key. The app then calls the Claude API (`claude-opus-5-5`) directly from your browser to draft MCQs. It works in two modes:
  - **From your textbook pages:** pick a PDF and a page range (up to 40 pages). Each question must cite a page and an exact quote, and the app checks that the quote really appears in the PDF. Drafts whose quote can't be found are flagged and left unticked.
  - **From general knowledge** of a topic.

  Nothing is saved until you have reviewed and edited the drafts. In textbook mode, the text of the chosen pages is sent to the Anthropic API with your key.

The app's code contains **no textbook text**. Any PDFs you add stay in your browser's storage on your device. They are never part of this repository, which is public.

### Interest Group
- Log each activity with:
  - date and title
  - role
  - activity type
  - description and hours
  - people/mentors involved
  - outcome and skills gained
  - links
- You can edit the lists of roles and activity types.
- Filter by role, type, date range or free text.
- **Roles timeline** shows how long you held each role, plus a month-by-month list of activities.
- **CV summary** lists total hours, roles held and number of events, with a one-click copy for applications. It respects your current filters.

### Research
The Research page has six tabs: **Projects** (the default), **My plan**, **Protocols**, **Reminders**, **CV projects** and **Interview prep**.

- **Projects:** each project (`RES-YYYY-NNN`) goes through eight stages, one on screen at a time:
  1. Brainstorm
  2. PubMed search
  3. Read and find the gap
  4. Aim and PICO
  5. Design and skeleton
  6. Data sheet and flowchart
  7. Prepare data safely
  8. Draft by section
- **Every stage** has the same layout: goal, warnings, fields, a prompt, saved outputs and "Before you move on" checks. Open checks warn you but never lock a stage.
- **Prompts:** each prompt can be copied, pasted back, or sent with **Ask Claude here** (in the Claude artifact only, on your own Claude plan). Anything an AI writes is saved as *unverified* until you check it.
- **Hard stops:**
  - Before any text goes to an AI tool, or is copied or saved as the project document, it is scanned for emails, phone numbers, national ID/Iqama numbers, exact dates and labels such as MRN. The scan can miss things.
  - A section can't be marked *Final* while it still has `[Reference]` placeholders or unchecked AI text, or until the three confirmations are ticked.
- **Patient data:** Research never stores patient-level data or images. Stage 6 keeps only the *names* of variables and flags any that would identify a patient.
- **Project document:** Markdown in full and short versions. It starts with "Where I am up to" and never includes My plan.
- **My plan:** private. Five questions, your next win, a short quiz to find your main constraint, protected time, a 6–12 month goal, and your standing rules for AI (British spelling by default).
- **Reminders:** every safety, check and habit reminder, in the app's own words, with the source and page. Red reminders can't be hidden.
- **Interview prep:** for every CV project and research project:
  - **Know it cold:** a fact sheet (summary, question, design, numbers, main result, limitation, your role…), with suggestions filled in from the project.
  - **Questions:** about 45 basic and in-depth interview questions (with extras for case reports, reviews and posters), each with what a strong answer covers. Write your own answers and add your own questions.
  - **Practise:** one question at a time, least confident first, rated Not yet / Shaky / Confident.
  - **Mock interview questions:** project-specific questions from Claude or another AI tool, from your fact sheet only and after the identifier scan.
  - Saved per project in its own record, so editing the project never overwrites it. Save .md gives a printable prep sheet.
- **Sync and backups:** projects sync and back up along with everything else. A device running an older version that receives research data it can't read keeps that data for later and asks you to reload; it never deletes it.

#### Protocols
- **Master PROSPERO template:** about 36 fields across 4 groups, each with a short hint on what to write. The template itself is read-only.
- **New protocol from template** creates a copy with a unique ID (`PRS-YYYY-NNN`) and a name you choose.
- **Protocol list** shows each protocol's ID, title, last-edited time and % of fields completed. You can open, duplicate, rename or delete protocols (delete asks for confirmation).
- **Saving:** the editor autosaves as you type. There is also a manual **Save** button with a status label, and Ctrl/⌘+S works too.
- **Export:**
  - **Markdown:** downloads a `.md` file.
  - **PDF:** opens a clean print view; use your browser's "Save as PDF".
- **Tasks & milestones:** each protocol has its own list, with due dates and overdue highlighting.

## Project structure

```
src/
  db/          types.ts (data models), db.ts (Dexie schema), seed.ts (seed syllabus & lists), backup.ts
  lib/         sm2.ts, queue.ts (daily review queue), prospero.ts, protocols.ts, anthropic.ts, pdf.ts (pdf.js reader),
               anki/ (apkg importer, template/cloze renderer), settings.ts, utils.ts
  components/  Layout, UI kit (ui.tsx), RichTextEditor, Toast
  pages/       Dashboard, Settings, study/*, club/*, research/*
```

Stack: React 18, Vite, TypeScript, Tailwind CSS, Dexie (IndexedDB), React Router. Libraries are loaded only when needed: pdf.js (PDFs), sql.js + fflate + fzstd (Anki import), and the Anthropic SDK.
