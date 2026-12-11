import cds from '@sap/cds';

const isBlank = (val) => typeof val !== 'string' || val.trim().length === 0;
const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;

async function fetchAllPages(nw, entityName, columns, pageSize = 20) {
  const results = [];
  let skip = 0;
  while (true) {
    const batch = await nw.run(
      SELECT.from(entityName).columns(...columns).limit(pageSize, skip)
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    results.push(...batch);
    if (batch.length < pageSize) break;
    skip += batch.length;
  }
  return results;
}

/**
 * Synchronizes Categories and Products from the external Northwind OData V2 service
 * into local persistence idempotently without modifying local-only records or historical orders.
 */
export async function syncFromNorthwind({ Categories, Products }) {
  const now = new Date().toISOString();

  let nwCategories;
  let nwProducts;
  try {
    const nw = await cds.connect.to('Northwind');
    nwCategories = await fetchAllPages(nw, 'Northwind.Categories', [
      'CategoryID',
      'CategoryName',
      'Description'
    ]);
    nwProducts = await fetchAllPages(nw, 'Northwind.Products', [
      'ProductID',
      'ProductName',
      'CategoryID',
      'UnitPrice',
      'UnitsInStock',
      'Discontinued'
    ]);
  } catch (err) {
    const error = new Error(
      `Northwind service is unavailable or failed to respond: ${err.message || 'Connection error'}. Local data and operations remain unaffected.`
    );
    error.statusCode = 502;
    throw error;
  }

  const categoryStats = { read: nwCategories.length, inserted: 0, updated: 0, failed: 0 };
  const productStats = { read: nwProducts.length, inserted: 0, updated: 0, failed: 0 };
  const extCategoryIdToLocalId = new Map();

  // 1. Sync Categories first so Product -> Category references resolve cleanly
  for (const cat of nwCategories) {
    try {
      if (cat.CategoryID === null || cat.CategoryID === undefined || isBlank(cat.CategoryName)) {
        categoryStats.failed += 1;
        continue;
      }

      const extId = Number(cat.CategoryID);
      const payload = {
        name: cat.CategoryName.trim(),
        description: cat.Description ? String(cat.Description).trim() : null,
        isExternal: true,
        externalId: extId,
        lastSyncedAt: now
      };

      const existing = await SELECT.one
        .from(Categories)
        .columns('ID')
        .where({ externalId: extId, isExternal: true });

      if (existing) {
        await UPDATE(Categories).set(payload).where({ ID: existing.ID });
        extCategoryIdToLocalId.set(extId, existing.ID);
        categoryStats.updated += 1;
      } else {
        const localId = `NW-CAT-${extId}`;
        await INSERT.into(Categories).entries({ ID: localId, ...payload });
        extCategoryIdToLocalId.set(extId, localId);
        categoryStats.inserted += 1;
      }
    } catch {
      categoryStats.failed += 1;
    }
  }

  // 2. Sync Products second
  for (const prod of nwProducts) {
    try {
      const extId = Number(prod.ProductID);
      const extCatId = Number(prod.CategoryID);
      const price = prod.UnitPrice === null || prod.UnitPrice === undefined ? 0 : round2(prod.UnitPrice);
      const stock = prod.UnitsInStock === null || prod.UnitsInStock === undefined ? 0 : Number(prod.UnitsInStock);

      if (
        prod.ProductID === null ||
        prod.ProductID === undefined ||
        isBlank(prod.ProductName) ||
        Number.isNaN(price) ||
        price < 0 ||
        !Number.isInteger(stock) ||
        stock < 0
      ) {
        productStats.failed += 1;
        continue;
      }

      let localCategoryId = extCategoryIdToLocalId.get(extCatId);
      if (!localCategoryId) {
        const fallbackCat = await SELECT.one
          .from(Categories)
          .columns('ID')
          .where({ externalId: extCatId, isExternal: true });
        localCategoryId = fallbackCat?.ID;
      }

      if (!localCategoryId) {
        productStats.failed += 1;
        continue;
      }

      const payload = {
        name: prod.ProductName.trim(),
        unitPrice: price,
        unitsInStock: stock,
        discontinued: Boolean(prod.Discontinued),
        category_ID: localCategoryId,
        isExternal: true,
        externalId: extId,
        lastSyncedAt: now
      };

      const existing = await SELECT.one
        .from(Products)
        .columns('ID')
        .where({ externalId: extId, isExternal: true });

      if (existing) {
        await UPDATE(Products).set(payload).where({ ID: existing.ID });
        productStats.updated += 1;
      } else {
        const localId = `NW-PROD-${extId}`;
        await INSERT.into(Products).entries({ ID: localId, ...payload });
        productStats.inserted += 1;
      }
    } catch {
      productStats.failed += 1;
    }
  }

  return {
    categories: categoryStats,
    products: productStats,
    syncedAt: now
  };
}
