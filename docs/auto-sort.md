# Automatic sorting

Moves received mail into three folders in every mailbox: **Promociones**, **Redes sociales** and **Notificaciones**. Off until an admin turns it on. For the primary admin.

## Turn it on

Open **Admin → Spam filter → Automatic sorting** and switch on **Sort new mail automatically**. It applies to every mailbox of every account. Folders are created on first use; a folder that already has the same name is reused.

## What goes where

| Folder | Mail |
| --- | --- |
| Redes sociales | Social networks (LinkedIn, Facebook, Instagram, X, TikTok, YouTube…) |
| Notificaciones | Service notices (GitHub, Google, Microsoft, Cloudflare, Stripe…) and machine senders (`no-reply@`, `notifications@`, `alerts@`, `Auto-Submitted`) |
| Promociones | Mail the Promotions classifier marks, and mail with an unsubscribe link or header from a marketing sender |

These stay in the inbox: people you saved or wrote to, replies, mail from this installation's own domains, senders a user moved to Inbox with **Always for <sender>**, and mail a routing rule already filed. Spam and rule actions run first.

Promociones and Redes sociales arrive without a push notification; Notificaciones keep theirs (sign-in codes, alerts). Sorted mail gets no auto-reply.

## Existing mail

**Sort existing mail** walks the inbox of every mailbox in batches of 40. Mail that was never spam-checked (imported mail) is checked first from its stored original and moved to Spam when the owner's filter says so; the rest is sorted. Run it again any time; mail already in a folder is not touched.

## How it is built

`src/lib/auto-sort/auto-sort-utils.ts` (pure rule, `decideAutoSort`), `service.ts` (folders, the switch, the batch), called from `processInboundMessage`. The switch is a `plugin_records` row (`core-auto-sort/settings/default`), so no migration. API: `GET`/`PUT`/`POST /api/admin/auto-sort` (primary admin).

## Related

- [Spam protection](spam-protection.md)
- [Promotions](promotions.md)
