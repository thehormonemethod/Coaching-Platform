-- 008: client agreement, signed before paying
alter table public.packages add column if not exists agreement text;
alter table public.invites add column if not exists signed_name text;
alter table public.invites add column if not exists signed_at timestamptz;
alter table public.invites add column if not exists signed_ip text;
alter table public.invites add column if not exists agreement_text text;
alter table public.invites add column if not exists share_consent boolean not null default false;

-- Put the plain-English agreement on the 1:1 package, and match its email wording to it
update public.packages
set agreement = coalesce(agreement, $agr$## The Hormone Method: 1:1 Coaching Agreement

This agreement is between **Sammie Marfell**, trading as The Hormone Method (ABN 60 223 281 049, Brisbane, Queensland), and **you**, the client named when you sign.

It starts on the day you sign it. Please read it all before you sign. If anything is unclear, message Sammie first.

## 1. What you get

- An intake and health history review when you start
- Personalised nutrition and training programs in the app
- Supplement and lifestyle recommendations
- An in-depth check-in every 2 weeks, with a personal video or voice reply from Sammie
- If you choose, a short accountability check-in in the weeks in between. Sammie may reply, but a reply isn't guaranteed
- Message and voice support in the app or by email during business hours: 9am to 5pm Monday to Friday and 8am to 11am Saturday (Brisbane time), not on Queensland public holidays

Messages sent outside business hours get a reply on the next business day. Big questions may be answered at your next check-in. Coaching questions go through the app or email, not social media.

Hormone testing isn't included. You can buy it separately, and Sammie will tell you the price and terms first.

## 2. Fees and payment

- The fee is **$87.50 a week** (including GST if it applies), paid weekly in advance.
- It's taken automatically from your card through Stripe on the same day each week, starting the day you sign. You authorise these payments until this agreement ends.
- If a payment fails, Sammie will let you know and you have 7 days to pay it. After that, coaching may be paused until you're up to date. The fees for your minimum term still apply.

## 3. Minimum term: 12 weeks

You're committing to at least 12 weeks. If you stop early, the rest of the 12 weeks is still charged on the usual weekly schedule, unless Sammie agrees otherwise in writing. After 12 weeks, coaching carries on week to week.

## 4. Cancelling

- **You:** give 30 days' notice by email or app message. Coaching and payments continue during those 30 days. If you give notice during your first 12 weeks, it ends on whichever is later: the end of the 12 weeks, or 30 days after your notice.
- **Sammie** can end it straight away if a payment is more than 7 days overdue, or if you're abusive, threatening or disrespectful.
- **Sammie** can also end it for any other reason with 14 days' notice. Then you won't be charged after it ends, and you'll be refunded for anything paid for coaching you didn't get.

## 5. Pausing

You can pause for up to 2 weeks at a time with 7 days' notice. You aren't charged while paused, and your minimum term moves out by the same time. In an emergency, Sammie may skip the notice period.

## 6. Refunds

Fees aren't refundable once coaching starts. It starts when your intake, onboarding or programs are delivered. Hormone tests aren't refundable once ordered. Nothing here takes away your rights under Australian Consumer Law.

## 7. Your health

- Sammie has a Bachelor of Exercise and Sport Science and is a certified women's health nutritionist and personal trainer. She is not a doctor, dietitian, psychologist or other registered health practitioner.
- Coaching is education and lifestyle support. It isn't medical advice and doesn't diagnose, treat, cure or prevent any condition.
- Check with your doctor before you start, and before changing your diet, exercise or supplements, especially if you're pregnant, trying to conceive, breastfeeding or on medication.
- Never stop or change a prescribed medication or treatment without your doctor.
- This isn't an emergency service. In an emergency, call 000.

## 8. Your part

- Everything you tell Sammie is true and complete. You'll let her know straight away about any medical condition, injury, medication, pregnancy or change in your health.
- You take part by choice and you're responsible for your own health, safety and decisions. If anything causes pain or discomfort, stop and tell Sammie.
- Results depend on you and your circumstances, so no particular result is guaranteed.

## 9. Liability

As far as the law allows:

- You release Sammie from claims for injury, illness, loss or damage from taking part, unless it was caused by her negligence.
- Sammie's total liability is limited to the fees you paid in the 12 weeks before the claim.
- Sammie isn't liable for indirect or consequential loss.

## 10. Sharing your results

Sammie will always ask before sharing your results, progress or feedback. If you tick the optional box when you sign, you're saying yes to her sharing them for marketing, using your first name only or no name. You can take this back any time by email.

## Signing

By ticking "I've read and agree" and typing your full name, you confirm you've read, understood and agree to this agreement. You'll be emailed a signed copy.$agr$),
    email_terms = array_replace(email_terms, '3 month minimum', '12 week minimum')
where name = '1:1 Coaching';
