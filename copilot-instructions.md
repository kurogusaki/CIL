# Project Brief: Career Showcase Assistant (Version 1: CV + LinkedIn)

> Paste into Claude Code as the first message, or save as `CLAUDE.md` in the project root. It holds the full context, decisions already made, and the build plan. Internship search and applying are **Version 2** and are only sketched so the architecture leaves room for them.

---

## 1. Who I am and what I want

I'm Yahia, a Computer Science and Engineering student at the German University in Cairo (expected graduation summer 2028, concentrations Software Engineering and Cyber Security). I'm looking for internships in **Software Engineering and Cybersecurity** mainly (other CSEN-related roles welcome), in **Egypt, the UAE (Abu Dhabi / Al Ain) or remote**.

The tiresome parts are keeping my CV current and writing LinkedIn posts each time I finish a project. I want a **web app** that does the preparation work whenever I finalize a project, while I stay in control of everything that goes out under my name. It should be a joy to use.

## 2. Scope

**Version 1 (build now):**
1. Keep a base CV. When I finalize a project, decide whether it deserves a place on the CV over an existing project, and rewrite the entry.
2. Draft a LinkedIn post for each finalized project, with a checklist of screenshots or demo video to attach.

**Version 2 (later, do not build yet):**
3. Find matching internships, prepare tailored CV and cover letter per posting, fill application forms in a visible browser (I always press submit myself), track every application, and match incoming Gmail replies to applications.

## 3. Decisions already made

- **A web page (local web app) running on my Windows laptop** (ASUS TUF A15, usually on during the day, sometimes off while travelling). Scheduled or background work must tolerate missed runs and catch up on start.
- **Stack (matches my skills: JavaScript, ExpressJS):** Node.js 20+, Express, React (Vite), Mongoose. Real-time pipeline progress via Server-Sent Events.
- **Database: MongoDB, for anything that needs storing.** Default to a **local MongoDB Community Server** (free, private, works offline). MongoDB Atlas's free tier is an optional alternative, but check its current limits and terms first, and prefer local because my project data is private.
- **Adding a project: I paste a GitHub repo link** and mark it finalized.
- **Human-in-the-loop everywhere:** nothing is swapped on my CV, published, or submitted without my explicit approval.
- **Never fabricate.** CV and post content may only use facts from the repo, my notes, and answers I give in the dashboard.
- LinkedIn publishing goes through a swappable adapter (Typefully or Metricool), connected at the very end. Drafting comes first; publishing is dry-run by default.
- Version 2 applying: the bot fills forms in a visible browser and shows a review screen; **I always press submit**. Logins, captchas and low-confidence questions stay manual. No mass-submission, no captcha bypass.
- Version 2 tracking: Gmail (read-only first), matched by company name or sender domain.
- Server binds to **127.0.0.1 only**. Secrets never reach the frontend.

## 3b. LLM choice: free to run

I don't want to pay for anything. Design the LLM layer so the provider is a config setting, not hard-coded:

- Use an **OpenAI-compatible client interface** so providers swap by changing base URL, key and model name.
- **Provider I will use first: an OpenAI API key a friend gave me.** Make OpenAI the default in `config`. Pick a small, inexpensive model that is good enough for rewriting and drafting, and check current model names and pricing instead of assuming. Keep free-tier providers (Google AI Studio / Gemini, Groq) as fallbacks, and an Anthropic adapter as another optional provider, off by default. Check current free limits and terms before relying on any of them.
- **Optional local mode** with Ollama. Check my laptop's GPU and RAM before recommending a model size.
- **Key safety:** keys live only in `.env` (git-ignored). Never hard-code, log, print, show in the UI, or commit them. Add an app-level request/spend guard (a counter that stops and warns me) because the key belongs to my friend. Remind me to ask my friend to set a spending cap on the key.
- **Privacy:** most of my repos are private and some providers may use prompts to improve products. **Never send full source code to a cloud provider.** Send only README, file tree, languages, commit messages and my own contribution answers, and show me an exact preview of what will be sent before each call.
- **Quality:** weaker models can hallucinate, so the fact-check step is mandatory and I approve every output.
- Handle HTTP 429 with backoff and a friendly message in the UI.

## 4. My material

