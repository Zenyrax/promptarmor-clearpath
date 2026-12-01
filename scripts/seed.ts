/**
 * Creates the development users and a starter set of automated checks. Safe
 * to re-run: existing users keep their id and get their password and role
 * reset to the seed values, and rules that already exist are left alone.
 *
 *   npm run db:seed
 */
import { existsSync } from "node:fs";
import { hash } from "@node-rs/argon2";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq } from "drizzle-orm";
import {
  copyRules,
  guidelines,
  templates,
  users,
  type ProductType,
  type UserRole,
} from "../src/db/schema";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const SEED_USERS: { email: string; name: string; role: UserRole }[] = [
  { email: "marketer@example.com", name: "Morgan Lee", role: "marketer" },
  { email: "marketer2@example.com", name: "Priya Shah", role: "marketer" },
  { email: "compliance@example.com", name: "Casey Patel", role: "compliance" },
  { email: "compliance2@example.com", name: "Jordan Kim", role: "compliance" },
];

// Starter required phrases, based on common US consumer-lending advertising
// practice. They are examples to get the Rules page going, not legal advice:
// compliance should confirm, change or remove them. Each check is a plain
// "copy must contain this phrase", so it applies to every submission for the
// product, including copy where the underlying requirement would not.
const SEED_RULES: {
  productType: ProductType;
  phrase: string;
  description: string;
}[] = [
  {
    productType: "credit_card",
    phrase: "APR",
    description:
      "Any rate quoted must be stated as an annual percentage rate (Regulation Z).",
  },
  {
    productType: "credit_card",
    phrase: "Subject to credit approval",
    description: "Makes clear the offer is not guaranteed to every applicant.",
  },
  {
    productType: "credit_card",
    phrase: "Terms and conditions apply",
    description: "Points the customer to the full terms behind the offer.",
  },
  {
    productType: "personal_loan",
    phrase: "APR",
    description:
      "Any rate quoted must be stated as an annual percentage rate (Regulation Z).",
  },
  {
    productType: "personal_loan",
    phrase: "Subject to credit approval",
    description: "Makes clear the loan is not guaranteed to every applicant.",
  },
  {
    productType: "personal_loan",
    phrase: "Not all applicants will qualify",
    description:
      "Needed alongside any advertised rate or amount that only some borrowers get.",
  },
  {
    productType: "mortgage",
    phrase: "APR",
    description:
      "Any rate quoted must be stated as an annual percentage rate (Regulation Z).",
  },
  {
    productType: "mortgage",
    phrase: "Equal Housing Lender",
    description: "The fair lending legend expected on home loan advertising.",
  },
  {
    productType: "mortgage",
    phrase: "NMLS",
    description:
      "Mortgage advertising should carry the lender's NMLS ID (SAFE Act and state rules).",
  },
];

// Starter guidelines, based on common US consumer-lending advertising
// practice. Like the rules above they are examples, not legal advice:
// compliance should review, reword or replace them on the Guidelines page.
const SEED_GUIDELINES: { productType: ProductType; text: string }[] = [
  {
    productType: "credit_card",
    text: "If the material quotes a rate, state it as an APR. For an introductory rate, say how long it lasts and what the rate will be afterwards.",
  },
  {
    productType: "credit_card",
    text: "Never say or imply that approval is guaranteed or that everyone qualifies. Make clear that approval depends on a credit review.",
  },
  {
    productType: "credit_card",
    text: "Rewards, bonuses and fee waivers must come with their main conditions, such as the minimum spend and the time limit, or a clear pointer to the full terms.",
  },
  {
    productType: "personal_loan",
    text: "If the material quotes a rate, state it as an APR, and make clear that the lowest advertised rate is only available to the most creditworthy applicants.",
  },
  {
    productType: "personal_loan",
    text: "Never say or imply that approval is guaranteed, that there is no credit check, or that funds are certain. Approval and the amount offered depend on a credit review.",
  },
  {
    productType: "personal_loan",
    text: "If a monthly payment is shown, give the loan amount, the term and the APR it is based on, so the example can be checked.",
  },
  {
    productType: "mortgage",
    text: "This product is prequalification only. Do not describe it as an approval, a commitment to lend, or a locked rate.",
  },
  {
    productType: "mortgage",
    text: "All mortgage material must include the Equal Housing Lender statement and ClearPath's NMLS ID.",
  },
  {
    productType: "mortgage",
    text: "If the material says checking a rate or prequalifying will not affect a credit score, say that this is because only a soft credit inquiry is used.",
  },
];

