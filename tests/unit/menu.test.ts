import { describe, expect, it } from 'vitest';
import {
  centavosToPesoInput,
  formatPesos,
  parsePesosToCentavos,
} from '@/lib/menu/shared';
import {
  menuAddOnCreateSchema,
  menuAddOnUpdateSchema,
  menuCategoryUpdateSchema,
  menuIncludedAddOnSchema,
  menuPriceUpdateSchema,
  menuProductCreateSchema,
} from '@/lib/validation';

describe('menu money input and formatting', () => {
  it('parses peso text into integer centavos without floating point', () => {
    expect(parsePesosToCentavos('39')).toBe(3900);
    expect(parsePesosToCentavos('39.5')).toBe(3950);
    expect(parsePesosToCentavos('39.50')).toBe(3950);
    expect(parsePesosToCentavos('0')).toBe(0);
    expect(parsePesosToCentavos(' 29.99 ')).toBe(2999);
    expect(parsePesosToCentavos('21474836.47')).toBe(2_147_483_647);
  });

  it('rejects malformed, negative, over-precise, or too-large prices', () => {
    for (const value of ['', ' ', '-1', '1.234', '1,000', '.50', '50.', 'abc', '21474836.48', '999999999']) {
      expect(parsePesosToCentavos(value), value).toBeNull();
    }
  });

  it('formats centavos for display and peso inputs', () => {
    expect(formatPesos(3900)).toBe('₱39.00');
    expect(formatPesos(5)).toBe('₱0.05');
    expect(formatPesos(0)).toBe('₱0.00');
    expect(formatPesos(123456)).toBe('₱1234.56');
    expect(centavosToPesoInput(3900)).toBe('39.00');
    expect(centavosToPesoInput(5)).toBe('0.05');
  });
});

describe('menu input validation', () => {
  const id = '00000000-0000-4000-8000-000000000000';

  it('accepts valid category settings and rejects bad display orders', () => {
    expect(
      menuCategoryUpdateSchema.safeParse({ categoryId: id, displayOrder: '2', isActive: true }).success,
    ).toBe(true);
    for (const displayOrder of ['-1', '1.5', '', '1000', 'abc']) {
      expect(
        menuCategoryUpdateSchema.safeParse({ categoryId: id, displayOrder, isActive: true }).success,
        displayOrder,
      ).toBe(false);
    }
    expect(
      menuCategoryUpdateSchema.safeParse({ categoryId: 'not-an-id', displayOrder: '1', isActive: true })
        .success,
    ).toBe(false);
  });

  it('converts valid peso prices to integer centavos and rejects invalid ones', () => {
    const parsed = menuPriceUpdateSchema.safeParse({ priceRuleId: id, price: '29.50' });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.price).toBe(2950);

    for (const price of ['-1', '29.999', '', 'abc']) {
      expect(menuPriceUpdateSchema.safeParse({ priceRuleId: id, price }).success, price).toBe(false);
    }
  });

  it('validates flavor names, sub-groups, and add-on flags', () => {
    const base = { categoryId: id, subGroup: '', isActive: true };
    for (const name of ['Cookies & Cream', 'Red Velvet', 'Kape Brusko', 'Crush Oreo']) {
      expect(menuProductCreateSchema.safeParse({ ...base, name }).success, name).toBe(true);
    }
    for (const name of ['', '   ', '<script>', '12345', 'A'.repeat(101)]) {
      expect(menuProductCreateSchema.safeParse({ ...base, name }).success, name).toBe(false);
    }
    expect(menuProductCreateSchema.safeParse({ ...base, name: 'Mocha', subGroup: 'coffee_based' }).success).toBe(true);
    expect(menuProductCreateSchema.safeParse({ ...base, name: 'Mocha', subGroup: 'other' }).success).toBe(false);

    const addOn = menuAddOnCreateSchema.safeParse({
      name: 'Crush Oreo',
      price: '15.00',
      isExtra: true,
      isActive: true,
    });
    expect(addOn.success).toBe(true);
    if (addOn.success) expect(addOn.data.price).toBe(1500);
    expect(
      menuAddOnCreateSchema.safeParse({ name: '12345', price: '15', isExtra: true, isActive: true }).success,
    ).toBe(false);

    // No free paid extras: an extra needs a price above 0; an included-only add-on can stay at 0.
    for (const price of ['0', '0.00']) {
      expect(
        menuAddOnCreateSchema.safeParse({ name: 'Free Swag', price, isExtra: true, isActive: true }).success,
        price,
      ).toBe(false);
      expect(
        menuAddOnUpdateSchema.safeParse({ addOnId: id, name: 'Whipped Cream', price, isExtra: false, isActive: true })
          .success,
        price,
      ).toBe(true);
    }
    expect(
      menuAddOnUpdateSchema.safeParse({ addOnId: id, name: 'Whipped Cream', price: '0', isExtra: true, isActive: true })
        .success,
    ).toBe(false);
  });

  it('requires a category and add-on id for the free inclusion', () => {
    expect(menuIncludedAddOnSchema.safeParse({ categoryId: id, addonId: id }).success).toBe(true);
    expect(menuIncludedAddOnSchema.safeParse({ categoryId: id, addonId: 'bad' }).success).toBe(false);
  });
});
