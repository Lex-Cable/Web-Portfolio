type ResendEmailPayload = {
  id?: string;
  message?: string;
  error?: string;
};

export interface ContactEmailResult {
  emailDelivered: boolean;
  acknowledgementSent: boolean;
  mode: 'resend' | 'stored_only';
  note: string;
}

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'jaccie.wambui26@gmail.com';
const DEFAULT_FROM_EMAIL = 'onboarding@resend.dev';

function getResendConfig() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;

  return {
    apiKey,
    from: process.env.RESEND_FROM_EMAIL || DEFAULT_FROM_EMAIL,
  };
}

async function sendWithResend(params: {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}): Promise<string | undefined> {
  const config = getResendConfig();
  if (!config) {
    throw new Error('Email sending is not configured. Add RESEND_API_KEY to the server environment.');
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: config.from,
      to: [params.to],
      subject: params.subject,
      text: params.text,
      ...(params.replyTo ? { reply_to: params.replyTo } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });

  const result = (await response.json().catch(() => ({}))) as ResendEmailPayload;
  if (!response.ok) {
    const detail = result.message || result.error || `HTTP ${response.status}`;
    throw new Error(`Resend could not send the email: ${detail}`);
  }

  return result.id;
}

export async function sendContactEmail(params: {
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
}): Promise<ContactEmailResult> {
  if (!getResendConfig()) {
    return {
      emailDelivered: false,
      acknowledgementSent: false,
      mode: 'stored_only',
      note: 'Message saved in the private Admin Inbox. Configure RESEND_API_KEY to enable email notifications.',
    };
  }

  await sendWithResend({
    to: ADMIN_EMAIL,
    replyTo: params.senderEmail,
    subject: `[Portfolio Inquiry] ${params.subject}`,
    text: `From: ${params.senderName} <${params.senderEmail}>\nSubject: ${params.subject}\n\n${params.message}`,
  });

  let acknowledgementSent = false;
  try {
    await sendWithResend({
      to: params.senderEmail,
      subject: `Thank you for your message — ${params.subject}`,
      text: `Hello ${params.senderName},\n\nThank you for reaching out via my portfolio. I have received your message regarding "${params.subject}" and will respond as soon as possible.\n\nBest regards,\nJacinta Wambui Waweru\nFull-Stack Developer`,
    });
    acknowledgementSent = true;
  } catch (error) {
    // The admin notification has already been delivered; acknowledgement failure is non-fatal.
    console.error('Contact acknowledgement email failed:', error);
  }

  return {
    emailDelivered: true,
    acknowledgementSent,
    mode: 'resend',
    note: 'Message forwarded to Jacinta Wambui Waweru.',
  };
}

export async function sendContactReply(params: {
  senderName: string;
  senderEmail: string;
  subject: string;
  reply: string;
}): Promise<void> {
  await sendWithResend({
    to: params.senderEmail,
    replyTo: ADMIN_EMAIL,
    subject: params.subject.startsWith('Re:') ? params.subject : `Re: ${params.subject}`,
    text: `Hello ${params.senderName},\n\n${params.reply.trim()}\n\nBest regards,\nJacinta Wambui Waweru\nFull-Stack Developer`,
  });
}
