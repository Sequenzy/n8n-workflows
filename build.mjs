import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
const uuid = (s) =>
  createHash("sha256")
    .update(s)
    .digest("hex")
    .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-4$3-9$4-$5");
const webhook = {
  httpMethod: "POST",
  authentication: "headerAuth",
  responseMode: "lastNode",
  responseData: "noData",
  options: {},
};
const recipes = [
  [
    "stripe-checkout",
    "Start onboarding after a paid Stripe checkout",
    "stripeTrigger",
    1,
    { events: ["checkout.session.completed"] },
    "Use Checkout consent collection for promotions. Only paid sessions with explicit opt-in pass.",
    'const s = x.data?.object; if (s?.payment_status === "paid" && s.consent?.promotions === "opt_in") return s.customer_details?.email;',
    "checkout_paid",
  ],
  [
    "stripe-renewal",
    "Thank opted-in customers after a Stripe renewal",
    "stripeTrigger",
    1,
    { events: ["invoice.paid"] },
    "Set marketing_opt_in to true on the invoice only while the customer consents. First invoices are ignored.",
    'const i = x.data?.object; if (i?.billing_reason === "subscription_cycle" && i.metadata?.marketing_opt_in === "true") return i.customer_email;',
    "subscription_renewed",
  ],
  [
    "shopify-purchase",
    "Start post-purchase education after Shopify payment",
    "shopifyTrigger",
    1,
    { authentication: "accessToken", topic: "orders/paid" },
    "Connect Shopify and select Orders paid. Only buyers accepting email marketing pass.",
    "if (x.buyer_accepts_marketing === true && !x.cancelled_at) return x.email;",
    "order_paid",
  ],
  [
    "shopify-fulfillment",
    "Send a product care sequence after Shopify fulfillment",
    "shopifyTrigger",
    1,
    { authentication: "accessToken", topic: "orders/fulfilled" },
    "Connect Shopify. Require a fulfilled order and marketing consent. Configure product care tips in Sequenzy.",
    'if (x.fulfillment_status === "fulfilled" && x.buyer_accepts_marketing === true && !x.cancelled_at) return x.email;',
    "order_fulfilled",
  ],
  [
    "typeform-lead",
    "Nurture opted-in Typeform leads",
    "typeformTrigger",
    1.1,
    {
      authentication: "accessToken",
      formId: "",
      simplifyAnswers: false,
      onlyAnswers: false,
    },
    "Select a form. Give its email and Yes/No consent questions the references email and marketing_consent. Keep raw answers enabled.",
    'const a = x.form_response?.answers; if (Array.isArray(a) && a.some(v => v.field?.ref === "marketing_consent" && v.boolean === true)) return a.find(v => v.field?.ref === "email")?.email;',
    "lead_opted_in",
  ],
  [
    "sheets-waitlist",
    "Welcome new Google Sheets waitlist members",
    "googleSheetsTrigger",
    1,
    {
      authentication: "triggerOAuth2",
      pollTimes: { item: [{ mode: "everyMinute" }] },
      documentId: { __rl: true, mode: "list", value: "" },
      sheetName: { __rl: true, mode: "list", value: "" },
      event: "rowAdded",
      options: {},
    },
    "Select a document and sheet with email and consent columns. Only boolean TRUE or the text TRUE counts. Use a fresh sheet to avoid processing old rows.",
    'if (x.consent === true || x.consent === "TRUE") return x.email;',
    "waitlist_joined",
  ],
  [
    "calendly-demo",
    "Prepare opted-in Calendly invitees for a demo",
    "calendlyTrigger",
    2,
    { scope: "user", events: ["invitee.created"] },
    "Add a Yes/No booking question named Send me demo emails? The exact answer Yes is required. Rescheduled meetings are skipped.",
    'const p = x.payload; if (p && !p.old_invitee && p.questions_and_answers?.some(q => q.question === "Send me demo emails?" && q.answer === "Yes")) return p.email;',
    "demo_booked",
  ],
  [
    "supabase-welcome",
    "Welcome opted-in Supabase profiles",
    "webhook",
    2.1,
    webhook,
    "Configure a Supabase Database Webhook for INSERT on public.profiles. Send the shared header and include email and marketing_opt_in columns.",
    'const b = x.body; if (b?.type === "INSERT" && b.schema === "public" && b.table === "profiles" && b.record?.marketing_opt_in === true) return b.record.email;',
    "profile_created",
  ],
  [
    "posthog-activation",
    "Celebrate the first project created in PostHog",
    "webhook",
    2.1,
    webhook,
    "Set up a PostHog HTTP webhook for first_project_created with the shared header. Map person.properties.email and boolean marketing_opt_in.",
    'const p = x.body?.person?.properties; if (x.body?.event?.event === "first_project_created" && p?.marketing_opt_in === true) return p.email;',
    "first_project_created",
  ],
  [
    "trial-ending",
    "Remind opted-in trial users before expiry",
    "webhook",
    2.1,
    webhook,
    "Call from a trusted daily job with email, marketing_opt_in (boolean), days_left (number) and plan. Send once per account when three days remain.",
    'const b = x.body; if (b?.plan === "trial" && b.days_left === 3 && b.marketing_opt_in === true) return b.email;',
    "trial_ending",
  ],
];
for (const [
  slug,
  title,
  source,
  version,
  params,
  setup,
  extract,
  event,
] of recipes) {
  const node = (name, type, typeVersion, parameters, position) => ({
    id: uuid(slug + name),
    name,
    type,
    typeVersion,
    parameters,
    position,
  });
  const trigger = node(
    "Receive activity",
    "n8n-nodes-base." + source,
    version,
    { ...params },
    [0, 0],
  );
  if (source !== "googleSheetsTrigger") trigger.webhookId = uuid(slug);
  if (source === "webhook") trigger.parameters.path = "sequenzy-" + slug;
  const jsCode = `function address(x) {
  ${extract}
}

const seen = new Set();
const output = [];
for (const [i, item] of $input.all().entries()) {
  const raw = address(item.json);
  if (typeof raw !== "string") continue;
  const email = raw.trim().toLowerCase();
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || seen.has(email)) continue;
  seen.add(email);
  output.push({json: {email}, pairedItem: {item: i}});
}
return output;`;
  const guard = node(
    "Check consent and email",
    "n8n-nodes-base.code",
    2,
    { mode: "runOnceForAllItems", jsCode },
    [280, 0],
  );
  const send = node(
    "Record " + event,
    "n8n-nodes-sequenzy.sequenzy",
    1,
    {
      resource: "event",
      operation: "trigger",
      email: "={{ $json.email }}",
      externalId: "",
      eventName: event,
      additionalFields: {},
    },
    [560, 0],
  );
  const note = node(
    "Setup",
    "n8n-nodes-base.stickyNote",
    1,
    {
      content: `## ${title}\n${setup}\n\n${source === "webhook" ? "Set a unique Header Auth credential and use HTTPS. " : ""}Connect the Sequenzy node and create a sequence triggered by **${event}**. Test with your own address before activating. This can create a subscriber and send real email.`,
      width: 800,
      height: 240,
    },
    [-70, -300],
  );
  const edge = (n) => ({ main: [[{ node: n.name, type: "main", index: 0 }]] });
  const workflow = {
    name: title + " with Sequenzy",
    nodes: [trigger, guard, send, note],
    connections: { [trigger.name]: edge(guard), [guard.name]: edge(send) },
    active: false,
    settings: {
      executionOrder: "v1",
      saveDataSuccessExecution: "none",
      saveDataErrorExecution: "none",
    },
  };
  writeFileSync(
    "templates/" + slug + ".json",
    JSON.stringify(workflow, null, 2) + "\n",
  );
}
