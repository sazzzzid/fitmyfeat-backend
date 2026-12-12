import { afterEach, describe, expect, it, vi } from 'vitest';
import { PasswordResetMailer } from './password-reset-mailer.js';

describe('PasswordResetMailer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refuses to send when the provider is not configured', async () => {
    const mailer = new PasswordResetMailer({ get: () => undefined } as never);
    await expect(
      mailer.send(
        'owner@gym.test',
        'https://app.fitmyfeat.com/reset-password?token=abc',
      ),
    ).rejects.toThrow('Password reset email is not configured');
  });

  it('posts the reset link to Resend', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response('{}', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const mailer = new PasswordResetMailer({
      get: (key: string) =>
        key === 'resendApiKey'
          ? 're_test'
          : 'FitMyFeat <noreply@fitmyfeat.com>',
    } as never);
    await mailer.send(
      'owner@gym.test',
      'https://app.fitmyfeat.com/reset-password?token=abc',
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(
      (init?.headers as Record<string, string> | undefined)?.Authorization,
    ).toBe('Bearer re_test');
    const body = JSON.parse(init?.body as string);
    expect(body.from).toBe('FitMyFeat <noreply@fitmyfeat.com>');
    expect(body.to).toEqual(['owner@gym.test']);
    expect(body.text).toContain(
      'https://app.fitmyfeat.com/reset-password?token=abc',
    );
    expect(body.html).toContain('Reset your password');
    expect(body.html).toContain('30 minutes');
    expect(body.html).toContain(
      'href="https://app.fitmyfeat.com/reset-password?token=abc"',
    );
    expect(body.html).toContain('src="cid:fitmyfeat-logo"');
    expect(body.attachments).toEqual([
      {
        filename: 'shark-logo.png',
        content_type: 'image/png',
        content_id: 'fitmyfeat-logo',
        content: expect.stringMatching(/^iVBORw0KGgo/),
      },
    ]);
  });

  it('escapes the reset link inside the HTML template', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response('{}', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const mailer = new PasswordResetMailer({
      get: (key: string) =>
        key === 'resendApiKey' ? 're_test' : 'from@fitmyfeat.com',
    } as never);
    await mailer.send(
      'owner@gym.test',
      'https://app.fitmyfeat.com/reset-password?token=a<b>&c',
    );
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(body.html).toContain(
      'href="https://app.fitmyfeat.com/reset-password?token=a&lt;b&gt;&amp;c"',
    );
    expect(body.html).not.toContain('token=a<b>');
  });

  it('fails when Resend rejects the message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 422 })),
    );
    const mailer = new PasswordResetMailer({
      get: (key: string) =>
        key === 'resendApiKey' ? 're_test' : 'from@fitmyfeat.com',
    } as never);
    await expect(
      mailer.send(
        'owner@gym.test',
        'https://app.fitmyfeat.com/reset-password?token=abc',
      ),
    ).rejects.toThrow('Password reset email could not be sent');
  });
});
