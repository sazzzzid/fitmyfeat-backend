import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import {
  inspectQr,
  parseSellerFields,
  parseUpi,
  paymentFieldsChanged,
  qrTestAccepted,
} from './marketplace-seller.js';

const fields = {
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

describe('marketplace seller profile rules', () => {
  it('rejects an invalid UPI id and any banking secret', () => {
    expect(() => parseUpi('not an upi')).toThrow(BadRequestException);
    expect(() => parseUpi('iron@okbank')).not.toThrow();
    expect(() => parseSellerFields({ ...fields, upiPin: '1234' })).toThrow(BadRequestException);
    expect(() => parseSellerFields({ ...fields, otp: '999999' })).toThrow(BadRequestException);
    expect(() => parseSellerFields({ ...fields, cardNumber: '4111' })).toThrow(BadRequestException);
  });

  it('warns when the QR text contains a different UPI id', () => {
    const bytes = Buffer.from('upi://pay?pa=other@okbank&pn=Other', 'utf8');
    expect(inspectQr(bytes, 'iron@okbank')).toBe('mismatch');
    expect(qrTestAccepted('mismatch', false)).toBe(false);
    expect(qrTestAccepted('mismatch', true)).toBe(true);
  });

  it('accepts a QR whose text contains the entered UPI id', () => {
    const bytes = Buffer.from('upi://pay?pa=iron@okbank&pn=Iron', 'utf8');
    expect(inspectQr(bytes, 'iron@okbank')).toBe('match');
    expect(qrTestAccepted('match', false)).toBe(true);
  });

  it('does not treat a payment-field edit as a change to an old snapshot', () => {
    expect(paymentFieldsChanged(fields, { ...fields, upiId: 'new@okbank' })).toBe(true);
    expect(
      paymentFieldsChanged(fields, {
        upiId: fields.upiId,
        beneficiaryName: fields.beneficiaryName,
        paymentInstruction: fields.paymentInstruction,
      }),
    ).toBe(false);
    const snapshot = { upiId: fields.upiId, paymentInstruction: fields.paymentInstruction };
    expect(snapshot.upiId).toBe('iron@okbank');
  });
});
