# EsportingHQ auth emails

Branded templates for Supabase Auth. Regenerate with `python3 docs/email-templates/build.py`.

Paste each file into Supabase > Authentication > Emails > Templates (the Subject goes in the subject box):

| Supabase template | File | Subject |
| --- | --- | --- |
| Confirm sign up | confirm-signup.html | Confirm your email |
| Invite user | invite-user.html | You've been invited to EsportingHQ |
| Magic link or OTP | magic-link.html | Your EsportingHQ sign-in link |
| Change email address | change-email.html | Confirm your new email address |
| Reset password | reset-password.html | Reset your EsportingHQ password |
| Reauthentication | reauthentication.html | Your EsportingHQ confirmation code |

The logo is loaded from https://esportinghq.com/email/logo.png (public/email/logo.png), so it only shows once that file is deployed.

## Landing in spam
- In Resend, check the domain shows Verified for DKIM and SPF.
- Add a DMARC record in Spaceship: TXT, host `_dmarc`, value `v=DMARC1; p=none; rua=mailto:YOU@yourmail.com`.
- Send from a real name (`EsportingHQ <no-reply@esportinghq.com>`). New domains build reputation over a few days, and marking "Not spam" helps.

Note: the Reset password template links to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`. This is checked on the server, so the link works in any browser or device. Site URL in Supabase must be https://esportinghq.com.