// Starter templates: one compliant starting point per product, with the parts
// a marketer must fill in shown in [square brackets]. Examples only, like the
// guidelines above.
const SEED_TEMPLATES: { productType: ProductType; name: string; body: string }[] = [
  {
    productType: "credit_card",
    name: "Introductory rate offer",
    body: "Meet the ClearPath [card name] card. Enjoy a [intro rate]% intro APR on purchases for [number] months. After that, a variable APR of [low rate]% to [high rate]% applies, based on your creditworthiness.\n\nSubject to credit approval. Not all applicants will qualify for the lowest rate. Terms and conditions apply; see [link] for full details.",
  },
  {
    productType: "personal_loan",
    name: "Rate-led loan offer",
    body: "Personal loans from [amount] to [amount], with fixed rates from [lowest rate]% APR. Check your rate in minutes.\n\nSubject to credit approval. Not all applicants will qualify. The lowest rates are available only to the most creditworthy applicants; your rate will depend on your credit history, loan amount and term. See [link] for full terms.",
  },
  {
    productType: "mortgage",
    name: "Prequalification invitation",
    body: "Thinking about buying a home? See how much you may be able to borrow with a ClearPath mortgage prequalification. It takes a few minutes and uses a soft credit inquiry, so it will not affect your credit score.\n\nPrequalification is not an approval or a commitment to lend. Final approval and terms depend on a full application and credit review.\n\nClearPath Financial, NMLS ID [number]. Equal Housing Lender.",
  },
];

async function main() {
  const url = process.env.DATABASE_URL;
  const password = process.env.SEED_USER_PASSWORD;
  if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
  if (!password) {
    throw new Error("SEED_USER_PASSWORD is not set. See .env.example.");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed development users in production.");
  }

  const client = postgres(url, { max: 1 });
  const db = drizzle(client);

  try {
    const passwordHash = await hash(password);
    for (const user of SEED_USERS) {
      await db
        .insert(users)
        .values({ ...user, passwordHash })
        .onConflictDoUpdate({
          target: users.email,
          set: { passwordHash, name: user.name, role: user.role },
        });
      console.log(`Seeded ${user.role}: ${user.name} <${user.email}>`);
    }

    // Rules are recorded as created by the first compliance seed user.
    const author = SEED_USERS.find((user) => user.role === "compliance")!;
    const [{ id: createdBy }] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, author.email));
    const added = await db
      .insert(copyRules)
      .values(SEED_RULES.map((rule) => ({ ...rule, createdBy })))
      // Skips any phrase a product already requires.
      .onConflictDoNothing()
      .returning({ id: copyRules.id });
    console.log(
      `Seeded ${added.length} of ${SEED_RULES.length} rules (the rest already existed).`,
    );

    // Guidelines are free text, so there is nothing to match duplicates on:
    // the starter set is only added when there are no guidelines at all.
    const existing = await db.select({ id: guidelines.id }).from(guidelines).limit(1);
    if (existing.length === 0) {
      await db
        .insert(guidelines)
        .values(SEED_GUIDELINES.map((guideline) => ({ ...guideline, createdBy })));
      console.log(`Seeded ${SEED_GUIDELINES.length} guidelines.`);
    } else {
      console.log("Guidelines already exist, so the starter set was not added.");
    }

    // Same approach for templates: only when there are none at all.
    const anyTemplate = await db.select({ id: templates.id }).from(templates).limit(1);
    if (anyTemplate.length === 0) {
      await db
        .insert(templates)
        .values(SEED_TEMPLATES.map((template) => ({ ...template, createdBy })));
      console.log(`Seeded ${SEED_TEMPLATES.length} templates.`);
    } else {
      console.log("Templates already exist, so the starter set was not added.");
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
