# ClearPath Financial · Marketing Compliance

A portal where marketers submit materials (media, copy, notes) and the
compliance team reviews them. Next.js (App Router) for the UI and API,
Postgres for data, Cloudflare R2 for uploaded files.

## Setup

1. Install dependencies: `npm install`
2. Create your env file: `cp .env.example .env.local`, then set
   `SESSION_SECRET` (`openssl rand -base64 32`) and the `R2_*` values.
3. Start Postgres (Docker, host port 5433): `npm run db:up`
4. Create the tables: `npm run db:migrate`
5. Create the two development users: `npm run db:seed`
6. Run the app: `npm run dev`

The seeded users are two marketers, `marketer@example.com` (Morgan Lee) and
`marketer2@example.com` (Priya Shah), and two compliance reviewers,
`compliance@example.com` (Casey Patel) and `compliance2@example.com` (Jordan
Kim). Their password is `SEED_USER_PASSWORD` from `.env.local`.

### Demo data

```bash
npm run db:seed:demo
```

Adds about thirty pieces of marketing material for presenting the app:
every product and channel (including five affiliate partners), every status,
version chains that were rejected and resubmitted (one twice), requests in
review with each reviewer (some with draft notes), drafts, notifications,
automated review results, and generated banner images in R2. Timestamps are
spread over the last six weeks, relative to when you run it.

Re-running replaces the previous demo data and leaves anything else alone.
The automated review results in the demo data are written by hand to show
the range of outcomes; they were not produced by the model. Banner images
need the `R2_*` settings; without them the rest is still seeded.

### Cloudflare R2

Create a **private** bucket and an API token with Object Read & Write on that
bucket only. Browsers upload straight to R2, so the bucket also needs a CORS
policy that allows `PUT` from the app's origin:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

Until the `R2_*` values are set, everything works except attaching and
opening files.

## Data model

| Table | What it holds |
| --- | --- |
| `users` | Email, name, password hash, role |
| `products` | A product compliance offers guidance for: name, description, archived date |
| `review_assets` | A piece of marketing material: title, product, channel (and affiliate name), launch date, who created it |
| `review_requests` | One submission of an asset for review: version number, copy, notes, status, reviewer, decision |
| `review_files` | A file uploaded to R2 and attached to one review request |
| `guidelines` | A piece of guidance compliance has written for one product |
| `templates` | Pre-written copy compliance provides for one product |
| `ai_checks` | The result of an AI pre-check: verdict, summary, issues, and the request it was submitted with |
| `notifications` | A message for one user: heading, text, time, status (`open`, `acknowledged`, `deleted`), and the request it is about |

An asset belongs to the marketer who created it, and only they can resubmit
it. An asset has many review requests. The first submission is version 1; each
time a request is rejected, the marketer can revise it and submit the next
version. An asset can have only one request awaiting a decision at a time.

## How it fits together

| Area | Where |
| --- | --- |
| Schema and migrations | `src/db/schema.ts`, `drizzle/` |
| Session cookie (signed JWT, httpOnly) | `src/lib/session.ts`, `src/lib/session-token.ts` |
| Who is signed in, role checks | `src/lib/auth.ts` |
| Redirect for signed-out visitors | `src/proxy.ts` |
| Review queries | `src/lib/reviews.ts` |
| R2 presigned URLs | `src/lib/r2.ts` |
| Upload rules (types, size, count) | `src/lib/uploads.ts` |

### Roles

- **marketer**: creates requests and sees only their own, including the
  decision and notes once compliance has reviewed one. Another marketer's
  requests do not appear in their lists or search and return "not found".
- **compliance**: sees every request, can claim, approve, and reject, and
  writes the guidelines and templates.

### Review workflow

`draft` → `pending` → `in_review` → `approved` or `rejected`

- A marketer can **save a request as a draft** instead of submitting it, from
  the new request form or when revising a rejected one. A draft is visible
  only to the marketer who wrote it: it is left out of the shared lists and
  search, and its page and API return "not found" to everyone else,
  including reviewers. Drafts can be incomplete.
- The author can edit a draft as often as they like, then submit it, which
  makes it `pending`.
- Until a reviewer claims it, the author can **return a pending request to
  draft**, which hides it from reviewers again.

- A compliance reviewer **claims** a pending request, which moves it to
  `in_review` and records them as the reviewer.
