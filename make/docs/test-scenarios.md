# Test scenarios for the Make app review

Make asks for scenarios that use **every module** at least once, run without errors right before
the review request, include **pagination** logs for searches and list RPCs, and **one scenario that
ends in an error**. Logs must not contain personal data, so use a Perpetuus test organization with
fictitious records only.

These scenarios are described step by step (not as blueprints) because a blueprint embeds the
account-specific app name and connection ID. Build them once in the Make test team, run them, and
send their links in the review form.

## Preparation

1. Perpetuus test organization with:
   - a board **Make review** with phases *Lead* (form phase), *Proposal* and *Won*, the tags
     *Hot lead* and *Make*, one custom field per type (text `origem`, number `valor_proposta`,
     select `canal` with options, date `data_visita`, switch `vip`) and one required field in the
     form phase;
   - at least **120 contacts** and **120 cards** on that board (to force two pages of 100 in the
     searches), all fictitious (`teste-001@example.com`, …);
   - two board members.
2. A Perpetuus API key with `crm:write`, valid for 365 days, stored only in the Make connection.
3. In Make: the connection **Perpetuus CRM (Make review)**; check that its label shows
   `Organization (email)`.

## Scenario 1: contact → card → tags → move → task (all actions and triggers)

Run each trigger once with **Run once** after the action steps of scenario 1B created data.

**1A. Actions** (scheduled: on demand)

