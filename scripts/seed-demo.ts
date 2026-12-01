/**
 * Demo data for presenting the app: about thirty pieces of marketing
 * material across every product, channel and status, with version chains,
 * claims, decisions, automated review results, notifications, and generated
 * banner images.
 *
 *   npm run db:seed:demo
 *
 * Safe to re-run. Every demo record has a fixed id derived from its name, so
 * a re-run deletes the previous demo data and recreates it with timestamps
 * relative to now. Requests that were not created by this script are never
 * touched. Run `npm run db:seed` first (the npm script does both).
 *
 * The automated review results here are written by hand to show the range
 * of outcomes. They were not produced by the model.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import sharp from "sharp";
import {
  aiChecks,
  notifications,
  products,
  reviewAssets,
  reviewFiles,
  reviewRequests,
  users,
  type AiCheckIssue,
  type Channel,
} from "../src/db/schema";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

const PEOPLE = {
  morgan: "marketer@example.com",
  priya: "marketer2@example.com",
  casey: "compliance@example.com",
  jordan: "compliance2@example.com",
} as const;
type Marketer = "morgan" | "priya";
type Reviewer = "casey" | "jordan";

// ---------------------------------------------------------------------------
// The data, described compactly
// ---------------------------------------------------------------------------

/**
 * The products the demo uses, by the names `npm run db:seed` gives them.
 * They are looked up by name, so seed.ts must run first.
 */
const PRODUCT_NAMES = {
  credit_card: "Credit card",
  personal_loan: "Personal loan",
  mortgage: "Mortgage prequalification",
} as const;
type ProductKey = keyof typeof PRODUCT_NAMES;

type Banner = {
  /** Shared between versions when a file is carried over. */
  key: string;
  filename: string;
  background: string;
  headline: string;
  subhead: string;
  fineprint: string;
};

type AiResult =
  | "likely"
  | {
      verdict: "likely_to_pass" | "unlikely_to_pass";
      summary: string;
      issues: AiCheckIssue[];
    };

type Version = {
  copy: string;
  notes?: string;
  /** When it was submitted (or last saved, for a draft). */
  at: Date;
  state: "draft" | "pending" | "in_review" | "approved" | "rejected";
  reviewer?: Reviewer;
  /** Hours from submission to being claimed. */
  claimAfter?: number;
  /** Hours from being claimed to the decision. */
  decideAfter?: number;
  decisionNotes?: string;
  /** A reviewer's unsaved-for-the-marketer notes while in review. */
  draftNotes?: string;
  ai?: AiResult;
  banners?: Banner[];
};

type Asset = {
  key: string;
  title: string;
  product: ProductKey;
  channel: Channel;
  affiliate?: string;
  owner: Marketer;
  versions: Version[];
};

const NOW = Date.now();
/** A moment `days` (and `hours`) before now. */
function ago(days: number, hours = 0) {
  return new Date(NOW - (days * 24 + hours) * 3_600_000);
}

/** "YYYY-MM-DD" for `days` from today, by this machine's calendar. */
function dateIn(days: number, from = new Date(NOW)) {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  // en-CA formats dates as YYYY-MM-DD.
  return date.toLocaleDateString("en-CA");
}

/**
 * Launch dates for the requests still in progress, in days from today, spread
 * so the queue shows every urgency: overdue, today, the next couple of days,
 * and later. Any other asset launches 10 days after it was first submitted.
 */
const NEEDED_IN: Record<string, number> = {
  "rewards-landing": -1,
  "youtube-preroll": -2,
  "student-card-tiktok": 0,
  "balance-transfer-mail": 1,
  "homebuyerhq-calculator": 1,
  "loanladder-listing": 2,
  "creditcraft-newsletter": 3,
  "wedding-loan-search": 4,
  "ratehub-blog": 5,
  "pay-off-debt-email": 6,
  "credit-builder-display": 9,
  "refinance-search": 12,
  "platinum-holiday-email": 14,
  "mortgage-landing-refresh": 21,
};

/**
 * Approved versions that came with required edits instead of another round:
 * the asset's key, and the edits (which become the decision notes).
 */
const REQUIRED_EDITS: Record<string, string> = {
  "cashback-search":
    'Approved with one edit: change "Earn on every purchase" to "Earn 1.5% on eligible purchases", since some transactions (balance transfers, cash advances) don\'t earn rewards.',
  "home-improvement-facebook":
    'Approved with edits:\n1. Add "Not all applicants will qualify for the lowest rate" after the APR.\n2. Change "as soon as next business day" to "as soon as the next business day after approval".',
  "prequal-postcard":
    'Approved with one edit: on the front, change "See how much you could borrow" to "See how much you may be able to borrow", so it doesn\'t read as a promise.',
};

/** What an earlier, since-fixed run of the automated review said. */
const EARLIER_RUN = {
  summary:
    "A quoted rate is missing its APR and qualifiers, so a reviewer would likely send it back.",
  issues: [
    {
      severity: "blocking",
      source: "copy",
      quote: "",
      problem:
        "The copy quotes a rate without stating it as an APR or saying who qualifies for it.",
      suggestion:
        'State the rate as an APR and add "Subject to credit approval. Not all applicants will qualify."',
    },
  ] as AiCheckIssue[],
};

const issue = (
  severity: AiCheckIssue["severity"],
  quote: string,
  problem: string,
  suggestion: string,
  source = "copy",
): AiCheckIssue => ({ severity, source, quote, problem, suggestion });