- **CV:** currently a PDF (`YahiaAmrCV.pdf`). I will most likely find the LaTeX source and place it in `data/base_cv/`. Use LaTeX as the master if so; otherwise build a clean master from the PDF content and confirm it with me. Check how to compile on Windows (MiKTeX or Tectonic); if painful, fall back to an HTML-template-to-PDF route.
- **Current CV projects** (extracted from the CV):
  1. Operating System Process Scheduler Simulator (Java): RR, HRRN, MLFQ scheduling, PCBs and queues, memory management, mutex synchronization, interactive GUI.
  2. Software Engineering Student Platform (web development): 5-member Agile team, TA as client, frontend for a platform connecting students, instructors and employers (portfolios, internship postings).
  3. Smart Desk System (VHDL, FPGA): light and proximity sensors, automatic brightness, occupancy tracking, drawer control with manual override.
  4. Jackaroo Game (Java, SceneBuilder, CSS): team of 4, OOP game logic, GUI, GitHub workflow.
- **Other projects (candidates to add later):** 5-6 personal projects (mostly websites) and 10+ uni projects (games, end-to-end websites, an operating system, a Tomasulo simulator, and more). Most repos are private; some may become public when finished.
- **Gap to flag:** none of the 4 current projects shows Cybersecurity, one of my two main targets. The system should point this out and prioritize any security-related project (authentication, encryption, vulnerability work) when I add candidates.
- Many uni projects were team projects, and a repo doesn't show what *I* did, so the app must ask for my personal contribution before generating anything.
- CV context: Java, Python, C/C++, SQL, JavaScript, HTML, CSS, ExpressJS, Git, FPGA/VHDL; Arabic native, English fluent, German B1.

## 5. Functional requirements (Version 1)

### 5.1 Projects
- Paste a GitHub repo URL. Public works with no token; private needs a **read-only GitHub token** (in `.env`).
- Read README, languages, file tree, commit history, screenshots in the repo.
- Contribution form: my role, team or solo, what I personally built, results or metrics (optional), extra screenshots or demo video (optional), tags (web, OS, security, hardware...).
- "Finalize" starts the pipeline.

### 5.2 CV engine
- Score each finalized project's fit against my target roles and compare it with projects currently on the CV.
- If a swap is better, propose it: which out, which in, and a plain-language reason. **I approve before anything changes.**
- Rewrite the entry as concise, accomplishment-focused bullets using only real material.
- "No invented facts" check: every claim must trace to source material; unsupported claims are highlighted.
- Export PDF; keep every version with a diff.
- Switchable emphasis: a Software Engineering CV vs a Cybersecurity CV.

### 5.3 LinkedIn post generator
- Draft with a natural, specific, first-person voice: hook, what I built, a challenge, what I learned, closing line, a few relevant hashtags.
- **English only. Minimal emojis (zero is fine, never more than one). Humanized**: no corporate buzzwords, no "thrilled to announce", no hashtag spam, and vary the structure between posts.
- Media checklist (which screenshots or video to attach).
- Drafts go to the review queue. Publishing via adapter comes last.

### 5.4 Review queue
- Home screen. Cards for CV swap proposals and LinkedIn drafts with Approve, Edit, Reject.

## 6. UI theme and UX spec

### 6.1 Theme: Anthropomorphic
Anthropomorphic design gives human traits to non-human forms (objects, animals, UI elements). It adds playfulness and relatability, helping users connect emotionally. Often used in mascots, illustrations and storytelling interfaces.

- **Core elements:** expressive eyes, limbs on objects, character-based icons, rounded friendly shapes.
- **Mood:** fun, quirky, friendly, approachable, gamified.

**How to apply it here:**
- **The mascot is a parrot named Pip.** Pip is a small, round, colorful parrot with big expressive eyes, a curved friendly beak, and wings that act as little arms and hands (pointing, waving, holding a magnifying glass, giving a thumbs-up feather). Pip's crest feathers and posture show mood. Expressions follow app state:
  - **Perched and dozing** when idle.
  - **Head tilt with a magnifying glass** while reading a repo.
  - **Thinking, tapping a wing on its beak** while the LLM works (with a subtle speech bubble showing real progress text).
  - **Wings spread, celebrating** after I approve something.
  - **Ruffled feathers, one wing raised** when the fact checker flags a problem.
  - **Droopy crest, apologetic** on errors, always with a clear fix.
- **Parrot-based UX idea: "Pip repeats back."** Parrots repeat what they hear, so before generating anything Pip summarizes in one or two friendly sentences what it understood ("You built the scheduler simulator with a team of 4 and wrote the MLFQ part, right?"), and I can correct it. This doubles as a guard against wrong assumptions and invented facts.
- Parrot-flavored microcopy, used lightly and never at the cost of clarity ("Pip found 3 feathers worth adding to your CV").
- **Character-based icons:** each nav item and project card gets a small parrot-themed face or feather icon. Project cards show a fit-score "mood" (a happy to neutral face) with the numeric score next to it.
- **Rounded, friendly shapes:** large border radii, soft shadows, blob-like decorative shapes, chunky buttons with little hand or arm accents on hover. Buttons may "look" toward the cursor.
- **Friendly microcopy:** short, warm, first-person messages from the mascot ("I read your repo. Tell me what *you* built?"). Keep it playful but never childish or cluttered.
- **Palette and type:** warm, soft, high-contrast palette with 2 to 3 accent colors, a rounded friendly typeface for headings and a clean readable one for body text. Provide light and dark modes.
- **Use the character as decoration and feedback, never as the only carrier of information.** Every state must also be communicated with text.

