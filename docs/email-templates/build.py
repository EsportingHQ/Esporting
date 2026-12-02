"""Builds the EsportingHQ auth emails for Supabase (Authentication > Emails > Templates).
Run: python3 docs/email-templates/build.py   (writes the .html files next to this script)
"""
import os

BG, CARD, LINE, PINK, TEXT, MUTED = '#000000', '#0A0A0A', '#26262B', '#FF1F6D', '#FAFAFA', '#A1A1AA'
LOGO = 'https://esportinghq.com/email/logo.png'
FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif"


def button(label, url):
    return f'''<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px;"><tr>
<td align="center" bgcolor="{PINK}" style="border-radius:8px;">
<a href="{url}" target="_blank" style="display:inline-block;padding:14px 32px;font-family:{FONT};font-size:14px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#FFFFFF;text-decoration:none;border-radius:8px;">{label}</a>
</td></tr></table>'''


def code_box(code):
    return f'''<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px;"><tr>
<td align="center" bgcolor="#111114" style="border:1px solid {LINE};border-radius:8px;padding:16px 28px;font-family:'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:{TEXT};">{code}</td>
</tr></table>'''


def page(preheader, title, intro_html, action_html, small_html):
    return f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>{title}</title></head>
<body style="margin:0;padding:0;background:{BG};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:{BG};">{preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{BG}" style="background:{BG};">
<tr><td align="center" style="padding:36px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
    <tr><td align="center" style="padding:0 0 24px;">
      <a href="https://esportinghq.com" target="_blank"><img src="{LOGO}" width="190" alt="EsportingHQ" style="display:block;border:0;height:auto;width:190px;"></a>
    </td></tr>
    <tr><td bgcolor="{CARD}" style="background:{CARD};border:1px solid {LINE};border-radius:12px;padding:36px 32px;font-family:{FONT};">
      <div style="height:3px;width:44px;background:{PINK};border-radius:2px;margin:0 0 22px;"></div>
      <h1 style="margin:0 0 14px;font-family:{FONT};font-size:22px;line-height:1.25;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:{TEXT};">{title}</h1>
      <div style="font-family:{FONT};font-size:15px;line-height:1.65;color:#D4D4D8;">{intro_html}</div>
      {action_html}
      <div style="font-family:{FONT};font-size:12px;line-height:1.6;color:{MUTED};margin-top:22px;">{small_html}</div>
    </td></tr>
    <tr><td align="center" style="padding:22px 12px 0;font-family:{FONT};font-size:11px;line-height:1.7;color:#71717A;">
      Live scores. Every game.<br>
      <a href="https://esportinghq.com" style="color:{MUTED};text-decoration:underline;">esportinghq.com</a> &nbsp;·&nbsp;
      <a href="https://esportinghq.com/terms" style="color:{MUTED};text-decoration:underline;">Terms</a> &nbsp;·&nbsp;
      <a href="https://esportinghq.com/privacy" style="color:{MUTED};text-decoration:underline;">Privacy</a><br>
      You received this because of activity on your EsportingHQ account.
    </td></tr>
  </table>
</td></tr></table>
</body></html>
'''


URL = '{{ .ConfirmationURL }}'
FALLBACK = f'Button not working? Copy this link into your browser:<br><a href="{URL}" style="color:{PINK};word-break:break-all;">{URL}</a>'

TEMPLATES = {
  'confirm-signup': ('Confirm your email', page(
      'Confirm your email to start following live esports.',
      'Confirm your email',
      'Welcome to EsportingHQ. Confirm your email address to activate your account and start following live matches, teams and competitions.',
      button('Confirm email', URL),
      "If you did not sign up, you can ignore this email.<br><br>" + FALLBACK)),
  'invite-user': ("You've been invited to EsportingHQ", page(
      'You have been invited to join EsportingHQ.',
      "You're invited",
      "You have been invited to join EsportingHQ. Accept the invite to set your password and get started.",
      button('Accept invite', URL),
      "This invite was sent by the EsportingHQ team. If you were not expecting it, you can ignore this email.<br><br>" + FALLBACK)),
  'magic-link': ('Your EsportingHQ sign-in link', page(
      'Use this link to sign in to EsportingHQ.',
      'Sign in to EsportingHQ',
      'Tap the button to sign in. This link works once and expires soon.',
      button('Sign in', URL),
      "If you did not ask to sign in, you can ignore this email.<br><br>" + FALLBACK)),
  'change-email': ('Confirm your new email address', page(
      'Confirm your new email address for EsportingHQ.',
      'Confirm your new email',
      'You asked to change your EsportingHQ email from <strong style="color:#FAFAFA;">{{ .Email }}</strong> to <strong style="color:#FAFAFA;">{{ .NewEmail }}</strong>. Confirm to finish the change.',
      button('Confirm new email', URL),
      "If you did not request this, secure your account by resetting your password.<br><br>" + FALLBACK)),
  'reset-password': ('Reset your EsportingHQ password', page(
      'Reset your EsportingHQ password.',
      'Reset your password',
      'We got a request to reset the password for your EsportingHQ account. Tap the button to choose a new one.',
      button('Reset password', '{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery'),
      "This link expires soon and works once. If you did not ask for this, ignore this email and your password stays the same.<br><br>" + FALLBACK)),
  'reauthentication': ('Your EsportingHQ confirmation code', page(
      'Your EsportingHQ confirmation code.',
      'Confirm it is you',
      'Enter this code to confirm a sensitive change on your account.',
      code_box('{{ .Token }}'),
      "The code expires soon. If you did not ask for it, change your password.")),
}

here = os.path.dirname(os.path.abspath(__file__))
subjects = []
for name, (subject, html) in TEMPLATES.items():
    with open(os.path.join(here, f'{name}.html'), 'w') as f:
        f.write(html)
    subjects.append(f'{name}: {subject}')
print('\n'.join(subjects))