const ASSETS: Asset[] = [
  // ----------------------------------------------------------------- cards
  {
    key: "platinum-launch-email",
    title: "Platinum card launch – email",
    product: "credit_card",
    channel: "email",
    owner: "morgan",
    versions: [
      {
        at: ago(31, 3),
        state: "approved",
        reviewer: "casey",
        claimAfter: 26,
        decideAfter: 3,
        decisionNotes:
          "Clear APR disclosure and qualifiers. Approved as written.",
        ai: "likely",
        copy: "Subject: Meet the ClearPath Platinum card\n\nEnjoy a 0% intro APR on purchases for 15 months. After that, a variable APR of 19.99% to 27.99% applies, based on your creditworthiness.\n\nSubject to credit approval. Not all applicants will qualify for the lowest rate. Terms and conditions apply; see clearpath.example/platinum-terms.",
        notes: "Launch email to existing deposit customers, sends 3 March.",
      },
    ],
  },
  {
    key: "platinum-instagram",
    title: "Platinum card – Instagram carousel",
    product: "credit_card",
    channel: "social",
    owner: "priya",
    versions: [
      {
        at: ago(27, 5),
        state: "rejected",
        reviewer: "jordan",
        claimAfter: 20,
        decideAfter: 2,
        decisionNotes:
          'The first card says "0% APR" with no period or go-to rate. On a carousel each card can be seen alone, so the intro period and the rate afterwards need to be on the same card as the offer.',
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            "The banner advertises 0% APR without saying it is introductory, how long it lasts or what applies afterwards. A reviewer would likely send it back.",
          issues: [
            issue(
              "blocking",
              "0% APR",
              "The rate is shown without its duration or the variable APR that follows, so it reads as a permanent rate.",
              'Change the headline to "0% intro APR for 15 months" and add the go-to APR range on the same card.',
              "platinum-carousel-1.png",
            ),
          ],
        },
        copy: "Card 1: 0% APR on the ClearPath Platinum card.\nCard 2: No annual fee.\nCard 3: Apply in minutes.\n\nCaption: Your new favourite card is here. Subject to credit approval. Terms apply.",
        notes:
          "Organic + paid Instagram, 25–40 audience. Swipe-through carousel, 3 cards.",
        banners: [
          {
            key: "platinum-carousel-1",
            filename: "platinum-carousel-1.png",
            background: "#1d5d43",
            headline: "0% APR",
            subhead: "on the ClearPath Platinum card",
            fineprint: "Subject to credit approval. Terms apply.",
          },
        ],
      },
      {
        at: ago(25, 2),
        state: "approved",
        reviewer: "jordan",
        claimAfter: 4,
        decideAfter: 1,
        decisionNotes:
          "Intro period and go-to APR are now on the first card. Good to go.",
        ai: "likely",
        copy: "Card 1: 0% intro APR on purchases for 15 months, then 19.99%–27.99% variable APR.\nCard 2: No annual fee.\nCard 3: Apply in minutes.\n\nCaption: Your new favourite card is here. Subject to credit approval. Terms apply: clearpath.example/platinum-terms",
        notes:
          "Revised per Jordan's feedback: intro period and go-to APR moved onto card 1.",
        banners: [
          {
            key: "platinum-carousel-1-v2",
            filename: "platinum-carousel-1.png",
            background: "#1d5d43",
            headline: "0% intro APR for 15 months",
            subhead: "then 19.99%–27.99% variable APR",
            fineprint: "Subject to credit approval. Terms apply.",
          },
        ],
      },
    ],
  },
  {
    key: "cardcompare-roundup",
    title: "CardCompare – best cards roundup",
    product: "credit_card",
    channel: "affiliate",
    affiliate: "CardCompare",
    owner: "priya",
    versions: [
      {
        at: ago(22, 4),
        state: "rejected",
        reviewer: "casey",
        claimAfter: 18,
        decideAfter: 2,
        decisionNotes:
          "Two problems: \"the best card on the market\" can't be substantiated, and the page doesn't disclose that CardCompare is paid for applications.",
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            "Affiliate copy makes an unsubstantiated superlative claim and does not disclose the paid relationship.",
          issues: [
            issue(
              "blocking",
              "the best card on the market",
              "An absolute superlative that cannot be substantiated, made by a paid partner.",
              'Replace with a specific, true benefit, e.g. "our pick for a long intro APR".',
            ),
            issue(
              "blocking",
              "",
              "The affiliate is paid per approved application but the copy does not disclose it.",
              'Add "CardCompare may be compensated when you apply through our links." near the top.',
            ),
          ],
        },
        copy: "The ClearPath Platinum card is simply the best card on the market. 0% intro APR on purchases for 15 months, then 19.99%–27.99% variable APR. Apply now!",
        notes:
          'CardCompare\'s "Best balance cards" roundup page. They pay on approved accounts.',
      },
      {
        at: ago(20, 1),
        state: "rejected",
        reviewer: "jordan",
        claimAfter: 6,
        decideAfter: 1,
        decisionNotes:
          "Disclosure is there now, thanks. It still reads as if CardCompare issues the card. Please name ClearPath Financial as the issuer.",
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            "The paid relationship is now disclosed, but the copy does not identify ClearPath as the card issuer.",
          issues: [
            issue(
              "blocking",
              "",
              "Affiliate material must make clear who the lender is; as written a reader could assume CardCompare issues the card.",
              'Add "The Platinum card is issued by ClearPath Financial."',
            ),
          ],
        },
        copy: "CardCompare may be compensated when you apply through our links.\n\nOur pick for a long intro APR: the Platinum card. 0% intro APR on purchases for 15 months, then 19.99%–27.99% variable APR. Subject to credit approval.",
        notes: 'Added the compensation disclosure and removed "best".',
      },
      {
        at: ago(19, 2),
        state: "approved",
        reviewer: "jordan",
        claimAfter: 3,
        decideAfter: 0.5,
        decisionNotes: "Approved.",
        ai: "likely",
        copy: "CardCompare may be compensated when you apply through our links.\n\nOur pick for a long intro APR: the ClearPath Platinum card, issued by ClearPath Financial. 0% intro APR on purchases for 15 months, then 19.99%–27.99% variable APR based on creditworthiness. Subject to credit approval. Terms apply.",
        notes: "Issuer now named.",
      },
    ],
  },
  {
    key: "cashback-search",
    title: "Cash-back card – search ads",
    product: "credit_card",
    channel: "search",
    owner: "morgan",
    versions: [
      {
        at: ago(17, 6),
        state: "approved",
        reviewer: "casey",
        claimAfter: 9,
        decideAfter: 1,
        decisionNotes: "Fine. The sitelink carries the full terms.",
        ai: {
          verdict: "likely_to_pass",
          summary:
            "Short-format ads with the key qualifier present and terms one click away. Only a minor suggestion.",
          issues: [
            issue(
              "minor",
              "Unlimited 1.5% cash back",
              '"Unlimited" is accurate only if there is no cap; worth confirming against the card terms.',
              "Keep it if there is no cap, otherwise state the cap.",
            ),
          ],
        },
        copy: "Headline 1: ClearPath Cash-Back Card\nHeadline 2: Unlimited 1.5% cash back\nDescription: Earn on every purchase. Subject to credit approval. See rates, fees and terms.\nSitelink: Rates & terms → clearpath.example/cashback-terms",
      },
    ],
  },
  {
    key: "balance-transfer-mail",
    title: "Balance transfer offer – direct mail",
    product: "credit_card",
    channel: "direct_mail",
    owner: "morgan",
    versions: [
      {
        at: ago(1, 5),
        state: "pending",
        ai: "likely",
        copy: "Front: Move your balance. Keep your savings.\n\nBack: Transfer a balance to the ClearPath Platinum card and pay 0% intro APR on balance transfers for 18 months. A balance transfer fee of 3% (minimum $5) applies. After the intro period, a variable APR of 19.99%–27.99% applies based on creditworthiness. Subject to credit approval. Full terms enclosed.",
        notes: "Postcard to 40k pre-screened prospects. Drop date 20 Jan.",
      },
    ],
  },
  {
    key: "student-card-tiktok",
    title: "Student card – TikTok",
    product: "credit_card",
    channel: "social",
    owner: "priya",
    versions: [
      {
        at: ago(0, 9),
        state: "in_review",
        reviewer: "jordan",
        claimAfter: 6,
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            '"No credit history needed" and "everyone\'s approved" are absolute eligibility claims a reviewer is very likely to reject.',
          issues: [
            issue(
              "blocking",
              "everyone's approved",
              "Implies guaranteed approval, which is not true for a credit card.",
              'Remove it, and add "Subject to credit approval."',
            ),
            issue(
              "blocking",
              "No credit history needed",
              "Overstates eligibility; a credit review still applies.",
              'Say "Designed for people building credit" instead.',
            ),
          ],
        },
        copy: "VO: First card? No credit history needed. Literally everyone's approved. Tap the link and get your ClearPath Student card today.",
        notes:
          'Creator-style 15s video. I know "everyone\'s approved" will get flagged but the creator insists on the hook; happy to discuss alternatives.',
      },
    ],
  },
  {
    key: "rewards-landing",
    title: "Rewards bonus – landing page",
    product: "credit_card",
    channel: "website",
    owner: "morgan",
    versions: [
      {
        at: ago(1, 20),
        state: "in_review",
        reviewer: "casey",
        claimAfter: 3,
        draftNotes:
          'Bonus conditions are only in the footer. Need the $3,000 / 3 months spend requirement next to the 60,000 points headline. Check whether "no annual fee" is first-year only.',
        ai: {
          verdict: "likely_to_pass",
          summary:
            "The page discloses the bonus conditions and APR, though the spend requirement sits far from the headline.",
          issues: [
            issue(
              "minor",
              "Earn 60,000 bonus points",
              "The spend requirement is disclosed only in the footer, away from the claim it qualifies.",
              'Put "after you spend $3,000 in the first 3 months" directly under the headline.',
            ),
          ],
        },
        copy: "Hero: Earn 60,000 bonus points.\nSub: The ClearPath Rewards card. No annual fee.\nCTA: Apply now\n\nFooter: Bonus awarded after you spend $3,000 on purchases in the first 3 months. Variable APR 21.24%–28.99% based on creditworthiness. $0 annual fee for the first year, $95 thereafter. Subject to credit approval.",
        notes: "Replaces the current /rewards page. Target go-live 1 Feb.",
      },
    ],
  },
  {
    key: "credit-builder-display",
    title: "Credit builder card – display banner",
    product: "credit_card",
    channel: "display",
    owner: "priya",
    versions: [
      {
        at: ago(0, 4),
        state: "pending",
        ai: "likely",
        copy: "Banner: Build credit with every purchase. The ClearPath Secured card reports to all three credit bureaus. Subject to approval. Terms apply.",
        notes: "300x250 and 728x90 programmatic display.",
        banners: [
          {
            key: "credit-builder-728",
            filename: "credit-builder-728x90.png",
            background: "#0f4c5c",
            headline: "Build credit with every purchase",
            subhead: "The ClearPath Secured card reports to all three bureaus",
            fineprint: "Subject to approval. Terms apply.",
          },
        ],
      },
    ],
  },
  {
    key: "platinum-holiday-email",
    title: "Platinum card – holiday email",
    product: "credit_card",
    channel: "email",
    owner: "morgan",
    versions: [
      {
        at: ago(0, 2),
        state: "draft",
        copy: "Subject: Give yourself a [benefit] this season\n\n0% intro APR on purchases for [number] months with the ClearPath Platinum card. [Need final go-to APR from product]",
        notes: "Still waiting on final rates from the product team.",
      },
    ],
  },
  {
    key: "ratehub-blog",
    title: "Platinum card – partner blog post",
    product: "credit_card",
    channel: "affiliate",
    affiliate: "RateHub Partners",
    owner: "priya",
    versions: [
      {
        at: ago(0, 1),
        state: "pending",
        ai: "likely",
        copy: "Advertiser disclosure: RateHub Partners receives compensation from ClearPath Financial for applications made through this page.\n\nThe ClearPath Platinum card, issued by ClearPath Financial, offers 0% intro APR on purchases for 15 months, then a variable 19.99%–27.99% APR based on your credit. Subject to credit approval. See the full terms on ClearPath's site.",
        notes: 'Sponsored post on RateHub\'s "Cards for big purchases" guide.',
      },
    ],
  },
  {
    key: "cashback-email-old",
    title: "Cash-back card – welcome email",
    product: "credit_card",
    channel: "email",
    owner: "morgan",
    versions: [
      {
        at: ago(38, 2),
        state: "approved",
        reviewer: "jordan",
        claimAfter: 41,
        decideAfter: 5,
        decisionNotes: "Approved.",
        ai: "likely",
        copy: "Subject: Your Cash-Back card is on its way\n\nWelcome to ClearPath. Earn 1.5% cash back on every purchase, with no cap. Your card's APR and fees are in your cardmember agreement.",
        notes: "Transactional welcome email for new cardholders.",
      },
    ],
  },

  // ---------------------------------------------------------- personal loans
  {
    key: "debt-consolidation-email",
    title: "Debt consolidation – email",
    product: "personal_loan",
    channel: "email",
    owner: "priya",
    versions: [
      {
        at: ago(18, 3),
        state: "approved",
        reviewer: "casey",
        claimAfter: 12,
        decideAfter: 2,
        decisionNotes: "Representative example is clear. Approved.",
        ai: "likely",
        copy: "Subject: One payment instead of five\n\nConsolidate high-interest debt with a ClearPath personal loan. Fixed rates from 7.49% to 35.99% APR. Example: a $10,000 loan over 36 months at 12.99% APR has 36 monthly payments of $336.89.\n\nSubject to credit approval. Not all applicants will qualify; the lowest rates are for the most creditworthy applicants.",
      },
    ],
  },
  {
    key: "loanladder-listing",
    title: "LoanLadder – partner listing",
    product: "personal_loan",
    channel: "affiliate",
    affiliate: "LoanLadder",
    owner: "morgan",
    versions: [
      {
        at: ago(6, 4),
        state: "rejected",
        reviewer: "jordan",
        claimAfter: 7,
        decideAfter: 1,
        decisionNotes:
          '"Rates from 5.99%" needs to say it\'s an APR and that the lowest rate is for the most creditworthy applicants. Also, our current floor is 7.49%, not 5.99%.',
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            "The advertised rate is not stated as an APR and lacks the qualifier that not all applicants get it.",
          issues: [
            issue(
              "blocking",
              "Rates from 5.99%",
              "A rate is quoted without saying it is an APR.",
              'Write "Fixed rates from 5.99% APR".',
            ),
            issue(
              "blocking",
              "",
              "No statement that the lowest rate is only for the most creditworthy applicants.",
              'Add "Not all applicants will qualify for the lowest rate."',
            ),
          ],
        },
        copy: "ClearPath Personal Loans — Rates from 5.99%. Borrow $2,000–$40,000. Check your rate on LoanLadder.",
        notes:
          "LoanLadder comparison table row + detail card. They're paid per funded loan.",
      },
      {
        at: ago(0, 6),
        state: "pending",
        ai: "likely",
        copy: "ClearPath Personal Loans (lender: ClearPath Financial) — Fixed rates from 7.49% to 35.99% APR. Borrow $2,000–$40,000. Not all applicants will qualify for the lowest rate. Subject to credit approval.\n\nLoanLadder is compensated by the lenders it lists.",
        notes:
          "Updated to the current APR floor and added the qualifiers and LoanLadder's disclosure.",
      },
    ],
  },
  {
    key: "home-improvement-facebook",
    title: "Home improvement loan – Facebook",
    product: "personal_loan",
    channel: "social",
    owner: "morgan",
    versions: [
      {
        at: ago(11, 2),
        state: "approved",
        reviewer: "jordan",
        claimAfter: 5,
        decideAfter: 1,
        decisionNotes:
          'The automated review flagged "funds as soon as next business day", but that\'s our standard funding time and it\'s qualified with "if approved". Fine as written.',
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            "The funding-speed claim may read as a promise; a reviewer may ask for it to be qualified.",
          issues: [
            issue(
              "blocking",
              "funds as soon as next business day",
              "A speed-of-funding claim that may not hold for every applicant.",
              'Add "if approved" and "timing may vary".',
            ),
          ],
        },
        copy: "New kitchen? New deck? A ClearPath home improvement loan can help. If approved, get funds as soon as next business day. Fixed rates from 7.49% APR. Subject to credit approval.",
        notes: "Paid Facebook campaign, homeowners 30–60.",
      },
    ],
  },
  {
    key: "rate-drop-display",
    title: "Personal loan rate drop – display",
    product: "personal_loan",
    channel: "display",
    owner: "priya",
    versions: [
      {
        at: ago(9, 6),
        state: "rejected",
        reviewer: "casey",
        claimAfter: 10,
        decideAfter: 2,
        decisionNotes:
          "Copy is fine in principle, but 6.49% APR is out of date. The current lowest APR is 7.49%. Please update and resubmit.",
        ai: "likely",
        copy: "Banner: Personal loan rates just dropped. Fixed rates from 6.49% APR. Not all applicants will qualify for the lowest rate. Subject to credit approval.",
        notes: "Retargeting display, 300x250.",
        banners: [
          {
            key: "rate-drop-300",
            filename: "rate-drop-300x250.png",
            background: "#7c2d12",
            headline: "Rates just dropped",
            subhead: "Fixed rates from 6.49% APR",
            fineprint:
              "Not all applicants qualify. Subject to credit approval.",
          },
        ],
      },
    ],
  },
  {
    key: "wedding-loan-search",
    title: "Wedding loan – search ads",
    product: "personal_loan",
    channel: "search",
    owner: "priya",
    versions: [
      {
        at: ago(2, 3),
        state: "pending",
        ai: "likely",
        copy: "Headline 1: Wedding Loans from ClearPath\nHeadline 2: Fixed rates from 7.49% APR\nDescription: Borrow $2,000–$40,000. Not all applicants qualify for the lowest rate. Subject to credit approval.",
      },
    ],
  },
  {
    key: "creditcraft-newsletter",
    title: "Personal loan – partner newsletter",
    product: "personal_loan",
    channel: "affiliate",
    affiliate: "CreditCraft Newsletter",
    owner: "priya",
    versions: [
      {
        at: ago(0, 8),
        state: "in_review",
        reviewer: "casey",
        claimAfter: 3,
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            '"Guaranteed lowest payment" is an absolute claim, and the paid relationship is not disclosed.',
          issues: [
            issue(
              "blocking",
              "Guaranteed lowest payment",
              "An absolute claim that cannot be substantiated.",
              'Remove it, or say "Fixed monthly payments you can plan around".',
            ),
            issue(
              "blocking",
              "",
              "No disclosure that CreditCraft is paid for referrals.",
              'Add "Sponsored: CreditCraft is compensated by ClearPath Financial."',
            ),
          ],
        },
        copy: "This week's pick: ClearPath personal loans. Guaranteed lowest payment for debt consolidation, with fixed rates from 7.49% APR. Subject to credit approval.",
        notes:
          "CreditCraft send this Thursday. They wrote it; submitting so we have a record. Expect changes.",
      },
    ],
  },
  {
    key: "medical-landing",
    title: "Medical expenses loan – landing page",
    product: "personal_loan",
    channel: "website",
    owner: "morgan",
    versions: [
      {
        at: ago(12, 4),
        state: "approved",
        reviewer: "casey",
        claimAfter: 8,
        decideAfter: 2,
        decisionNotes: "Approved.",
        ai: "likely",
        copy: "Hero: Cover medical bills with one fixed payment.\nBody: ClearPath personal loans from $2,000 to $40,000, with fixed rates from 7.49% to 35.99% APR. Example: $5,000 over 24 months at 14.99% APR is 24 payments of $242.43. Checking your rate uses a soft credit inquiry and will not affect your credit score.\nFooter: Subject to credit approval. Not all applicants will qualify for the lowest rate.",
      },
    ],
  },
  {
    key: "radio-read",
    title: "Personal loan – 30s radio read",
    product: "personal_loan",
    channel: "other",
    owner: "morgan",
    versions: [
      {
        at: ago(42, 3),
        state: "approved",
        reviewer: "casey",
        claimAfter: 52,
        decideAfter: 6,
        decisionNotes:
          "Approved. The disclosure read-out at the end is fine for radio.",
        ai: "likely",
        copy: "Got high-interest debt? A ClearPath personal loan rolls it into one fixed monthly payment. Rates from 7.49% APR. Check your rate at clearpath dot example. Subject to credit approval; not all applicants qualify for the lowest rate.",
        notes: "Local radio, 30-second host read.",
      },
    ],
  },
  {
    key: "pay-off-debt-email",
    title: "Pay off debt faster – email",
    product: "personal_loan",
    channel: "email",
    owner: "priya",
    versions: [
      {
        at: ago(3, 6),
        state: "rejected",
        reviewer: "jordan",
        claimAfter: 4,
        decideAfter: 1,
        decisionNotes:
          '"Save thousands" implies a guaranteed saving. Savings depend on the borrower\'s existing rates; please show it as an example with assumptions or remove it.',
        ai: {
          verdict: "unlikely_to_pass",
          summary: '"Save thousands" is an unqualified savings claim.',
          issues: [
            issue(
              "blocking",
              "Save thousands",
              "Implies every borrower saves thousands, which depends on their current debt.",
              "Use a worked example with stated assumptions, or remove the claim.",
            ),
          ],
        },
        copy: "Subject: Save thousands on your debt\n\nCombine your credit card balances into one ClearPath personal loan and save thousands in interest. Fixed rates from 7.49% APR. Subject to credit approval.",
      },
      {
        at: ago(0, 1),
        state: "draft",
        copy: "Subject: One fixed payment for your card balances\n\nCombine your credit card balances into one ClearPath personal loan. Example: [worked example with assumptions]. Fixed rates from 7.49% APR. Subject to credit approval.",
        notes: "Reworking the savings claim as an example.",
      },
    ],
  },
  {
    key: "sms-reminder",
    title: "Personal loan – SMS offer",
    product: "personal_loan",
    channel: "other",
    owner: "morgan",
    versions: [
      {
        at: ago(21, 4),
        state: "rejected",
        reviewer: "casey",
        claimAfter: 14,
        decideAfter: 1,
        decisionNotes:
          'Marketing texts need opt-out language ("Reply STOP to opt out") and should only go to customers who consented to texts. Please add the opt-out and confirm the list source in the notes.',
        ai: "likely",
        copy: "ClearPath: You're pre-qualified to check your personal loan rate. Rates from 7.49% APR. Subject to credit approval. clearpath.example/loan",
        notes: "SMS to existing customers.",
      },
    ],
  },

  // -------------------------------------------------------------- mortgages
  {
    key: "prequal-email",
    title: "Prequalify in minutes – email",
    product: "mortgage",
    channel: "email",
    owner: "morgan",
    versions: [
      {
        at: ago(23, 3),
        state: "approved",
        reviewer: "jordan",
        claimAfter: 16,
        decideAfter: 2,
        decisionNotes: "Approved.",
        ai: "likely",
        copy: "Subject: See how much home you could afford\n\nGet prequalified for a ClearPath mortgage in minutes. Prequalifying uses a soft credit inquiry, so it won't affect your credit score. Prequalification is not a commitment to lend; final approval depends on a full application and credit review.\n\nClearPath Financial, NMLS ID 1234567. Equal Housing Lender.",
      },
    ],
  },
  {
    key: "first-time-buyer-instagram",
    title: "First-time buyer – Instagram",
    product: "mortgage",
    channel: "social",
    owner: "priya",
    versions: [
      {
        at: ago(15, 5),
        state: "rejected",
        reviewer: "casey",
        claimAfter: 9,
        decideAfter: 1,
        decisionNotes:
          'Missing the Equal Housing Lender statement and our NMLS ID, which mortgage ads always need. "Get approved" should be "get prequalified".',
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            "Mortgage ad describes prequalification as approval and lacks the Equal Housing Lender statement and NMLS ID.",
          issues: [
            issue(
              "blocking",
              "Get approved for your first home",
              "Describes a prequalification product as an approval.",
              'Say "Get prequalified".',
            ),
            issue(
              "blocking",
              "",
              "No Equal Housing Lender statement or NMLS ID.",
              'Add "ClearPath Financial, NMLS ID 1234567. Equal Housing Lender."',
            ),
          ],
        },
        copy: "Get approved for your first home with ClearPath. Takes minutes, no credit impact. Link in bio.",
        notes:
          "Paid Instagram story + feed post. Submitting anyway to get feedback on the hook.",
        banners: [
          {
            key: "first-home-story",
            filename: "first-home-story.png",
            background: "#1e3a8a",
            headline: "Get approved for your first home",
            subhead: "Takes minutes. No credit impact.",
            fineprint: "Link in bio",
          },
        ],
      },
      {
        at: ago(13, 2),
        state: "approved",
        reviewer: "casey",
        claimAfter: 3,
        decideAfter: 1,
        decisionNotes: "Approved, thanks for the quick turnaround.",
        ai: "likely",
        copy: "Get prequalified for your first home with ClearPath. Takes minutes and uses a soft credit check, so there's no impact on your score. Prequalification isn't a commitment to lend. ClearPath Financial, NMLS ID 1234567. Equal Housing Lender.",
        notes: "Fixed per Casey's notes.",
        banners: [
          {
            key: "first-home-story-v2",
            filename: "first-home-story.png",
            background: "#1e3a8a",
            headline: "Get prequalified for your first home",
            subhead: "Minutes, with a soft credit check",
            fineprint:
              "Not a commitment to lend. NMLS ID 1234567. Equal Housing Lender.",
          },
        ],
      },
    ],
  },
  {
    key: "homebuyerhq-calculator",
    title: "HomeBuyerHQ – affordability calculator placement",
    product: "mortgage",
    channel: "affiliate",
    affiliate: "HomeBuyerHQ",
    owner: "morgan",
    versions: [
      {
        at: ago(1, 10),
        state: "in_review",
        reviewer: "jordan",
        claimAfter: 5,
        draftNotes:
          "Check HomeBuyerHQ's comp structure with legal before approving (RESPA).",
        ai: {
          verdict: "likely_to_pass",
          summary:
            "Disclosures are present; one minor point on how the partner relationship is described.",
          issues: [
            issue(
              "minor",
              "Partner",
              '"Partner" alone may not make the paid relationship clear to readers.',
              'Use "Sponsored by ClearPath Financial" instead.',
            ),
          ],
        },
        copy: "Partner: See what you could afford with ClearPath Financial. Get prequalified in minutes with a soft credit check that won't affect your score. Prequalification is not a commitment to lend. NMLS ID 1234567. Equal Housing Lender.",
        notes:
          "Sponsored module under HomeBuyerHQ's affordability calculator. Paid flat monthly fee, not per lead.",
      },
    ],
  },
  {
    key: "refinance-search",
    title: "Refinance prequal – search ads",
    product: "mortgage",
    channel: "search",
    owner: "morgan",
    versions: [
      {
        at: ago(0, 3),
        state: "pending",
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            '"Lock in today\'s low rate" implies a rate lock, which a prequalification does not provide.',
          issues: [
            issue(
              "blocking",
              "Lock in today's low rate",
              "Prequalification does not lock a rate; this misdescribes the product.",
              'Use "See today\'s refinance rates".',
            ),
          ],
        },
        copy: "Headline 1: Refinance with ClearPath\nHeadline 2: Lock in today's low rate\nDescription: Get prequalified in minutes. NMLS ID 1234567. Equal Housing Lender.",
        notes:
          'Legal approved "lock in" language last quarter for the purchase campaign; reusing it here.',
      },
    ],
  },
  {
    key: "prequal-postcard",
    title: "Mortgage prequal – direct mail postcard",
    product: "mortgage",
    channel: "direct_mail",
    owner: "priya",
    versions: [
      {
        at: ago(8, 3),
        state: "approved",
        reviewer: "jordan",
        claimAfter: 6,
        decideAfter: 1,
        decisionNotes: "Approved.",
        ai: "likely",
        copy: "Front: Ready to buy? See how much you could borrow.\nBack: Prequalify with ClearPath in minutes using a soft credit inquiry. Prequalification is not a commitment to lend. ClearPath Financial, NMLS ID 1234567. Equal Housing Lender.",
        banners: [
          {
            key: "prequal-postcard-front",
            filename: "postcard-front.png",
            background: "#1d5d43",
            headline: "Ready to buy?",
            subhead: "See how much you could borrow",
            fineprint: "NMLS ID 1234567. Equal Housing Lender.",
          },
        ],
      },
    ],
  },
  {
    key: "youtube-preroll",
    title: "Mortgage – YouTube pre-roll script",
    product: "mortgage",
    channel: "other",
    owner: "priya",
    versions: [
      {
        at: ago(1, 2),
        state: "pending",
        ai: "likely",
        copy: "VO (15s): Buying a home starts with knowing your budget. Prequalify with ClearPath in minutes, with a soft credit check that won't affect your score. On-screen: Prequalification is not a commitment to lend. NMLS ID 1234567. Equal Housing Lender.",
        notes: "YouTube pre-roll, skippable, 15 seconds.",
      },
    ],
  },
  {
    key: "mortgage-landing-refresh",
    title: "Mortgage landing page refresh",
    product: "mortgage",
    channel: "website",
    owner: "morgan",
    versions: [
      {
        at: ago(1, 0),
        state: "draft",
        copy: "Hero: Find out what you can afford.\nBody: [Waiting on new rate table from product]\nFooter: ClearPath Financial, NMLS ID 1234567. Equal Housing Lender.",
      },
    ],
  },
  {
    key: "spring-display",
    title: "Spring home buying – display banner",
    product: "mortgage",
    channel: "display",
    owner: "priya",
    versions: [
      {
        at: ago(2, 6),
        state: "rejected",
        reviewer: "jordan",
        claimAfter: 2,
        decideAfter: 1,
        decisionNotes:
          "\"You're approved!\" can't be used for prequalification. The banner also needs NMLS ID and Equal Housing Lender in the image.",
        ai: {
          verdict: "unlikely_to_pass",
          summary:
            "The banner tells the reader they are approved, which misdescribes prequalification, and omits required mortgage disclosures.",
          issues: [
            issue(
              "blocking",
              "You're approved!",
              "Presents prequalification as an approval.",
              'Use "See if you prequalify".',
              "spring-728x90.png",
            ),
            issue(
              "blocking",
              "",
              "No NMLS ID or Equal Housing Lender statement in the banner.",
              "Add both to the banner's fine print.",
              "spring-728x90.png",
            ),
          ],
        },
        copy: "Banner: You're approved! Spring is the time to buy. Get started with ClearPath.",
        notes: "Programmatic display for the spring campaign.",
        banners: [
          {
            key: "spring-728",
            filename: "spring-728x90.png",
            background: "#9d174d",
            headline: "You're approved!",
            subhead: "Spring is the time to buy",
            fineprint: "Get started with ClearPath",
          },
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A stable UUID-shaped id for a name, so re-runs replace the same records. */
function demoId(name: string) {
  const hex = createHash("sha256")
    .update(`clearpath-demo:${name}`)
    .digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

function hoursAfter(date: Date, hours: number) {
  return new Date(date.getTime() + hours * 3_600_000);
}

/** The same fingerprint as contentHash in src/lib/ai-check.ts. */
function contentHash(
  productId: string,
  asset: Asset,
  version: Version,
  keys: string[],
) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        productId,
        asset.channel,
        asset.channel === "affiliate" ? (asset.affiliate ?? "") : "",
        version.copy.trim(),
        (version.notes ?? "").trim(),
        keys,
      ]),
    )
    .digest("hex");
}

function escapeXml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * The largest font size (up to `max`) at which `text` fits the banner width.
 * SVG text does not wrap, so long headlines are shrunk instead of clipped.
 * Uses an average glyph width, which is close enough for Helvetica.
 */
function fitFontSize(text: string, max: number, glyphWidth: number) {
  const available = 1072;
  return Math.min(max, Math.floor(available / (text.length * glyphWidth)));
}

/** Renders a simple ad banner to PNG. */
async function renderBanner(banner: Banner) {
  const headlineSize = fitFontSize(banner.headline, 72, 0.58);
  const subheadSize = fitFontSize(banner.subhead, 40, 0.52);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="628">
  <rect width="1200" height="628" fill="${banner.background}"/>
  <rect x="64" y="64" width="64" height="64" rx="16" fill="#ffffff"/>
  <text x="96" y="112" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700" fill="${banner.background}" text-anchor="middle">$</text>
  <text x="148" y="108" font-family="Helvetica, Arial, sans-serif" font-size="30" font-weight="700" fill="#ffffff">ClearPath Financial</text>
  <text x="64" y="300" font-family="Helvetica, Arial, sans-serif" font-size="${headlineSize}" font-weight="700" fill="#ffffff">${escapeXml(banner.headline)}</text>
  <text x="64" y="380" font-family="Helvetica, Arial, sans-serif" font-size="${subheadSize}" fill="#ffffff" fill-opacity="0.9">${escapeXml(banner.subhead)}</text>
  <rect x="64" y="440" width="220" height="64" rx="10" fill="#ffffff"/>
  <text x="174" y="482" font-family="Helvetica, Arial, sans-serif" font-size="28" font-weight="700" fill="${banner.background}" text-anchor="middle">Learn more</text>
  <text x="64" y="580" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="#ffffff" fill-opacity="0.8">${escapeXml(banner.fineprint)}</text>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function storage() {
  const e = process.env;
  if (
    !e.R2_ACCOUNT_ID ||
    !e.R2_ACCESS_KEY_ID ||
    !e.R2_SECRET_ACCESS_KEY ||
    !e.R2_BUCKET
  ) {
    return null;
  }
  return {
    bucket: e.R2_BUCKET,
    client: new S3Client({
      region: "auto",
      endpoint: `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: e.R2_ACCESS_KEY_ID,
        secretAccessKey: e.R2_SECRET_ACCESS_KEY,
      },
    }),
  };
}

const DEFAULT_AI_SUMMARY =
  "The material states its terms with the qualifiers compliance expects and makes no absolute or misleading claims, so a reviewer is unlikely to send it back.";

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed demo data in production.");
  }

  const client = postgres(url, { max: 1 });
  const db = drizzle(client);
  const files = storage();

  try {
    const rows = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(inArray(users.email, Object.values(PEOPLE)));
    const byEmail = new Map(rows.map((row) => [row.email, row]));
    const person = (who: keyof typeof PEOPLE) => {
      const found = byEmail.get(PEOPLE[who]);
      if (!found) {
        throw new Error(
          `${PEOPLE[who]} is missing. Run \`npm run db:seed\` first.`,
        );
      }
      return found;
    };

    const productRows = await db
      .select({ id: products.id, name: products.name })
      .from(products);
    const productId = (key: ProductKey) => {
      const found = productRows.find(
        (row) => row.name.toLowerCase() === PRODUCT_NAMES[key].toLowerCase(),
      );
      if (!found) {
        throw new Error(
          `The product "${PRODUCT_NAMES[key]}" is missing. Run \`npm run db:seed\` first.`,
        );
      }
      return found.id;
    };

    // Replace the previous run's demo data. Deleting an asset cascades to
    // its requests, files, automated review results and notifications.
    await db.delete(reviewAssets).where(
      inArray(
        reviewAssets.id,
        ASSETS.map((a) => demoId(a.key)),
      ),
    );
    // Earlier runs on content that was then changed are not attached to a
    // request, so they are not removed by the cascade above.
    await db
      .delete(aiChecks)
      .where(
        and(eq(aiChecks.model, "demo-seed"), isNull(aiChecks.reviewRequestId)),
      );

    // Render and upload each banner once, even when versions share it.
    const uploaded = new Map<
      string,
      { r2Key: string; filename: string; sizeBytes: number }
    >();
    if (!files) {
      console.warn(
        "R2 is not configured, so demo banners are skipped. Everything else is seeded.",
      );
    }

    let requestCount = 0;
    // Counts submitted versions, to give every third one an earlier run.
    let checkedVersions = 0;
    let bannerCount = 0;
    const statusCounts: Record<string, number> = {};

    for (const asset of ASSETS) {
      const owner = person(asset.owner);
      const assetId = demoId(asset.key);

      await db.transaction(async (tx) => {
        await tx.insert(reviewAssets).values({
          id: assetId,
          title: asset.title,
          productId: productId(asset.product),
          channel: asset.channel,
          affiliateName: asset.affiliate ?? null,
          neededBy:
            asset.key in NEEDED_IN
              ? dateIn(NEEDED_IN[asset.key])
              : dateIn(10, asset.versions[0].at),
          createdBy: owner.id,
          createdAt: asset.versions[0].at,
        });

        for (const [index, version] of asset.versions.entries()) {
          const requestId = demoId(`${asset.key}:v${index + 1}`);
          const requiredEdits =
            version.state === "approved"
              ? REQUIRED_EDITS[asset.key]
              : undefined;
          const reviewer = version.reviewer ? person(version.reviewer) : null;
          const claimedAt =
            reviewer && version.claimAfter !== undefined
              ? hoursAfter(version.at, version.claimAfter)
              : null;
          const decided =
            version.state === "approved" || version.state === "rejected";
          const decidedAt =
            decided && claimedAt
              ? hoursAfter(claimedAt, version.decideAfter ?? 1)
              : null;

          await tx.insert(reviewRequests).values({
            id: requestId,
            assetId,
            version: index + 1,
            status: version.state,
            copy: version.copy,
            notes: version.notes ?? "",
            createdBy: owner.id,
            createdAt: version.at,
            updatedAt: decidedAt ?? claimedAt ?? version.at,
            claimedBy: reviewer?.id ?? null,
            claimedAt,
            decidedAt,
            decisionNotes: requiredEdits ?? version.decisionNotes ?? "",
            withRequiredEdits: requiredEdits !== undefined,
            draftNotes: version.draftNotes ?? "",
          });
          requestCount += 1;
          statusCounts[version.state] = (statusCounts[version.state] ?? 0) + 1;

          // Banners
          const keys: string[] = [];
          if (files) {
            for (const [position, banner] of (
              version.banners ?? []
            ).entries()) {
              let stored = uploaded.get(banner.key);
              if (!stored) {
                const png = await renderBanner(banner);
                const r2Key = `uploads/${owner.id}/${demoId(`file:${banner.key}`)}`;
                await files.client.send(
                  new PutObjectCommand({
                    Bucket: files.bucket,
                    Key: r2Key,
                    Body: png,
                    ContentType: "image/png",
                  }),
                );
                stored = {
                  r2Key,
                  filename: banner.filename,
                  sizeBytes: png.length,
                };
                uploaded.set(banner.key, stored);
                bannerCount += 1;
              }
              keys.push(stored.r2Key);
              await tx.insert(reviewFiles).values({
                reviewRequestId: requestId,
                r2Key: stored.r2Key,
                filename: stored.filename,
                contentType: "image/png",
                sizeBytes: stored.sizeBytes,
                position,
                createdAt: version.at,
              });
            }
          }

          // The automated review result the marketer saw when submitting.
          if (version.state !== "draft" && version.ai) {
            const ai =
              version.ai === "likely"
                ? {
                    verdict: "likely_to_pass" as const,
                    summary: DEFAULT_AI_SUMMARY,
                    issues: [],
                  }
                : version.ai;
            await tx.insert(aiChecks).values({
              userId: owner.id,
              reviewRequestId: requestId,
              verdict: ai.verdict,
              summary: ai.summary,
              issues: ai.issues,
              skippedFiles: [],
              contentHash: contentHash(
                productId(asset.product),
                asset,
                version,
                keys,
              ),
              model: "demo-seed",
              createdAt: version.at,
            });

            // Every third submission was checked once before: the marketer
            // saw a warning, edited, and ran it again. That earlier run was
            // on different content, so it is not attached to the request.
            checkedVersions += 1;
            if (checkedVersions % 3 === 0) {
              await tx.insert(aiChecks).values({
                userId: owner.id,
                reviewRequestId: null,
                verdict: "unlikely_to_pass",
                summary: EARLIER_RUN.summary,
                issues: EARLIER_RUN.issues,
                skippedFiles: [],
                contentHash: `demo-earlier-run:${requestId}`,
                model: "demo-seed",
                createdAt: new Date(version.at.getTime() - 25 * 60 * 1000),
              });
            }
          }

          // The marketer is told about the decision. Recent ones are unread.
          if (decided && decidedAt && reviewer) {
            const approved = version.state === "approved";
            await tx.insert(notifications).values({
              userId: owner.id,
              reviewRequestId: requestId,
              heading: requiredEdits
                ? "Your request was approved with required edits"
                : approved
                  ? "Your request was approved"
                  : "Your request was rejected",
              body:
                `“${asset.title}” (version ${index + 1}) was ${
                  requiredEdits ? "approved with required edits" : version.state
                } by ${reviewer.name}.` +
                (requiredEdits
                  ? " Make the edits in their notes before publishing; it does not need another review."
                  : approved
                    ? ""
                    : " Open it to read their notes and resubmit."),
              status:
                NOW - decidedAt.getTime() < 3 * 24 * 3_600_000
                  ? "open"
                  : "acknowledged",
              createdAt: decidedAt,
            });
          }

          // The reviewer who rejected the previous version is told this one
          // is ready. Recent ones are unread.
          const previous = asset.versions[index - 1];
          if (
            version.state !== "draft" &&
            previous?.state === "rejected" &&
            previous.reviewer
          ) {
            await tx.insert(notifications).values({
              userId: person(previous.reviewer).id,
              reviewRequestId: requestId,
              heading: "A new version is ready for review",
              body: `${owner.name} submitted version ${index + 1} of “${asset.title}”.`,
              status:
                NOW - version.at.getTime() < 3 * 24 * 3_600_000
                  ? "open"
                  : "acknowledged",
              createdAt: version.at,
            });
          }
        }
      });
    }

    console.log(
      `Seeded ${ASSETS.length} demo assets with ${requestCount} versions (${Object.entries(
        statusCounts,
      )
        .map(([status, n]) => `${n} ${status}`)
        .join(", ")}) and ${bannerCount} banner images.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
