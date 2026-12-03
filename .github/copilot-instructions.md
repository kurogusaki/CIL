# Project Brief: Career Showcase Assistant (Version 1: CV + LinkedIn)

> Paste into Claude Code as the first message, or save as `CLAUDE.md` in the project root. It holds the full context, decisions already made, and the build plan. Internship search and applying are **Version 2** and are only sketched here so the architecture leaves room for them.

---

## 1. Who I am and what I want

I'm Yahia, a CSEN (computer science and engineering) student at university, looking for internships in **Software Engineering and Cybersecurity** mainly (other CSEN-related roles are welcome), in **Egypt, the UAE (Abu Dhabi / Al Ain) or remote**.

The tiresome parts are keeping my CV current and writing LinkedIn posts every time I finish a project. I want a local tool that does the preparation work whenever I finalize a project, while I stay in control of everything that goes out under my name.

## 2. Scope

**Version 1 (build this now):**
1. Keep a base CV and, when I finalize a new project, decide whether it deserves a place on the CV over an existing project, then rewrite the entry.
2. Draft a LinkedIn post for each finalized project, with a list of screenshots or demo video to attach.

**Version 2 (later, do not build yet):**
3. Find matching internships, prepare tailored CV and cover letter per posting, fill application forms in a visible browser, track every application, and match incoming Gmail replies to applications.

## 3. Decisions already made

- Standalone project on **my Windows laptop** (ASUS TUF A15, usually on during the day, sometimes off while travelling). It calls an **LLM provider through a swappable adapter** for the language and judgment tasks. **Everything must be free to run (no paid API, no credit card).** See the LLM section below. Scheduled work must tolerate missed runs and catch up on start.
- **Interface: a local browser dashboard** (runs on localhost).
- **Adding a project: I paste a GitHub repo link** into the dashboard and mark it finalized.
- **Human-in-the-loop everywhere:** nothing is swapped on my CV, published, or submitted without my explicit approval.
- **Never fabricate.** CV and post content may only use facts from the repo, my notes, and answers I give in the dashboard.
- Version 2 applying: the bot fills in forms in a visible browser and shows me a review screen with everything it entered; **I always press submit myself**. Logins, captchas and low-confidence questions stay manual. No mass-submission, no captcha bypass.
- Version 2 tracking: Gmail (read-only access first) matched to a tracker by company name or sender domain.
- LinkedIn publishing goes through a swappable adapter (Typefully or Metricool), because LinkedIn's official API requires an approved developer app. Drafting comes first, publishing later, dry-run by default.

## 3b. LLM choice: must be free

I do not want to pay for anything. Design `llm.py` so the provider is a config setting, not hard-coded:

- Use an **OpenAI-compatible client interface** so providers can be swapped by changing the base URL, key and model name.
- **Default to a free cloud tier** with no credit card: Google AI Studio (Gemini) or Groq are the first candidates. Check the provider's *current* free limits and terms before choosing, because they change often. Support a second provider as automatic fallback when the first is rate-limited.
- **Provider I will actually use first: an OpenAI API key a friend gave me.** Make OpenAI the default provider in `config.yaml` (it fits the OpenAI-compatible interface directly). Pick a small, inexpensive model that is good enough for rewriting and drafting, and check current model names and pricing instead of assuming. Keep the free-tier providers (Gemini, Groq) as fallbacks, and keep an Anthropic adapter as another optional provider, off by default.
- **Key safety:** the key lives only in `.env` (git-ignored). Never hard-code it, log it, print it, show it in the dashboard, or commit it. Add a monthly request or spend guard in the app (a simple counter that stops and warns me), because the key belongs to my friend and I must not run up their bill. Tell me to ask my friend to set a spending cap on the key in their OpenAI account.
- **Privacy still applies** with this key: send only README, file tree, languages, commit messages and my contribution answers, never full private source code, and show me a preview of what is sent.
- **Optional local mode** with Ollama (runs on my Windows laptop, fully free and private). Check my laptop's GPU and RAM before recommending a model size; if it is too slow, skip it.
- Expected usage is tiny (a handful of requests each time I finalize a project), so free rate limits are fine. Handle HTTP 429 responses with backoff and a clear message in the dashboard.
- **Privacy rule:** some free tiers may use prompts to improve their products. Most of my repos are private, so **never send full source code to a free cloud provider**. Send only the README, file tree, languages, commit messages, and my own contribution answers, and let me preview exactly what will be sent. If I want deeper analysis of private code, use local mode.
- **Quality rule:** free models can be weaker at rewriting and can hallucinate, so the fact-check step in `fact_check.py` is mandatory, and I approve every output.

