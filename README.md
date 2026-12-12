# Sequenzy workflows for n8n

Start email sequences from billing, commerce, signup and product events. Each
workflow is inactive on import. The only data sent to Sequenzy is the normalized
email address and the event name below.

## Import a workflow

1. Install the [verified Sequenzy node](https://n8n.io/integrations/sequenzy/) in n8n. Self-hosted users can install `n8n-nodes-sequenzy`.
2. Copy a JSON link below into **Import from URL** in a new n8n workflow, or download the file and choose **Import from File**.
3. Open the sticky note. Connect the trigger and Sequenzy credentials in n8n. Use a Sequenzy key scoped for event tracking. Keep secrets out of the JSON.
4. Configure your sequence in Sequenzy with the exact event name. Keep it paused while testing. Event tracking can create subscribers, trigger other automations and send confirmation emails.
5. Test with your own opted-in address and one record without consent. Only the opted-in address should reach Sequenzy. Review the audience before activating.

## Templates

| Import JSON | Event | Setup |
| --- | --- | --- |
| [Prepare opted-in Calendly invitees for a demo](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/calendly-demo.json) | `demo_booked` | Add a Yes/No booking question named Send me demo emails? The exact answer Yes is required. Rescheduled meetings are skipped. |
| [Celebrate the first project created in PostHog](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/posthog-activation.json) | `first_project_created` | Set up a PostHog HTTP webhook for first_project_created with the shared header. Map person.properties.email and boolean marketing_opt_in. |
| [Welcome new Google Sheets waitlist members](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/sheets-waitlist.json) | `waitlist_joined` | Select a document and sheet with email and consent columns. Only boolean TRUE or the text TRUE counts. Use a fresh sheet to avoid processing old rows. |
| [Send a product care sequence after Shopify fulfillment](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/shopify-fulfillment.json) | `order_fulfilled` | Connect Shopify. Require a fulfilled order and marketing consent. Configure product care tips in Sequenzy. |
| [Start post-purchase education after Shopify payment](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/shopify-purchase.json) | `order_paid` | Connect Shopify and select Orders paid. Only buyers accepting email marketing pass. |
| [Start onboarding after a paid Stripe checkout](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/stripe-checkout.json) | `checkout_paid` | Use Checkout consent collection for promotions. Only paid sessions with explicit opt-in pass. |
| [Thank opted-in customers after a Stripe renewal](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/stripe-renewal.json) | `subscription_renewed` | Set marketing_opt_in to true on the invoice only while the customer consents. First invoices are ignored. |
| [Welcome opted-in Supabase profiles](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/supabase-welcome.json) | `profile_created` | Configure a Supabase Database Webhook for INSERT on public.profiles. Send the shared header and include email and marketing_opt_in columns. |
| [Remind opted-in trial users before expiry](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/trial-ending.json) | `trial_ending` | Call from a trusted daily job with email, marketing_opt_in (boolean), days_left (number) and plan. Send once per account when three days remain. |
| [Nurture opted-in Typeform leads](https://raw.githubusercontent.com/Sequenzy/n8n-workflows/main/templates/typeform-lead.json) | `lead_opted_in` | Select a form. Give its email and Yes/No consent questions the references email and marketing_consent. Keep raw answers enabled. |

## Webhook setup

For the Supabase, PostHog and trial workflows, choose a unique path and create
an n8n Header Auth credential with a randomly generated secret. Send the same
header from the trusted source over HTTPS. Use the test URL when listening
for a test event and the production URL after activation. Never put this
secret or the Sequenzy key in browser code.

Example request bodies, in the same order:

```json
{"type":"INSERT","schema":"public","table":"profiles","record":{"email":"tester@example.com","marketing_opt_in":true}}
```
```json
{"event":{"event":"first_project_created"},"person":{"properties":{"email":"tester@example.com","marketing_opt_in":true}}}
```
```json
{"email":"tester@example.com","marketing_opt_in":true,"days_left":3,"plan":"trial"}
```

## Delivery and privacy

- Use a trusted consent field and recheck current opt-in before enabling a campaign. A checkout or booking by itself does not imply consent.
- Each execution collapses repeated email addresses in its input. Separate deliveries can still repeat. Use a source event ledger for strict deduplication and disable repeat entry for one-time sequences.
- Import only one workflow for a given event if you already use a direct integration. Check your n8n logging and manual execution retention before using customer records.
- To diagnose a skipped item, compare field names, types and casing with the Code node. Review trigger permissions and the event name before retrying.

## Development

Use Node 22 or newer and run `npm install --ignore-scripts --legacy-peer-deps`, then `npm test`.
The tests load each graph with n8n, run its consent filter with synthetic records,
and execute the published Sequenzy node against a mocked HTTP client.
They do not register live triggers or send email.
Edit `build.mjs`, run `npm run build` and commit the regenerated JSON alongside your changes.
