# Perpetuus CRM for Zapier

Official [Zapier](https://zapier.com) integration for [Perpetuus CRM](https://perpetuus.com.br),
built with the [Zapier Platform CLI](https://docs.zapier.com/platform/build-cli/overview)
(`zapier-platform-core` 19.3.0, Node.js 22, CommonJS).

The operations, field keys and outputs follow the shared
[v1 contract](../docs/v1-contract.md), so they match the n8n and Make connectors.

## Contents

- [Operations](#operations)
- [Authentication](#authentication)
- [How the triggers deduplicate](#how-the-triggers-deduplicate)
- [Limits and errors](#limits-and-errors)
- [Development](#development)
- [Publishing](#publishing)

## Operations

| Type | Key | Label | REST calls | Scope |
|------|-----|-------|------------|-------|
| Trigger (instant) | `newCardInstant` | New Card | REST Hook on `card.created` | `crm:read` |
| Trigger (instant) | `cardEnteredPhaseInstant` | Card Entered Phase | REST Hook on `card.created` + `card.phase_changed` | `crm:read` |
| Trigger (instant) | `newContactInstant` | New Contact | REST Hook on `contact.created` | `crm:read` |
| Trigger (instant) | `newMessage` | New Message | REST Hook on `message.received` | `chat:read` |
| Trigger (instant) | `messageStatusUpdated` | Message Status Updated | REST Hook on `message.status_updated` | `chat:read` |
| Trigger (instant) | `conversationCreated` | New Conversation | REST Hook on `conversation.created` | `chat:read` |
| Trigger (instant) | `cardUpdated` | Card Updated | REST Hook on `card.updated` | `crm:read` |
| Trigger (instant) | `cardFieldUpdated` | Card Field Updated | REST Hook on `card.field_updated` | `crm:read` |
| Trigger (instant) | `cardTagsChanged` | Card Tags Changed | REST Hook on `card.tags_changed` | `crm:read` |
| Trigger (instant) | `cardAssigneeChanged` | Card Assignee Changed | REST Hook on `card.assignee_changed` | `crm:read` |
| Trigger (instant) | `contactUpdated` | Contact Updated | REST Hook on `contact.updated` | `crm:read` |
| Trigger (instant) | `contactFieldUpdated` | Contact Field Updated | REST Hook on `contact.field_updated` | `crm:read` |
| Trigger (instant) | `taskCreated` | New Task | REST Hook on `task.created` | `crm:read` |
| Trigger (instant) | `taskUpdated` | Task Updated | REST Hook on `task.updated` | `crm:read` |
| Trigger (instant) | `taskCompletedInstant` | Task Completed | REST Hook on `task.completed` | `crm:read` |
| Trigger (instant) | `contactEnteredSegment` | Contact Entered Segment | REST Hook on `segment.contact_entered` | `crm:read` |
| Trigger (instant) | `contactLeftSegment` | Contact Left Segment | REST Hook on `segment.contact_left` | `crm:read` |
| Trigger (polling, hidden) | `newCard` | New Card (Polling) | `GET /boards/{boardId}/cards` | `crm:read` |
| Trigger (polling, hidden) | `cardEnteredPhase` | Card Entered Phase (Polling) | `GET /boards/{boardId}/cards` | `crm:read` |
| Trigger (polling, hidden) | `newContact` | New Contact (Polling) | `GET /contacts` | `crm:read` |
| Trigger (polling, hidden) | `taskCompleted` | Task Completed (Polling) | `GET /tasks` | `crm:read` |
| Create | `upsertContact` | Create or Update Contact | `POST /contacts/upsert` | `crm:write` |
| Create | `createCard` | Create Card | `POST /boards/{boardId}/cards` (+ `PUT` to move, + `GET`) | `crm:write` |
| Create | `moveCard` | Move Card to Phase | `PUT /boards/{boardId}/cards/{cardId}` + `GET` | `crm:write` |
| Create | `addCardTags` | Add Tags to Card | `GET` + `PUT` + `GET` on the card (merges tags) | `crm:write` |
| Create | `createTask` | Create Task | `POST /tasks` | `crm:write` |
| Create | `updateContact` | Update Contact | `PUT /contacts/{id}` + `GET` | `crm:write` |
| Create | `addContactNote` | Add Note to Contact | `POST /contact-activities/note` | `crm:write` |
| Create | `updateCard` | Update Card | `PUT /boards/{boardId}/cards/{cardId}` + `GET` | `crm:write` |
| Create | `removeCardTags` | Remove Tags From Card | `GET` + `PUT` + `GET` on the card | `crm:write` |
| Create | `addCardComment` | Add Comment to Card | `POST /comments` | `crm:write` |
| Create | `updateTask` | Update Task | `PUT /tasks/{id}` | `crm:write` |
| Create | `completeTask` | Complete Task | `PUT /tasks/{id}` with the done status of the board | `crm:write` |
| Create | `createTag` | Create Tag | `POST /boards/{boardId}/tags` | `crm:write` |
| Create | `createProduct` | Create Product | `POST /products` | `crm:write` |
| Create | `createQuote` | Create Quote | `POST /quotes` + `GET` | `crm:write` |
| Create | `activateQuote` | Activate Quote | `POST /quotes/{id}/activate` + `GET` | `crm:write` |
| Create | `sendMessage` | Send WhatsApp Message | `POST /chat/conversations/{id}/messages` or `/chat/conversations/start` | `chat:write` |
| Create | `sendTemplate` | Send WhatsApp Template | same as Send WhatsApp Message | `chat:write` |
| Create | `sendFile` | Send WhatsApp File | `POST /chat/conversations/{id}/messages/attachments` | `chat:write` |
| Create | `addConversationNote` | Add Internal Note to Conversation | `POST /chat/conversations/{id}/messages` (`private`) | `chat:write` |
| Create | `updateConversationStatus` | Update Conversation Status | `POST /chat/conversations/{id}/status` + `GET` | `chat:write` |
| Create | `deleteCard` | Delete Card | `DELETE /boards/{boardId}/cards/{cardId}` | `crm:write` |
| Create | `deleteContact` | Delete Contact | `DELETE /contacts/{id}` (refused while it has cards) | `crm:write` |
| Create | `apiRequest` | API Request | any route except `DELETE` | depends on the route |
| Search | `findContact` | Find Contact | `GET /contacts` | `crm:read` |
| Search | `findCard` | Find Card | `GET /boards/{boardId}/cards` | `crm:read` |
| Search | `getContact` | Get Contact by ID | `GET /contacts/{id}` | `crm:read` |
| Search | `getCard` | Get Card by ID | `GET /boards/{boardId}/cards/{cardId}` | `crm:read` |
| Search | `findContactCards` | Find Cards of a Contact | `GET /contacts/{id}/linked-cards` | `crm:read` |
| Search | `findContactActivities` | Find Activities of a Contact | `GET /contact-activities` | `crm:read` |
| Search | `findCardComments` | Find Comments of a Card | `GET /comments` | `crm:read` |
| Search | `findTask` | Find Task | `GET /tasks` | `crm:read` |
| Search | `findConversation` | Find Conversation | `GET /chat/conversations-enriched` or `/chat/contacts/{id}/conversations` | `chat:read` |
| Search | `findMessages` | Find Messages of a Conversation | `GET /chat/conversations/{id}/messages` | `chat:read` |
| Search | `findQuote` | Find Quote | `GET /quotes` | `crm:read` |
| Search | `findProduct` | Find Product | `GET /products` | `crm:read` |
| Search | `findBoard` | Find Board | `GET /boards` | `crm:read` |
| Search | `getBoardStructure` | Get Board Structure | `GET /boards/{boardId}/structure` | `crm:read` |
| Search | `getBoardReport` | Get Board Report | `GET /boards/{boardId}/report` | `crm:read` |
| Search | `findSegmentContacts` | Find Contacts in Segment | `POST /segments/{id}/resolve` | `crm:read` |
| Search or create | `findContact` | Find or Create Contact | Find Contact, then Create or Update Contact | both |

Hidden triggers feed the dynamic dropdowns: `boardList`, `phaseList`, `tagList`, `memberList`,
`contactList`, `cardList`, `taskList`, `taskStatusList`, `channelList`, `templateList`,
`conversationList`, `quoteList`, `productList` and `segmentList`. Create Card loads the custom fields of the selected board as
dynamic inputs (`fields__<slug>`, required only for fields of the form phase) and also takes an
**Other Custom Fields** dictionary (`fields`) for boards mapped from a previous step.

**WhatsApp**: Send WhatsApp Message and Send WhatsApp Template go to a conversation, or to a contact
in a channel (the latest conversation there, or a new one). Official WhatsApp only delivers free text
within 24 hours of the last message of the contact; after that, use a template. Templates with a document
header or with variables in the header or in a button are refused. Sends are never retried.

Every result uses the flat canonical objects of the contract (§4 and §11.2). Card custom
fields come in `fields` and contact custom fields in `customFields`; Zapier shows them as
`fields__<slug>` and `customFields__<key>`.

## Authentication

Custom auth with two fields:

- **API Key** (`apiKey`, password): a Perpetuus key starting with `ppt_`. Create it in
  **Settings → API Tokens e MCP → Conectar sua IA (MCP) → Conectar editor → Conectar novo
  editor** with the `crm:write` scope (it includes `crm:read`). The WhatsApp actions also need
  `chat:write` (it includes `chat:read`).
- **API Base URL** (`baseUrl`, optional): defaults to `https://api.perpetuus.com.br/api`.
  Only HTTPS addresses are accepted (validated in `lib/middleware.js`).

The connection test calls `GET /auth/token-info` and the connection label is
`<organization name> (<user email>)`. A `beforeRequest` middleware adds the base URL and
`Authorization: Bearer <key>`; an `afterResponse` middleware turns 401, 403 and 429 into the
canonical messages.

## Instant triggers (REST Hooks)

Since 1.1.0 New Card, Card Entered Phase, New Contact and New Message are REST Hooks. 1.2.0 adds
Message Status Updated and New Conversation, and 1.3.0 the update, task and segment triggers:

- **Subscribe** (Zap turned on): `POST /webhook-subscriptions` with `{ url: targetUrl, events,
  boardId, origin: "zapier", description }`. The subscription `id` and `secret` stay in
  `bundle.subscribeData`.
- **Perform**: checks `X-Perpetuus-Signature` (`sha256=` HMAC of `<timestamp>.<raw body>`,
  5-minute tolerance) and drops anything that does not match, `ping` deliveries, other events
  and the ones left out by the board, phase, field or segment filter. The result is the same object as polling (`id` =
  `eventId`, plus `cardId`/`contactId`/`messageId`, `eventAt`), plus `webhookEventId` and, for
  Card Entered Phase, `previousPhaseId`/`previousPhaseName`.
- **Unsubscribe** (Zap turned off): `DELETE /webhook-subscriptions/{id}` (404 is fine).
- **performList** (Zap editor test): up to 3 real recent records from the polling routes, or
  `GET /webhook-subscriptions/samples?event=…` when the account has none. New Message, Message
  Status Updated, New Conversation and the 1.3.0 triggers always use the samples.

The update, task and segment triggers use the delivery (`webhookEventId`) as `id`, because the same
record changes many times. Writing the same value again never fires an update event. A workflow that writes a value that is
different every time (such as the current time) to the same record triggers itself: filter by field. Segments
are recalculated every 15 minutes when an active automation uses them and within 6 hours otherwise.

The polling triggers keep their keys (`newCard`, `cardEnteredPhase`, `newContact`,
`taskCompleted`) so existing Zaps keep running; they are hidden from new Zaps and labelled "(Polling)".

## How the polling triggers deduplicate

Zapier keeps no cursor for the integration and deduplicates by the `id` of each result, so
every poll reads the newest 100 items (`sort=<field>:desc`) and returns them newest first.
`id` is the contract `eventId`, and the entity id goes in `cardId`, `contactId` or `taskId`.

| Trigger | Sorted by | `id` (`eventId`) | Notes |
|---------|-----------|------------------|-------|
| New Card | `createdAt` | `{cardId}` | |
| Card Entered Phase | `currentPhaseEnteredAt` (`$notNull`) | `{cardId}:{phaseId}:{currentPhaseEnteredAt}` | A re-entry gets a new id and triggers again. New cards count as entering the first phase. Phases skipped between two polls are not seen. |
| New Contact | `createdAt` | `{contactId}` | Only contacts visible to the key owner. |
| Task Completed | `completedAt` (`$notNull`) | `{taskId}:{completedAt}` | Fires on the first completion only (the API keeps the first `completedAt`). |

When more than 100 events happen between two polls, the oldest ones are not seen. The instant
triggers above do not have this limit.

## Limits and errors

- The API allows 120 requests/min per key and 600/min per organization.
- A 429 with `Retry-After` up to 10 seconds is retried inline (at most twice). Longer waits
  raise `ThrottledError` with the `Retry-After` delay and Zapier retries the step later.
- `GET` requests are retried once on 5xx or network errors. `POST`/`PUT` are never retried
  (the REST API has no idempotency key yet).
- Error messages are the canonical English texts of the contract (§3.3).

## Development

Requirements: Node.js 22 (the Zapier runtime) and npm.

```bash
cd zapier
npm ci
npm test            # Jest + nock, no network
npm run validate    # zapier-platform validate: schema + integration checks
```

`npm run validate` works without logging in. The only remaining warning is D026 (manual
validation of the base URL field), which needs a human answer during review: the field only
accepts HTTPS URLs and defaults to production.

Layout:

```text
index.js            App definition (flags, middlewares, operations, search-or-create)
authentication.js   API key auth, test and connection label
lib/                HTTP client, errors, mappers, operations, webhooks, polling, samples
triggers/           Instant triggers, hidden polling triggers and hidden dropdown triggers
creates/            Actions
searches/           Searches
test/               Jest tests with nock
```

## Publishing

Not done yet: the Zapier developer account does not exist. Steps once it does:

1. `npx zapier-platform login` with the Perpetuus developer account (use an
   `@perpetuus.com.br` email; at least one admin must have an email on the app domain).
2. `npx zapier-platform register "Perpetuus CRM"` (creates `.zapierapprc`; commit it).
   Fill in the listing on the developer platform: category, a 1 to 3 sentence description
   starting with "Perpetuus CRM is a…", homepage `https://perpetuus.com.br` and a square
   256×256 PNG logo.
3. `npx zapier-platform push` to upload the version in `package.json` (it runs the build and the checks).
4. Invite beta testers from the developer platform (**Manage → Sharing**) and test every
   trigger, action and search in a live Zap with at least one successful run. Keep those Zaps
   and runs; Zapier may ask for them.
5. Create a non-expiring Perpetuus test account for `integration-testing@zapier.com` with all
   features enabled (no trial limits), and give Zapier the credentials and setup notes.
6. Reach **at least 3 users with live Zaps** using the integration (check S001/S002), then
   submit for publishing from the developer platform. Zapier reviews it, including the D026
   warning above.
7. For new versions: bump `version` in `package.json`, `npx zapier-platform push`, then
   `npx zapier-platform promote <version>` and `npx zapier-platform migrate` for existing users.
