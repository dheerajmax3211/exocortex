# Launch plan

**The product:** we get old, but our memories should not. Exocortex remembers everything you
write or say, finds it again the way a person does, and slowly learns to answer as you would.

## Who pays, and why they come back
- **First buyers:** people in the US, UK, Canada, Australia and Europe who already pay to keep a life
  story (StoryWorth, Remento) or a private diary (Day One). This is a judgement, not yet proven.
- **What they pay for:** the paid plan, $39 a year (`src/lib/price.ts`).
- **Why they return:** one small question a day on the You page, with a guess sealed before they
  answer, and old memories that come back when something reminds the app of them.
- **What is different:** it shows how often its guesses about you are right, beside luck. It is
  worked out on the device. We found no diary or life-story product that shows this.

## The money, worked out
Goal: $40,000 to $60,000 a year. $39 less a 15% store fee is about $33.

| | $40,000 | $60,000 |
|---|---|---|
| People paying | about 1,210 | about 1,810 |
| Downloads needed if 2.1% pay (reported middle result for free apps) | about 57,000 | about 86,000 |
| Downloads needed if 10.7% pay (reported middle result when payment comes first) | about 11,000 | about 17,000 |

**Verdict: worth building only if** people are asked to pay early (a free trial, then the yearly
price) or something else brings in tens of thousands of downloads. Free for ever, with syncing as
the only reason to pay, is unlikely to reach the goal. Nobody has paid yet, so all of this is a plan.

## Before the first stranger uses it
1. Run `supabase/migrations/028_close_cross_account_access.sql`, then `029_commercial_billing_and_calendar.sql`,
   in the Supabase SQL editor. Until 028 is run, one account can reach another account's memories.
2. Check that it closed. This must answer 401 or 42501, never 200:
```bash
curl -i -X POST "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/rpc/search_entities" -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" -H "Authorization: Bearer $NEXT_PUBLIC_SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{"p_query":"test","p_user_id":"00000000-0000-0000-0000-000000000000"}'
```
3. Host the website and fill in the settings listed in `.env.example`.
4. Sign-in: switch on Apple, Google and phone in Supabase (Authentication, Providers), then set
   `NEXT_PUBLIC_SIGN_IN_WAYS=apple,google,phone`. Buttons appear only for the ways listed there.
5. Payments on the website: a yearly $39 price in `STRIPE_PRO_PRICE_ID`, with the webhook at
   `/api/billing/webhook`. Stripe takes new accounts from India by invitation only; if the business
   is registered there, choose a seller of record instead.
6. Payments in the phone apps are not built. The stores require their own payment system for this.
7. Apple and Google developer accounts, a support address, and a try on a real iPhone and Android phone.

## The first 30 people
1. Give it to 30 people who are not friends. Ask them to answer one question a day for 30 days.
2. Watch two numbers: how many still answer on day 30, and whether the guesses beat luck for them.
   So far the guesses have been measured only on invented people.
3. Go on if at least 10 of the 30 still answer on day 30 and at least 5 pay. Otherwise ask why
   before building more.

## What may be said, and what may not
- Yes: "It remembers everything you tell it." "It learns to guess what you would say, and shows how often it is right."
- No: that it is alive, conscious, a second you, or a treatment for memory loss.
