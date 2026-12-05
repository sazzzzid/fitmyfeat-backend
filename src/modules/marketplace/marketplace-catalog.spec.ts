import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { assertPricePair, findProhibited, parseCatalogCreate } from './marketplace-catalog.js';

describe('marketplace catalog rules', () => {
  it('rejects a selling price above the regular price unless the listing is non-discounted and equal', () => {
    expect(() => assertPricePair(10000, 12000, false)).toThrow(BadRequestException);
    expect(() => assertPricePair(10000, 10000, true)).not.toThrow();
    expect(() => assertPricePair(10000, 9000, true)).toThrow(BadRequestException);
    expect(() => assertPricePair(10000, 0, false)).toThrow(BadRequestException);
  });

  it('rejects a prohibited health claim', () => {
    expect(findProhibited(['Mass gainer', 'This cures fatigue'], ['cures'])).toBe('cures');
    expect(findProhibited(['Shaker bottle', 'Holds water'], ['cures'])).toBeNull();
  });

  it('rejects a duplicate variant name', () => {
    expect(() =>
      parseCatalogCreate({
        name: 'Whey',
        categoryId: '11111111-1111-4111-8111-111111111111',
        sku: 'WHEY-1',
        regularPricePaise: 20000,
        sellingPricePaise: 18000,
        quantity: 4,
        variants: [
          { name: 'Flavour', value: 'Cocoa' },
          { name: 'flavour', value: 'Vanilla' },
        ],
      }),
    ).toThrow(BadRequestException);
  });
});