### 6.2 UX enhancements (do as many as possible, well)
**Flow and guidance**
- First-run onboarding wizard (3 to 5 steps): upload or paste CV, confirm target roles and locations, set post tone, connect GitHub token, add API key by pasting into a setup screen that writes `.env` locally (or guides me to do so), and finish with a sample run on one of my projects.
- A guided "Finalize" stepper: Link repo, Review what I found, My contribution, Choose what to generate, Review results. Each step autosaves and can be resumed.
- Empty states with the mascot and one clear next action. No dead ends.
- Command palette (Ctrl+K) and keyboard shortcuts for approve, reject, next card, and switching screens.

**Clarity and trust**
- **Side-by-side CV diff** with additions and removals highlighted, a live PDF preview, and a one-click toggle between the old and new version.
- **Fit score explained**: show the reasons as a short checklist (matching skills, relevance to Software Engineering vs Cybersecurity, recency, impact), not just a number.
- **"What will be sent to the AI" preview panel** before every LLM call, with the ability to remove items.
- **Fact-check view**: each generated bullet shows its source (README line, commit, my answer); unsupported claims are flagged and I can fix or remove them.
- **LinkedIn post preview** styled like a real post, with character count, "see more" cut-off preview, copy button, media checklist ticks.
- Regenerate with a feedback box ("shorter", "less formal", "mention the team"), a tone control, and version history of drafts.

**Speed and safety**
- Streaming and progress through SSE, skeleton loaders, optimistic UI updates, no blank screens.
- **Undo** (toast with Undo for 10 seconds) for approve, reject, delete and swap; confirmation dialogs only for irreversible actions.
- Autosave for every form and draft, and warning before leaving with unsaved edits.
- Friendly, specific error messages with a suggested fix (rate limit hit, token invalid, GitHub repo not found, LaTeX not installed).
- A small usage meter for the LLM request guard.

**Accessibility and polish**
- WCAG AA contrast, full keyboard navigation, visible focus states, ARIA labels, `aria-live` regions for toasts and progress.
- Respect `prefers-reduced-motion` (mascot becomes static, poses only).
- Responsive layout (usable on my tablet), light and dark mode, consistent spacing and sizes.
- Search, filter and sort on projects and CV versions; tags as colorful rounded chips.
- Pip's animations should be lightweight (SVG or CSS or Lottie), no heavy assets, and each animation under about 1.5 seconds so it never slows me down.

### 6.3 Screens (Version 1)
- **Review Queue (home):** pending CV swaps and LinkedIn drafts as character cards.
- **Projects:** list with fit-score faces, "Add project" (paste GitHub link), status per project.
- **Project detail / Finalize stepper.**
- **CV:** current preview, version history, diffs, emphasis switch (SE vs Cybersecurity), download PDF.
- **Posts:** drafts, history, publish adapter status (disabled until connected).
- **Settings:** target roles, locations, post tone, LLM provider and usage meter, GitHub token status, theme and mascot name.

(Version 2 adds an **Applications** screen with company, role, date, CV version sent, status, and email badges.)

## 7. Recommended architecture

