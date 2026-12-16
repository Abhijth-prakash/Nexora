const supportEmail = "nexorastorekerala@gmail.com";
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = text => text.replace(/[&<>"']/g, character => entities[character]);

function concernReply({ username, message, concernType }) {
  const text = [
    "NEXORA CUSTOMER SUPPORT",
    `Hi ${username},`,
    `Thank you for contacting Nexora regarding your concern (${concernType}).`,
    message,
    `If you have any additional questions, contact us at ${supportEmail}.`,
    "Best regards,\nNexora Customer Support Team",
  ].join("\n\n");

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#f6f5f4;color:#1e293b;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f5f4">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff">
<tr><td style="padding:24px;color:#fff;background:#a83d1d;font-size:19px;font-weight:bold">Nexora Customer Support</td></tr>
<tr><td style="padding:24px;font-size:16px;line-height:1.6">
<p style="margin:0 0 16px">Hi ${escapeHtml(username)},</p>
<p style="margin:0 0 16px">Thank you for contacting Nexora regarding your concern (${escapeHtml(concernType)}).</p>
<p style="margin:0 0 16px;padding:16px;background:#fff6f0;overflow-wrap:anywhere;word-break:break-word">${escapeHtml(message).replace(/\r\n|\r|\n/g, "<br>")}</p>
<p style="margin:0">If you have any additional questions, contact us at <a style="color:#a83d1d" href="mailto:${supportEmail}">${supportEmail}</a>.</p>
</td></tr>
<tr><td style="padding:20px 24px;background:#f8fafc;color:#475569;font-size:14px;line-height:1.5">Best regards,<br>Nexora Customer Support Team</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { text, html };
}

module.exports = { concernReply, supportEmail };
