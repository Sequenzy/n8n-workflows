const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Workflow } = require("n8n-workflow");
const dir = path.join(__dirname, "../templates");
const nodes = {};
function load(pkg, folder, name) {
  const root = path.dirname(require.resolve(pkg + "/package.json"));
  const Node = require(
    path.join(root, "dist/nodes", folder, name + ".node.js"),
  )[name];
  const node = new Node();
  nodes[pkg + "." + node.description.name] = node;
}
for (const [folder, name] of [
  ["Stripe", "StripeTrigger"],
  ["Shopify", "ShopifyTrigger"],
  ["Calendly", "CalendlyTrigger"],
  ["Typeform", "TypeformTrigger"],
  ["Google/Sheet", "GoogleSheetsTrigger"],
  ["Webhook", "Webhook"],
  ["Code", "Code"],
  ["StickyNote", "StickyNote"],
])
  load("n8n-nodes-base", folder, name);
load("n8n-nodes-sequenzy", "Sequenzy", "Sequenzy");
const fixtures = {
  "stripe-checkout": (email, ok) => ({
    data: {
      object: {
        payment_status: "paid",
        customer_details: { email },
        consent: { promotions: ok ? "opt_in" : "opt_out" },
      },
    },
  }),
  "stripe-renewal": (customer_email, ok) => ({
    data: {
      object: {
        billing_reason: "subscription_cycle",
        customer_email,
        metadata: { marketing_opt_in: String(ok) },
      },
    },
  }),
  "shopify-purchase": (email, ok) => ({ email, buyer_accepts_marketing: ok }),
  "shopify-fulfillment": (email, ok) => ({
    email,
    buyer_accepts_marketing: ok,
    fulfillment_status: "fulfilled",
  }),
  "typeform-lead": (email, ok) => ({
    form_response: {
      answers: [
        { field: { ref: "email" }, email },
        { field: { ref: "marketing_consent" }, boolean: ok },
      ],
    },
  }),
  "sheets-waitlist": (email, ok) => ({ email, consent: ok }),
  "calendly-demo": (email, ok) => ({
    payload: {
      email,
      questions_and_answers: [
        { question: "Send me demo emails?", answer: ok ? "Yes" : "No" },
      ],
    },
  }),
  "supabase-welcome": (email, ok) => ({
    body: {
      type: "INSERT",
      schema: "public",
      table: "profiles",
      record: { email, marketing_opt_in: ok },
    },
  }),
  "posthog-activation": (email, ok) => ({
    body: {
      event: { event: "first_project_created" },
      person: { properties: { email, marketing_opt_in: ok } },
    },
  }),
  "trial-ending": (email, ok) => ({
    body: { plan: "trial", days_left: 3, email, marketing_opt_in: ok },
  }),
};
for (const file of fs.readdirSync(dir))
  test(file, async () => {
    const workflow = JSON.parse(fs.readFileSync(path.join(dir, file)));
    const input = fixtures[path.basename(file, ".json")];
    const [trigger, guard, send] = workflow.nodes;
    assert.equal(workflow.active, false);
    const registry = {
      getByNameAndVersion(type, version) {
        const node = nodes[type];
        assert.ok(node, type);
        if (node.nodeVersions) return node.getNodeType(version);
        assert.ok([node.description.version].flat().includes(version), type);
        return node;
      },
    };
    const graph = new Workflow({ ...workflow, nodeTypes: registry });
    assert.deepEqual(graph.getChildNodes(trigger.name, "main", 1), [
      guard.name,
    ]);
    assert.deepEqual(graph.getChildNodes(guard.name, "main", 1), [send.name]);
    for (const n of workflow.nodes) assert.ok(!n.credentials);
    if (trigger.type.endsWith(".webhook"))
      assert.equal(trigger.parameters.authentication, "headerAuth");
    const run = new Function("$input", guard.parameters.jsCode);
    const inputs = [
      {},
      input("missing-at", true),
      input("no@example.org", false),
      input(" Test@Example.org ", true),
      input("test@example.org", true),
    ];
    const items = run({ all: () => inputs.map((json) => ({ json })) });
    assert.deepEqual(items, [
      { json: { email: "test@example.org" }, pairedItem: { item: 3 } },
    ]);
    const calls = [];
    assert.equal(send.parameters.email, "={{ $json.email }}");
    await nodes[send.type].execute.call({
      getInputData: () => items,
      getCredentials: async () => ({}),
      getNode: () => send,
      continueOnFail: () => false,
      getNodeParameter: (key, i) =>
        key === "email" ? items[i].json.email : send.parameters[key],
      helpers: {
        httpRequestWithAuthentication: async (auth, req) => {
          assert.equal(auth, "sequenzyApi");
          calls.push(req);
          return { success: true };
        },
      },
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "POST");
    assert.equal(
      calls[0].url,
      "https://api.sequenzy.com/api/v1/subscribers/events",
    );
    assert.deepEqual(calls[0].body, {
      email: "test@example.org",
      event: send.parameters.eventName,
    });
  });