```
career-assistant/
├── CLAUDE.md                  # this brief
├── README.md
├── .env.example               # OPENAI_API_KEY, optional GITHUB_TOKEN, MONGODB_URI (never commit .env)
├── config.yaml                # target roles, locations, tone, active LLM provider and model
├── package.json
├── server/
│   ├── index.js               # Express, binds to 127.0.0.1
│   ├── routes/                # projects, cv, posts, queue, settings, usage
│   ├── models/                # Mongoose schemas (below)
│   ├── services/
│   │   ├── githubReader.js    # repo URL -> structured project summary
│   │   ├── llm/               # provider-agnostic adapter, openai.js, gemini.js, groq.js, anthropic.js, ollama.js
│   │   ├── cvEngine.js        # fit scoring, swap proposal, rewrite, PDF compile
│   │   ├── factCheck.js       # verifies claims against source material
│   │   ├── linkedin.js        # post drafting + publisher adapter interface
│   │   ├── adapters/          # typefully.js, metricool.js (dry-run by default)
│   │   └── usageGuard.js      # request/spend counter
│   ├── prompts/               # fitScore.md, cvRewrite.md, linkedinPost.md, factCheck.md
│   └── events.js              # SSE progress stream
├── client/                    # React + Vite
│   ├── src/
│   │   ├── components/        # Mascot, ProjectCard, DiffView, PostPreview, CommandPalette, Toast...
│   │   ├── pages/             # ReviewQueue, Projects, ProjectDetail, Cv, Posts, Settings, Onboarding
│   │   ├── theme/             # tokens, light/dark, mascot states
│   │   └── assets/mascot/     # SVG parts and animations
├── data/
│   ├── base_cv/               # cv.tex or source
│   ├── cv_versions/           # dated PDFs + sources
│   └── media/                 # screenshots, videos
├── tests/
└── logs/
```

### MongoDB collections
- `projects`: repoUrl, name, summary (README, languages, tree, commit messages), tags, myContribution, isTeam, status (draft, finalized), createdAt.
- `cvVersions`: label, emphasis (SE or Cyber), projectIds, sourcePath, pdfPath, diffFromPrevious, createdAt.
- `proposals`: type (cvSwap), projectInId, projectOutId, fitScore, reasons[], status (pending, approved, rejected), createdAt.
- `postDrafts`: projectId, text, mediaChecklist[], tone, versions[], status (draft, approved, published, rejected).
- `settings`: targetRoles, locations, tone, provider, model, theme, mascotName.
- `llmUsage`: date, provider, model, requests, tokens (for the guard and the meter).
- Version 2 adds `applications` and `emailEvents`.
- Add sensible indexes and never store secrets in the database.

### Data flow (Version 1)
```
paste GitHub link -> read repo -> contribution form -> Finalize
        |
        |-> cvEngine: fit score -> swap proposal -> factCheck -> [I approve] -> new CV PDF
        |
        '-> linkedin: draft + media checklist -> [I approve] -> (later) publisher adapter
```

## 8. Build order (one phase at a time, test before moving on)

1. **Scaffold:** repo structure, `.env` handling, Express and React running on Windows, MongoDB connection (help me install MongoDB Community locally), LLM adapter with a test call, usage guard.
2. **Design system:** theme tokens, light/dark, the Mascot component with its states, base components, empty and loading and error states. Show me before building features.
3. **Projects:** GitHub reader, add-project flow, contribution form, Finalize stepper with SSE progress.
4. **CV engine:** master CV, PDF compile, fit scoring, swap proposals, rewrite, fact check, versions and diffs, side-by-side view.
5. **LinkedIn drafts** with post preview and regenerate-with-feedback.
6. **Review queue** actions with undo, keyboard shortcuts, command palette.
7. **Onboarding wizard and settings.**
8. **Publisher adapter** (dry-run, then connect at the end).
9. **Polish:** accessibility pass, responsive pass, error messages, README, start-up shortcut.

## 9. Rules for the AI building this

- Ask before assuming anything listed in Section 10.
- Must run on **Windows**; avoid Linux-only tooling or tell me clearly.
- Small, documented dependencies. Add tests for the fact checker, fit scoring and the usage guard.
- Secrets only in `.env`; read-only GitHub token; server on 127.0.0.1 only.
- Dry-run by default; every outbound action logged; nothing published or changed without my approval.
- Mascot and theme must never reduce clarity: text always carries the information, animations respect reduced motion.
- After each phase, explain what was built and how I test it, then wait for me.

## 10. Still open (ask me)

- Mascot is decided: a parrot named Pip. Ask me only about color palette preferences for Pip and the app.
- LaTeX source of my CV: I will look for it.
- Which of my other projects touch security (to fill the Cybersecurity gap).
- Local MongoDB install vs Atlas free tier (default: local).
- Whether my laptop can run a local model (optional).

## 11. Definition of done for Version 1

- I paste a repo link, answer the short contribution form, and click Finalize.
- I get a proposed CV swap with reasons, a side-by-side diff, an updated CV PDF after I approve, and a LinkedIn draft with a media checklist.
- Every CV version is saved with a diff, and data lives in MongoDB.
- The UI follows the Anthropomorphic theme, is keyboard accessible, supports light and dark mode, and feels fast and friendly.
- Nothing changes or publishes without my approval.

---

**First task for you (the AI):** read this brief, ask me the open questions in Section 10, then propose the exact plan for Phase 1 and Phase 2 (including Pip the parrot's design direction and a first sketch of its states) before writing any code.
