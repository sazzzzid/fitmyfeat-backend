export const FITMYFEAT_LOGO_CID = 'fitmyfeat-logo';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function passwordResetEmail(resetUrl: string): {
  text: string;
  html: string;
} {
  const safeUrl = escapeHtml(resetUrl);
  return {
    text: `Reset your password: ${resetUrl}\n\nThis link expires in 30 minutes. If you did not ask for this, ignore this email.`,
    html: `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f4f5f7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e7e5e4;border-radius:16px;">
            <tr>
              <td align="center" style="padding:32px 32px 0;">
                <img src="cid:${FITMYFEAT_LOGO_CID}" alt="FitMyFeat" width="220" style="display:block;width:220px;max-width:100%;height:auto;border:0;border-radius:12px;" />
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px 0;font-family:ui-sans-serif,system-ui,sans-serif;font-size:26px;line-height:1.2;font-weight:700;color:#1c1917;">
                Reset your password
              </td>
            </tr>
            <tr>
              <td style="padding:12px 32px 0;font-family:ui-sans-serif,system-ui,sans-serif;font-size:15px;line-height:1.5;color:#44403c;">
                Choose a new password for your gym admin account. This link expires in 30 minutes.
              </td>
            </tr>
            <tr>
              <td style="padding:24px 32px 0;">
                <a href="${safeUrl}" style="display:inline-block;background:#d6ff00;color:#1c1917;text-decoration:none;font-family:ui-sans-serif,system-ui,sans-serif;font-size:15px;font-weight:700;padding:12px 20px;border-radius:10px;">
                  Reset password
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 32px 0;font-family:ui-sans-serif,system-ui,sans-serif;font-size:13px;line-height:1.5;color:#78716c;">
                If the button does not open, copy this link into your browser:<br />
                <a href="${safeUrl}" style="color:#1c1917;word-break:break-all;">${safeUrl}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 32px 32px;font-family:ui-sans-serif,system-ui,sans-serif;font-size:13px;line-height:1.5;color:#a8a29e;">
                If you did not ask for this, ignore this email. Your password will stay the same.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}
