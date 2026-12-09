## 1.2.0 (unreleased)

- Two new instant triggers (REST Hooks, `chat:read` scope, board optional):
  - **Message Status Updated** (`messageStatusUpdated`): a WhatsApp message you sent was delivered, read or failed. On `failed` the result has the Meta error and its Portuguese explanation (`errorCode`, `errorCategory`, `errorFault`, `errorRetryable`, `errorCause`, `errorFix`). `id` / `eventId` is `<message id>:<status>`.
  - **New Conversation** (`conversationCreated`): a conversation started, with the card the board created (card keys are empty when none) and the ad tracking keys when it came from an ad.
- WhatsApp contacts without a phone number: contact results gain `whatsappUserId` and `whatsappUsername`; card, New Message, Message Status Updated and New Conversation results gain `contactWhatsappUserId` and `contactWhatsappUsername`.
- New Message gains `interactiveReplyId`, `interactiveReplyTitle`, `interactiveReplyType` and `interactiveReplySource` (null for a plain message) when the contact taps a WhatsApp button or list option.
- Requires the Perpetuus API 1.3.0. Existing Zaps are not affected (only new keys).

## 1.1.0

- Instant triggers (REST Hooks on the Perpetuus webhook API): New Card, Card Entered Phase, New Contact and New Message (new, needs the `chat:read` scope). Deliveries are verified with the HMAC signature.
- The polling triggers New Card, Card Entered Phase and New Contact are hidden for new Zaps and labelled "(Polling)"; existing Zaps keep working unchanged.
- Contact type mapping also accepts `person`/`company`.

## 1.0.0

- First version: polling triggers, create/update actions, searches and dynamic dropdowns.