- While it is claimed, everyone can still read it, but only the claimer can
  approve or reject it. Nobody else can claim it.
- The claimer can **release** the claim, returning it to `pending`.
- Another reviewer can **take over** a claim, after confirming, for when the
  claimer is away and the request would otherwise sit stuck. The claimer is
  notified and their unsent draft notes are discarded. It only succeeds if
  the person the reviewer saw holding the claim still holds it.
- Rejecting requires notes; approving accepts them optionally.
- **Approve with edits** approves on condition that the marketer makes the
  edits listed in the notes (required) before publishing, instead of
  rejecting for a small fix and reviewing another version. It is still an
  approval (`status` is `approved`, with `with_required_edits` set): it shows
  as "Approved with edits", the notes appear as "Required edits before
  publishing", the marketer is notified, and nothing comes back for review.
- While reviewing, the claimer can **save their notes as a draft** and come
  back to them. Draft notes are visible only to that reviewer, and are
  cleared when they decide or release the claim.
- After a rejection, a marketer can **revise and resubmit**. That creates the
  next version as a new pending request for the same asset. The title and
  product stay the same; copy, notes and files can change, and files
  from the rejected version are kept unless removed.
- Every request page shows the asset's version history, with each earlier
  decision and its notes, to both roles.
- From version 2 on, a request page also shows "What changed since version
  N": a one-line summary ("Copy edited: 30 words added, 7 removed · 1 file
  updated") that opens with "Show changes" to the earlier version's decision
  notes, the copy with removed text struck through in red and added text
  in green (whole words, so "5.99%" is never split), and each file marked
  added, updated (a new file under the same name), removed or unchanged. It compares with the previous version by default; `?compare=<id>`
  picks another earlier one (`src/lib/version-diff.ts`).

Each step is one `UPDATE` guarded by the state it depends on
(`src/lib/reviews.ts`), so two reviewers clicking at the same moment cannot
both succeed.

Every API route checks the session and role on the server; the UI only hides
what a role cannot use.

### AI pre-check

When a marketer submits (a new request, a resubmission, or a draft), Claude
Haiku 5.5 reads the copy and the uploaded images and PDFs and predicts
whether a compliance reviewer is likely to pass it. What it looks for comes
from its prompt plus the product's guidelines, and it adjusts for the channel
(for example, affiliate material must disclose the paid relationship and name
ClearPath as the lender).

- **Likely to pass:** the request is submitted straight away.
- **Unlikely to pass:** the request is held back and the form shows the
  feedback: a summary, and for each issue the wording at fault, why it is a
  problem, and a suggested fix. The marketer can edit and submit again, which
  runs a fresh check, or submit anyway.
- The result is saved and shown to the reviewer on the request page,
  including whether the marketer submitted despite an "unlikely" verdict.

It is advisory only: it decides whether the marketer sees a warning, never
the outcome. If the check cannot run (no key, an outage, a refusal) the
submission goes ahead and the request simply has no AI result. Video files
are not checked. A result is attached to a request only if the submitted
content is exactly what was checked: product, channel and affiliate, copy,
notes and the stored files. Each time a request is sent, any result from an
earlier send (before it was taken back to draft) is detached first.

The prompt and model call are in `src/lib/ai-check.ts`. It needs
`ANTHROPIC_PLATFORM_API_KEY` in `.env.local`; copy and attachments are sent
to Anthropic's API for each check.

### Notifications

When a reviewer approves or rejects a request, the marketer who submitted it
gets a notification, saved in the same transaction as the decision. When a
marketer sends the next version of a rejected request (directly, or by
submitting a saved draft of it), the reviewer who rejected the previous
version is told it is ready for review. Saving a draft does not notify.

- A **bell** in the header shows a red dot while the user has unread
  notifications. Clicking it opens a panel listing them, newest first.
- **Open** (unread) notifications also show at the top of every page the
  next time that user loads one.
- **Dismiss** at the top of the page, or **Mark read** in the bell panel,
  marks one `acknowledged`: it leaves the top of the page and loses its red
  dot, but stays in the panel.
- **Delete** in the panel marks it `deleted`: the row is kept but never shown
  again.

A user can only see and change their own notifications.

### Channels

