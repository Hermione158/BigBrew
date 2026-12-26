import { getDb } from '../src/db/client';
import { seedMenu } from '../src/db/seed-menu';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is missing. Run with: tsx --env-file=.env.local scripts/seed-menu.ts');
    process.exit(1);
  }
  const inserted = await seedMenu(getDb());
  console.log(
    'Menu seed complete (existing rows left unchanged). ' +
      `Inserted: ${inserted.categories} categories, ${inserted.products} flavors, ` +
      `${inserted.priceRules} price rules, ${inserted.addOns} add-ons, ` +
      `${inserted.includedAddOns} included add-ons.`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error('Menu seed failed:', error instanceof Error ? error.message : 'unknown error');
  process.exit(1);
});