## 4. My material

- **CV:** currently a PDF. I may be able to find the LaTeX source; if I do, the system should use LaTeX as the master format and compile to PDF. If not, build a clean LaTeX (or Markdown) master from the PDF content and confirm it with me.
- **Projects:** about 5-6 personal projects (mostly websites) and 10+ university projects (games, end-to-end websites, an operating system, a Tomasulo simulator, and others). The CV currently shows only 4 (see below), so choosing the best ones for the target roles matters.
- **Current CV projects** (extracted from my CV PDF, `YahiaAmrCV.pdf`):
  1. Operating System Process Scheduler Simulator (Java): RR, HRRN, MLFQ scheduling, PCBs and queues, memory management, mutex synchronization, interactive GUI.
  2. Software Engineering Student Platform (web development): 5-member Agile team, TA as client, frontend for a platform connecting students, instructors and employers (portfolios, internship postings).
  3. Smart Desk System (VHDL, FPGA): light and proximity sensors, automatic brightness, occupancy tracking, drawer control with manual override.
  4. Jackaroo Game (Java, SceneBuilder, CSS): team of 4, OOP game logic, GUI, GitHub workflow.
- **Gap to flag:** none of the 4 current projects shows Cybersecurity, which is one of my two main targets. The system should point this out and prioritize any security-related project (for example anything with authentication, encryption, or vulnerability work) when I add candidates.
- **Not on the CV yet but available as candidates:** my personal websites, the Tomasulo simulator, and other uni projects.
- Education context from the CV: GUC, B.Eng. in Computer Science and Engineering, expected summer 2028, concentrations Software Engineering and Cyber Security. Skills: Java, Python, C/C++, SQL, JavaScript, HTML, CSS, ExpressJS, Git, FPGA/VHDL. Languages: Arabic, English, German B1.
- Many uni projects were team projects. A repo does not show what *I* did, so the dashboard must ask me for my personal contribution before generating anything.

## 5. Requirements (Version 1)

### 5.1 Projects screen
- Paste a GitHub repo URL. Most of my repos are private, so a read-only GitHub token must be supported from the start; public repos work with no token.
- The system reads README, languages, structure, commit history, and any screenshots in the repo.
- A short form asks for: my role and contribution, team or solo, results or metrics (optional), extra screenshots or demo video (optional), and tags such as web, OS, security, architecture.
- A "Mark as finalized" button triggers the pipeline.

### 5.2 CV engine
- Score each finalized project's fit against my target roles (Software Engineering, Cybersecurity, other CSEN) and compare it with the projects currently on the CV.
- If a swap is better, propose it: which project out, which in, and a short reason. **I approve before anything changes.**
- Rewrite the entry as concise, accomplishment-focused bullets using only real material.
- Run a "no invented facts" check: every claim in the output must trace back to the source material.
- Export a PDF, keep every version (dated, with a diff of what changed).
- Make the target-role emphasis switchable (e.g., a Software Engineering version vs a Cybersecurity version of the CV).

### 5.3 LinkedIn post generator
- Draft: hook, what I built, a challenge, what I learned, closing line, a few relevant hashtags. Tone set in `config.yaml` (default: natural, personal and specific; English only; minimal emojis; no corporate fluff).
- Include a media checklist (which screenshots or video to attach).
- Drafts go to the review queue; I edit, approve or reject. Publishing via adapter comes after the drafts work well.

### 5.4 Review queue
- Home screen of the dashboard. Cards for CV swap proposals and LinkedIn drafts, each with Approve, Edit, Reject.

## 6. Dashboard screens (Version 1)

- **Review Queue:** pending CV swaps and LinkedIn drafts.
- **Projects:** add by GitHub link, contribution form, finalize button, status per project.
- **CV:** current CV preview, version history, diffs, role-emphasis switch.
- **Settings:** target roles, locations, post tone, API key location, connected posting tool.

(Version 2 adds an **Applications** screen: company, role, date, CV version sent, status, and email badges.)

## 7. Recommended architecture