Every request records where the material will be published: email, social
media, display or banner ads, search ads, affiliate partner, website or
landing page, direct mail, or other. Like the title and product it
belongs to the asset, so it is chosen on the first version and kept on
resubmissions. Reviewers see it in the requests table and on the request
page. Requests created before channels existed are recorded as "Other".

Choosing "Affiliate partner" shows a required field for the partner's name,
which is stored with the asset, shown to reviewers ("Affiliate: …"), and
given to the automated review. Switching to another channel clears it.

### Needed by

Every request asks for the date the material goes live. It belongs to the
asset, carries over when a rejected request is resubmitted, and can be moved
then (or while editing a draft). Sending a request requires a date that has
not passed; a draft may leave it empty. It is stored as a plain calendar
date, so "today" is always the viewer's own.

Reviewers see it as a column ("Overdue by 2 days" in red, "Today" to "In 2
days" in amber, later dates in grey), and on the request page. The Open tab
and "In review by you" list the soonest date first, so the top of the queue
is what to review next. Approved and rejected requests show only the date.
Requests created before this existed show "Not set".

### Products, guidelines and templates

Products are data, not code. Compliance manages them on `/products`: add a
product (name and optional description), rename it, and archive or restore
it. The list shows ten products a page, active first, with a search on name
and description. Each product's page (`/products/<id>`) holds its **guidelines** and
**templates**, which compliance adds, edits and removes there. Launching a new
product line therefore needs no developer: create it, write its guidance and
templates, and marketers can submit for it straight away, with the automated
review following those guidelines.

- **Archiving** hides a product from new requests and from the marketers'
  Guidelines and Templates pages. Existing requests, and drafts already
  saved for it, keep it. Products are never deleted, since requests refer to
  them. Names are unique, ignoring case.
- **Guidelines** are plain-language guidance ("If the material quotes a rate,
  state it as an APR…"). The submission form shows the chosen product's
  guidelines under the copy box, and the AI pre-check is given them as the
  team's own standards, applies them, and names the guideline when it raises
  an issue. They are soft: nothing is matched word for word. Product-specific
  requirements (such as the Equal Housing Lender statement for mortgages)
  live here rather than in the AI prompt.
- **Templates** are pre-written copy with the parts to fill in shown in
  [square brackets]. A marketer clicks **Use template** to open a new request
  with that template's product and wording filled in
  (`/reviews/new?template=<id>`); from there it is an ordinary request.

Marketers read guidelines and templates on `/guidelines` and `/templates`,
grouped by product, ten products a page, with a search on product name and
description (`?q=` and `?page=`; only that page's guidelines or templates are
loaded). Compliance's navigation shows **Products** instead, and
those two pages send compliance there.

`npm run db:seed` creates the three starting products (Credit card, Personal
loan, Mortgage prequalification) if missing, and a starter set of guidelines
and templates when there are none at all.

### Metrics

Compliance has a **Metrics** page (`/metrics`, `src/lib/metrics.ts`):

- **Waiting now:** open requests, how many are unclaimed (linking to the
  filtered queue), how many are past their launch date, and when the oldest
  unclaimed one was submitted.
- **Decisions** over the last 7, 30 (default) or 90 days, or all time:
  median turnaround (submission to decision), median wait to be claimed,
  median review time (claim to decision), decisions approved (and how many
  with required edits) and rejected,
  the share of first versions approved, and the average version number at
  approval (1.0 means everything passed first time).
- **Automated review:** runs per submitted request (every run in the
  period, including re-runs after edits, divided by requests sent in the
  period), and how often its verdict matched the reviewer's decision, split
  by "likely" and "unlikely to pass". The demo seed adds an earlier, since
  fixed run to every third submission so this is not always 1.0.
- **By reviewer** and **by product** tables with the same measures.

Each version of a request counts once, medians use requests decided in the
period, and taking over a claim restarts its review time.

### API

| Route | Who | Purpose |
| --- | --- | --- |
| `POST /api/auth/login` | anyone | Sign in, sets the session cookie |
| `POST /api/auth/logout` | anyone | Clears the session cookie |
| `GET /api/reviews?view=open\|approved\|rejected` | signed in | Requests awaiting a decision, or those with that decision |
| …with `&q=`, `&sort=`, `&dir=asc\|desc` | signed in | Search title, product and submitter; sort by `title`, `product`, `submittedBy`, `neededBy`, `status`, `reviewer` or `date` (Open defaults to `neededBy` ascending; the others to `date` descending); `&unclaimed=1` limits Open to requests nobody has claimed |
| `GET /api/reviews?view=mine` | compliance | Requests the reviewer has claimed and not yet decided |
| `POST /api/reviews` | marketer | Create an asset and its first request (`draft: true` saves it as a draft) |
| `PATCH /api/reviews/[id]` | the author | Save changes to a draft (`submit: true` sends it for review) |
| `POST /api/reviews/[id]/return-to-draft` | the author | Take an unclaimed request back to draft |
| `GET /api/reviews?view=drafts` | marketer | The marketer's own drafts |
| `POST /api/reviews/[id]/resubmit` | marketer | Submit the next version after a rejection (`draft: true` saves it as a draft) |
| `GET /api/reviews/[id]` | signed in | One request with short-lived file links and the asset's version history |
| `POST /api/reviews/[id]/claim` | compliance | Claim a pending request |
| `DELETE /api/reviews/[id]/claim` | the claimer | Release the claim |
| `POST /api/reviews/[id]/take-over` | compliance | Take over another reviewer's claim; body `{ fromReviewerId }` |
| `PUT /api/reviews/[id]/draft-notes` | the claimer | Save unfinished notes without deciding |
| `POST /api/reviews/[id]/decision` | the claimer | `{ decision: "approved" \| "rejected", notes, requiredEdits? }`: approve, approve with required edits (notes required), or reject (notes required) |
| `POST /api/ai-checks` | marketer | Run the AI pre-check on material about to be submitted |
| `GET /api/notifications` | signed in | Your own notifications (`?status=open` for unacknowledged only) |
| `PATCH /api/notifications/[id]` | the recipient | Set `status` to `acknowledged` or `deleted` |
| `GET /api/products` | signed in | A page of products (`?q=` search, `?page=`) with guideline, template and open request counts, plus `total`, `page` and `pageCount` |
| `POST /api/products` | compliance | Create a product (`name`, optional `description`) |
| `GET /api/products/[id]` | signed in | One product with its guidelines and templates |
| `PATCH /api/products/[id]` | compliance | Change `name` or `description`, or set `archived` |
| `GET /api/guidelines` | signed in | Guidelines, grouped by product id (or one product with `?productId=`) |
| `POST /api/guidelines` | compliance | Add a guideline for a product |
| `PATCH /api/guidelines/[id]` | compliance | Change a guideline's wording |
| `DELETE /api/guidelines/[id]` | compliance | Remove a guideline |
| `GET /api/templates` | signed in | Templates, grouped by product id (or one product with `?productId=`) |
| `POST /api/templates` | compliance | Add a template for a product |
| `PATCH /api/templates/[id]` | compliance | Change a template's name and wording |
| `DELETE /api/templates/[id]` | compliance | Remove a template |
| `POST /api/uploads/presign` | marketer | Short-lived upload URL for one file |

### Upload flow

1. The form asks `POST /api/uploads/presign` for a URL. The server picks the
   object key (`uploads/<user id>/<uuid>`) and signs the content type; the URL
   expires after five minutes.
2. The browser `PUT`s the file straight to R2.
3. The form posts the keys to `POST /api/reviews`. The server confirms each
   object exists, belongs to that user, and is within the size and type
   rules (read from R2, not from the client) before saving the request.

Files are served only through presigned download links that expire after
five minutes.

## Branding

ClearPath Financial is a fictional company. Its look is one green on white:

| Token | Hex | Used for |
| --- | --- | --- |
| `brand-700` | `#1d5d43` | Primary buttons, links, the logo mark |
| `brand-800` | `#194a37` | Header bar, primary buttons on hover |
| `brand-600` | `#267553` | Focus rings |
| `brand-50`, `brand-100` | `#f1f8f4`, `#dcefe4` | Table headers, row hover, the active tab |
| `canvas` | `#f7faf8` | Page background |

The full scale is defined in `src/app/globals.css`, the logo in
`src/components/logo.tsx`, and the browser tab icon in `src/app/icon.svg`.
Status colours (amber, blue, green, red) are deliberately separate from the
brand green so a status never reads as decoration.

## Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run db:up` | Start the Postgres container |
| `npm run db:generate` | Generate a migration after editing the schema |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Create or reset the development users, starter guidelines and templates |
| `npm run db:seed:demo` | Also add the demo data (safe to re-run) |