| # | Module | Settings |
|---|--------|----------|
| 1 | Tools → Set multiple variables | `email = make-review-{{now}}@example.com`, `phone = (11) 98888-{{formatDate(now; "mmss")}}` |
| 2 | Perpetuus CRM → **Create or update a contact** | Email `{{1.email}}`, Phone `{{1.phone}}`, Name `Make Review`, Contact type *Person*, City `São Paulo`, Custom fields `origem = Make` |
| 3 | Perpetuus CRM → **Create or update a contact** | Same email, Name `Make Review (updated)`; expect `created = false`, `matchedBy = email` |
| 4 | Perpetuus CRM → **Create a card** | Board *Make review*, Title `Make Review card`, Contact `{{2.id}}`, Value `1500.50`, Due date `{{addDays(now; 7)}}`, the custom fields that loaded (including the required one), Phase *Proposal* (forces the extra move request) |
| 5 | Perpetuus CRM → **Add tags to a card** | Board *Make review*, Card `{{4.id}}`, Tags *Hot lead*, *Make* |
| 6 | Perpetuus CRM → **Move a card to a phase** | Board *Make review*, Card `{{4.id}}`, Phase *Won*, Reason `Make review` |
| 7 | Perpetuus CRM → **Create a task** | Name `Send the proposal`, Board *Make review*, Card `{{4.id}}`, Due date `{{addDays(now; 1)}}`, Type *Follow-up*, Priority *High*, Assignees one member, Status *pending* (from the board's task statuses) |
| 8 | Perpetuus CRM → **Make an API call** | URL `/tasks/{{7.id}}`, Method `PUT`, Body `{"data": {"taskStatus": "completed"}}` (use the done status of the board) to complete the task for scenario 1B |

Expected: every module succeeds and returns the whole API record (`fieldData`, `contact`,
`currentPhase`, `tags`…) plus the overrides (`id`, `phaseName`, `tagNames`, numeric `value`, parsed
dates); module 4 returns `phaseName = Proposal` and the custom fields in `fields`; module 5 returns both tags in `tagNames` plus the ones the card already had; module 6
returns `phaseName = Won`.

**1B. Triggers** (one scenario per trigger, or one scenario with the trigger and a Tools → Set
variable after it)

| Scenario | Trigger | Settings | Expected after 1A |
|----------|---------|----------|-------------------|
| 1B-1 | **Watch new cards** | Board *Make review*, Limit 10, start *Since specific date* = before 1A | The card of 1A, with `eventId = id` |
| 1B-2 | **Watch cards entering a phase** | Board *Make review*, Phase empty, Limit 10, start before 1A | The card in *Won* (and earlier phases only if a run happened between the moves) |
| 1B-3 | **Watch cards entering a phase** | Board *Make review*, Phase *Won*, Limit 10 | Only cards entering *Won* |
| 1B-4 | **Watch new contacts** | Limit 10, start before 1A | The contact of 1A |
| 1B-5 | **Watch completed tasks** | Board *Make review*, Limit 10, start before 1A | The task completed by module 8 |

Run each trigger a second time without new data: it must return **no bundles** (deduplication).
Then move the card back to *Proposal* and again to *Won* and run 1B-3: the card must trigger again
(new `currentPhaseEnteredAt`).

**1C. Instant triggers** (one scenario each, turned on before 1A)

| Scenario | Trigger | Webhook settings | Expected after 1A |
|----------|---------|------------------|-------------------|
| 1C-1 | **Watch new cards (instant)** | Board *Make review* | Runs right after module 4 with the new card |
| 1C-2 | **Watch cards entering a phase (instant)** | Board *Make review*, Phase empty | One run per phase: the creation (first phase), *Proposal* and *Won*, with `previousPhaseName` |
| 1C-3 | **Watch cards entering a phase (instant)** | Board *Make review*, Phase *Won* | Only the move to *Won* |
| 1C-4 | **Watch new contacts (instant)** | none | Runs right after module 2 with the contact |
| 1C-5 | **Watch new messages** | Board empty (key with `chat:read`) | Runs when the test contact sends a WhatsApp message |
| 1C-6 | **Watch message status updates** | Board empty (key with `chat:read`) | Runs with `delivered` / `read` for a sent message; a failed template (e.g. 131047) runs with `status` failed and `errorCause` / `errorFix` filled |
| 1C-7 | **Watch new conversations** | Board empty (key with `chat:read`) | Runs when a new test contact starts a conversation, with `cardId` filled when the board creates a card |

| 1C-8 | **Watch updated cards**, Changed field *Value* | Board *Make review* | Runs when scenario 4 changes the value, not when it changes the title |
| 1C-9 | **Watch card field changes**, Field `origem` | Board *Make review* | Runs with `oldValue` and `newValue` |
| 1C-10 | **Watch card tag changes** / **Watch card assignee changes** | Board *Make review* | Run with the added and removed items |
| 1C-11 | **Watch updated contacts** / **Watch contact field changes**, Field `city` | none | Run when scenario 4 updates the contact |
| 1C-12 | **Watch new tasks** / **Watch updated tasks** / **Watch completed tasks (instant)** | Board *Make review* | One run each; completing the task does not run *Watch updated tasks* |
| 1C-13 | **Watch contacts entering a segment** / **leaving a segment** | A test segment by city | Run after **Atualizar agora** on the segment in Perpetuus |

Creating the webhook must create a subscription in Perpetuus (**Settings → Webhooks**, origin
*Make*); deleting the webhook in Make must remove it.

## Scenario 2: searches with pagination (end of separate routes)

| # | Module | Settings | Expected |
|---|--------|----------|----------|
| 1 | Perpetuus CRM → **Search contacts** | Search by *Text*, Value `teste`, Limit `150` | up to 150 bundles over two requests (pages of 100) |
| 2 | Perpetuus CRM → **Search contacts** | Search by *Email*, Value one test email | 1 bundle |
| 3 | Perpetuus CRM → **Search contacts** | Search by *Phone*, Value `(11) 98888-…` of scenario 1 | the contact of scenario 1 |
| 4 | Perpetuus CRM → **Search cards** | Board *Make review*, Limit `150` | every card of the board (126 in the test org), two requests in the log |
| 5 | Perpetuus CRM → **Search cards** | Board *Make review*, Title contains `Make Review`, Phase *Won* | the card of scenario 1 |

To see two requests with fewer records, temporarily lower `pagination[pageSize]` in the module
communication of the testing app only (never in the deployed production app).

## Scenario 3: error handling

| # | Module | Settings | Expected error |
|---|--------|----------|----------------|
| 1 | Perpetuus CRM → **Move a card to a phase** | Board *Make review*, Card `does-not-exist`, Phase *Won* | `[404] Not found in Perpetuus: …` (RuntimeError) |
| 2 | Perpetuus CRM → **Create a card** | Board *Make review*, Title only (required form field empty) | `[400] Perpetuus rejected the request: … Details: …` (DataError) |
| 3 | Connection with a revoked key, any module | — | `[401] Invalid or expired Perpetuus API key…` |
| 4 | Connection with a key that only has `crm:read`, **Create a task** | — | `[403] The Perpetuus API key is missing the "crm:write" scope…` |

Keep scenario 3 with module 1 only for the review link (a 401 would stop the scenario).

## Scenario 4: extended actions

Key with `crm:write` and `chat:write`, on the contact (`{{2.id}}`) and card (`{{4.id}}`) of scenario 1.

| Group | Modules | Expected |
|-------|---------|----------|
| Contacts | **Get a contact**, **Update a contact** (City), **Add a note to a contact**, **List activities of a contact**, **List cards of a contact**, **List contacts of a segment** | Only the city changes; the note is the first activity |
| Cards | **Get a card**, **Update a card** (Value, Clear *Due date*, Custom fields `origem`), **Remove tags from a card**, **Add a comment to a card**, **List comments of a card** | The other fields and tags stay as they were |
| Tasks | **Get a task**, **Update a task**, **Complete a task**, **Search tasks** | The task ends in the done status of the board |
| Boards | **Search boards**, **Get the structure of a board**, **Get the report of a board**, **Create a tag** | Phases, custom fields and tags in the structure |
| Quotes and products | **Create a product**, **Search products**, **Create a quote**, **Get a quote**, **Activate a quote**, **Search quotes**, **Download the PDF of a quote** (then Google Drive → Upload a file) | The PDF opens |
| Conversations | **Send a WhatsApp message** (to a contact, then to a conversation), **Send a WhatsApp template** (with two variables), **Send a WhatsApp file**, **Add a note to a conversation**, **Update the status of a conversation**, **Get a conversation**, **Search conversations**, **List conversations of a contact**, **List messages of a conversation** | Use only a test phone number; the note does not reach it |

At the end, on a fictitious card and contact created for this: **Delete a contact** fails with `[400]` while
the contact has the card; **Delete a card** and then **Delete a contact** succeed with `deleted = true`.

Points that only a run in Make can confirm:

- a skipped last request returns its `condition.default` with the IML expressions evaluated (**Remove
  tags from a card** when the card does not have the tag);
- `toCollection` keeps the last value when a key is repeated (template variables, custom fields);
- the `listCardFieldKeys` dropdown loads inside the **Custom fields** list of **Update a card**;
- **Download the PDF of a quote** returns the file on success and the JSON error on a failure;
- **Send a WhatsApp template** shows the message of `response.valid` when the template does not exist.

## RPCs

In the Make web editor, test each RPC with the board of the test organization: `listBoards`,
`listPhases` (*Lead (form)*, *Proposal*, *Won*), `listTags`, `listMembers`, `listCards` and
`listContacts` (up to 300 items, three pages), `listTasks`, `listQuotes`, `listProducts`,
`listSegments`, `listChannels`, `listTemplates` (with a channel), `listConversations`,
`listCardFieldKeys`, and `listCardFields` (one field per type, the form
field marked required).

## Checklist before requesting the review

- [ ] Scenarios 1A, 1B, 1C, 2, 3 and 4 ran on the same day as the request, with logs visible.
- [ ] No real personal data in inputs, outputs or logs; the API key does not appear in any log.
- [ ] Test-only modules and connections deleted from the app.
- [ ] Scenario links and the API documentation link (https://docs.perpetuus.com.br/docs/api) in the review form.
