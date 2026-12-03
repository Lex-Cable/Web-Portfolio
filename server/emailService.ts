import { google } from 'googleapis';

export interface ContactEmailResult {
  emailDelivered: boolean;
  acknowledgementSent: boolean;
  mode: 'gmail' | 'stored_only';
  note: string;
}

const ADMIN_EMAIL =
  process.env.ADMIN_EMAIL || 'jaccie.wambui26@gmail.com';

function getGmailConfig() {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  const senderEmail = process.env.GMAIL_SENDER_EMAIL;

  if (!clientId || !clientSecret || !refreshToken || !senderEmail) {
    return null;
  }

  return { clientId, clientSecret, refreshToken, senderEmail };
}

export function isGmailConfigured(): boolean {
  return Boolean(getGmailConfig());
}

function encodeSubject(subject: string): string {
  return `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
}

function safeHeader(value: string): string {
  return value.replace(/[\r\n]/g, ' ').trim();
}

async function sendWithGmail(params: {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}): Promise<string | undefined> {
  const config = getGmailConfig();

  if (!config) {
    throw new Error('Gmail API is not configured on the server.');
  }

  const auth = new google.auth.OAuth2(
    config.clientId,
    config.clientSecret,
  );

  auth.setCredentials({
    refresh_token: config.refreshToken,
  });

  const gmail = google.gmail({
    version: 'v1',
    auth,
  });

  const headers = [
    `From: ${config.senderEmail}`,
    `To: ${safeHeader(params.to)}`,
    `Subject: ${encodeSubject(params.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];

  if (params.replyTo) {
    headers.push(`Reply-To: ${safeHeader(params.replyTo)}`);
  }

  const message = [
    ...headers,
    '',
    Buffer.from(params.text, 'utf8').toString('base64'),
  ].join('\r\n');

  const raw = Buffer.from(message, 'utf8').toString('base64url');

  const response = await gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw },
  });

  return response.data.id || undefined;
}

export async function sendContactEmail(params: {
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
}): Promise<ContactEmailResult> {
  if (!isGmailConfigured()) {
    return {
      emailDelivered: false,
      acknowledgementSent: false,
      mode: 'stored_only',
      note: 'Message saved in the private Admin Inbox. Configure Gmail API credentials to enable email notifications.',
    };
  }

  await sendWithGmail({
    to: ADMIN_EMAIL,
    replyTo: params.senderEmail,
    subject: `[Portfolio Inquiry] ${params.subject}`,
    text:
      `From: ${params.senderName} <${params.senderEmail}>\n` +
      `Subject: ${params.subject}\n\n${params.message}`,
  });

  let acknowledgementSent = false;

  try {
    await sendWithGmail({
      to: params.senderEmail,
      subject: `Thank you for your message — ${params.subject}`,
      text:
        `Hello ${params.senderName},\n\n` +
        `Thank you for reaching out via my portfolio. ` +
        `I have received your message regarding "${params.subject}" ` +
        `and will respond as soon as possible.\n\n` +
        `Best regards,\nJacinta Wambui Waweru\nFull-Stack Developer`,
    });

    acknowledgementSent = true;
  } catch (error) {
    console.error('Contact acknowledgement email failed:', error);
  }

  return {
    emailDelivered: true,
    acknowledgementSent,
    mode: 'gmail',
    note: 'Message forwarded to Jacinta Wambui Waweru.',
  };
}

export async function sendContactReply(params: {
  senderName: string;
  senderEmail: string;
  subject: string;
  reply: string;
}): Promise<void> {
  await sendWithGmail({
    to: params.senderEmail,
    replyTo: ADMIN_EMAIL,
    subject: params.subject.startsWith('Re:')
      ? params.subject
      : `Re: ${params.subject}`,
    text:
      `Hello ${params.senderName},\n\n` +
      `${params.reply.trim()}\n\n` +
      `Best regards,\nJacinta Wambui Waweru\nFull-Stack Developer`,
  });
}