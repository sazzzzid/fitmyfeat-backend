import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { MarketplaceSellerService } from './marketplace-seller.service.js';

const GYM = '11111111-1111-4111-8111-111111111111';
const OWNER = '33333333-3333-4333-8333-333333333333';
const NEXT_OWNER = '44444444-4444-4444-8444-444444444444';

const profile = {
  sellerDisplayName: 'Iron Desk',
  businessName: 'Iron Works',
  contactNumber: '9876543210',
  address: '1 Main Street',
  upiId: 'iron@okbank',
  beneficiaryName: 'Iron Works',
  paymentInstruction: 'Pay in the UPI app',
  pickupLocation: 'Front desk',
  pickupTiming: '7am to 9pm',
  returnPolicy: 'Unopened items within 7 days',
  grievanceContact: '9876543210',
};

describe('MarketplaceSellerService', () => {
  const db = fakeSellerDb();
  const service = new MarketplaceSellerService(db as unknown as PrismaService);

  beforeEach(() => {
    db.reset();
    db.gyms.set(GYM, { id: GYM, ownerId: OWNER, status: 'active', gymName: 'Iron Works' });
  });

  it('rejects an invalid UPI id before saving', async () => {
    await expect(service.save(OWNER, { ...profile, upiId: 'bad id' })).rejects.toThrow(
      'Marketplace seller profile is not valid',
    );
    expect(db.profiles.size).toBe(0);
  });

  it('does not activate until a QR code has been uploaded and tested', async () => {
    const saved = await service.save(OWNER, profile);
    expect(saved.status).toBe('pending_setup');
    await expect(service.activate(OWNER, {})).rejects.toThrow('UPI QR code is required');
    db.profiles.get(GYM)!.qrStoredName = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png';
    await expect(service.activate(OWNER, {})).rejects.toThrow(
      'UPI QR code must be tested before activation',
    );
    db.profiles.get(GYM)!.qrTestedAt = new Date();
    db.profiles.get(GYM)!.qrTestResult = 'match';
    const active = await service.activate(OWNER, {});
    expect(active.status).toBe('active');
    expect(active.upiReservationsEnabled).toBe(true);
  });

  it('returns an active profile to pending setup when the UPI id changes', async () => {
    await service.save(OWNER, profile);
    const row = db.profiles.get(GYM)!;
    row.qrStoredName = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png';
    row.qrTestedAt = new Date();
    row.qrTestResult = 'match';
    row.status = 'active';
    const updated = await service.save(OWNER, { ...profile, upiId: 'new@okbank' });
    expect(updated.status).toBe('pending_setup');
    expect(updated.qrTested).toBe(false);
    expect(updated.upiId).toBe('new@okbank');
  });

  it('requires the new gym owner to authorize payment-profile changes', async () => {
    await service.save(OWNER, profile);
    db.gyms.get(GYM)!.ownerId = NEXT_OWNER;
    await expect(service.save(NEXT_OWNER, profile)).rejects.toBeInstanceOf(ConflictException);
    const authorized = await service.save(NEXT_OWNER, { ...profile, authorize: true });
    expect(authorized.authorizationRequired).toBe(false);
    expect(db.profiles.get(GYM)?.authorizedOwnerId).toBe(NEXT_OWNER);
  });

  it('disables UPI reservations without deleting the profile', async () => {
    await service.save(OWNER, profile);
    const row = db.profiles.get(GYM)!;
    row.status = 'active';
    row.qrStoredName = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png';
    row.qrTestedAt = new Date();
    const disabled = await service.disable(OWNER, {});
    expect(disabled.status).toBe('disabled');
    expect(disabled.upiReservationsEnabled).toBe(false);
    expect(db.profiles.size).toBe(1);
  });
});

interface ProfileRow {
  gymId: string;
  status: 'pending_setup' | 'active' | 'disabled';
  sellerDisplayName: string;
  businessName: string;
  contactNumber: string;
  address: string;
  upiId: string;
  beneficiaryName: string;
  paymentInstruction: string;
  pickupLocation: string;
  pickupTiming: string;
  returnPolicy: string;
  grievanceContact: string;
  qrStoredName: string | null;
  qrTestedAt: Date | null;
  qrTestResult: string | null;
  qrMismatchConfirmed: boolean;
  authorizedOwnerId: string;
}

function fakeSellerDb() {
  const gyms = new Map<string, { id: string; ownerId: string; status: string; gymName: string }>();
  const profiles = new Map<string, ProfileRow>();
  const changes: Array<{ action: string; reason: string }> = [];
  const store = {
    gyms,
    profiles,
    changes,
    gym: {
      findUnique: async ({ where }: { where: { ownerId?: string } }) =>
        [...gyms.values()].find((gym) => gym.ownerId === where.ownerId) ?? null,
    },
    marketplaceSellerProfile: {
      findUnique: async ({ where }: { where: { gymId: string } }) => profiles.get(where.gymId) ?? null,
      create: async ({ data }: { data: ProfileRow }) => {
        profiles.set(data.gymId, { ...data });
        return profiles.get(data.gymId)!;
      },
      update: async ({ where, data }: { where: { gymId: string }; data: Partial<ProfileRow> }) => {
        const row = profiles.get(where.gymId);
        if (!row) {
          throw new Error('missing profile');
        }
        Object.assign(row, data);
        return row;
      },
    },
    marketplaceChange: {
      create: async ({ data }: { data: { action: string; reason: string } }) => {
        changes.push({ action: data.action, reason: data.reason });
        return { id: randomUUID(), ...data };
      },
    },
    reset() {
      gyms.clear();
      profiles.clear();
      changes.length = 0;
    },
  };
  return {
    ...store,
    $transaction: async <T>(callback: (tx: typeof store) => Promise<T>) => callback(store),
  };
}
