import { readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FITMYFEAT_LOGO_CID,
  passwordResetEmail,
} from './password-reset-email.js';

@Injectable()
export class PasswordResetMailer {
  constructor(private readonly config: ConfigService) {}

  async send(to: string, resetUrl: string): Promise<void> {
    const apiKey = this.config.get<string>('resendApiKey');
    const from = this.config.get<string>('mailFrom');
    if (!apiKey || !from) {
      throw new Error('Password reset email is not configured');
    }
    const message = passwordResetEmail(resetUrl);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: 'Reset your FitMyFeat password',
        text: message.text,
        html: message.html,
        attachments: [
          {
            filename: 'shark-logo.png',
            content_type: 'image/png',
            content_id: FITMYFEAT_LOGO_CID,
            content: readFileSync(
              new URL('./assets/shark-logo.png', import.meta.url),
            ).toString('base64'),
          },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error('Password reset email could not be sent');
    }
  }
}