```
career-assistant/
├── CLAUDE.md                  # this brief
├── README.md
├── config.yaml                # target roles, locations, tone, paths, active LLM provider and model
├── .env.example               # free-tier LLM key(s), optional GITHUB_TOKEN (never commit .env)
├── requirements.txt
├── data/
│   ├── base_cv/               # master CV source (cv.tex or cv.md)
│   ├── projects/<slug>/       # fetched repo info, my contribution answers, media
│   ├── cv_versions/           # dated PDFs + sources + diffs
│   ├── linkedin_drafts/
│   └── app.db                 # SQLite: projects, proposals, drafts, versions
├── src/
│   ├── main.py                # starts the local server
│   ├── web/                   # dashboard (routes, templates or small frontend)
│   ├── github_reader.py       # repo URL -> structured project summary
│   ├── llm.py                 # LLM adapter: provider-agnostic, OpenAI-compatible, retries, JSON output, rate-limit handling, logging
│   ├── cv_engine.py           # fit scoring, swap proposal, rewrite, LaTeX compile
│   ├── fact_check.py          # verifies claims against source material
│   ├── linkedin.py            # post drafting + publisher adapter interface
│   ├── adapters/              # typefully.py, metricool.py
│   ├── review_queue.py
│   └── db.py
├── prompts/                   # fit_score.md, cv_rewrite.md, linkedin_post.md
├── tests/
└── logs/
```

Version 2 would add `tracker.py`, `email_watcher.py`, `discovery.py`, and `apply_assist.py` (browser automation with a review screen), so keep modules decoupled.

### Data flow (Version 1)

```
paste GitHub link -> read repo -> I fill contribution form -> Finalize
        |
        |-> cv_engine: fit score -> swap proposal -> fact check -> [I approve] -> new CV PDF
        |
        '-> linkedin: draft + media checklist -> [I approve] -> (later) publisher adapter
```

## 8. Build order

1. **Scaffold:** structure, config, `.env`, LLM adapter with a test call against a free provider, SQLite, empty dashboard that runs on Windows.
2. **GitHub reader + Projects screen:** link a repo, show the parsed summary, contribution form.
3. **CV engine:** master CV in LaTeX or Markdown, compile to PDF (check LaTeX tooling on Windows, or use a simpler PDF route if installing LaTeX is painful), fit scoring, swap proposals, rewrite, fact check, versioning.
4. **LinkedIn drafts** into the review queue.
5. **Review queue** actions (approve, edit, reject) wired to CV and post outputs.
6. **Publisher adapter** with dry-run (one tool first).
7. **Polish:** logging, error handling, README, a start-up shortcut.

## 9. Rules for the AI building this

- Ask before assuming anything listed in Section 10.
- Python 3.11+, SQLite, small and documented dependencies. Must run on **Windows**; avoid Linux-only tooling or tell me clearly.
- Secrets in `.env` only, never committed, least-privilege tokens (read-only GitHub).
- Dry-run by default; every outbound action logged; nothing published or changed without my approval.
- Add tests for the fact checker and the fit scoring.
- After each phase, explain briefly what was built and how I test it, then wait for me.

## 10. Answers already given, and what is still open

**Answered:**
- **Repos:** most are private. Support private repos from the start via a read-only GitHub token (stored in `.env`). I may also make repos public once a project is done, so public links must work with no token.
- **CV source:** I will most likely find the LaTeX file and place it in `data/base_cv/`. Use LaTeX as the master if so.
- **Core projects:** extracted from my CV (the 4 listed in Section 4). Other personal and uni projects are added later through the dashboard as candidates.
- **Cost:** must be completely free (see Section 3b).
- **LinkedIn tool:** I will connect it at the very end. Build and test drafts first. The publisher adapter must work in dry-run mode with no account connected.
- **Post style:** English only. Use as few emojis as possible (zero is fine, never more than one). Write like a real student sharing something they built: natural, specific, first person, no corporate buzzwords, no "thrilled to announce", no hashtag spam. Vary the structure between posts so they don't all read alike.

**Still open (ask me when relevant):**
- Which free LLM provider to start with (help me create a free key during Phase 1), and whether my laptop can run a local model.
- Which of my other projects touch security, to fill the Cybersecurity gap on the CV.

## 11. Definition of done for Version 1

- I paste a repo link, answer the short contribution form, and click Finalize.
- I get a proposed CV swap with reasoning, an updated CV PDF after I approve, and a LinkedIn draft with a media checklist.
- Every CV version is saved with a diff.
- Nothing changes or publishes without my approval.

---

**First task for you (the AI):** read this brief, ask me the open questions in Section 10, then propose the exact plan for Phase 1 and Phase 2 before writing any code.
