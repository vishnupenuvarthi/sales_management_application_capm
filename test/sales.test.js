import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import cds from '@sap/cds';

const authHeader = (user, pass) => ({
  Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`,
  'Content-Type': 'application/json'
});

describe('Sales Management Application — All 12 Acceptance Criteria', () => {
  let server;
  let baseUrl;
  let mockNorthwindServer;
  let mockNorthwindUrl;
  let mockMode = 'normal'; // 'normal' | 'updated' | 'offline'

  const api = async (path, { method = 'GET', user = 'admin', body } = {}) => {
    const res = await fetch(`${baseUrl}/sales${path}`, {
      method,
      headers: authHeader(user, user),
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, data: json };
  };

  before(async () => {
    // 1. Start an in-process mock Northwind OData V2 server for deterministic CI/offline tests
    mockNorthwindServer = http.createServer((req, res) => {
      if (mockMode === 'offline') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Northwind temporarily unavailable' } }));
        return;
      }

      if (req.url.startsWith('/$metadata')) {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end('<edmx:Edmx Version="1.0"/>');
        return;
      }

      if (req.url.includes('/Categories')) {
        const categories = [
          { CategoryID: 1, CategoryName: 'Beverages', Description: mockMode === 'updated' ? 'Updated Drinks' : 'Soft drinks' },
          { CategoryID: 2, CategoryName: 'Condiments', Description: 'Sauces and spices' }
        ];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ d: { results: categories } }));
        return;
      }

      if (req.url.includes('/Products')) {
        const products = [
          {
            ProductID: 1,
            ProductName: 'Chai',
            CategoryID: 1,
            UnitPrice: mockMode === 'updated' ? '25.0000' : '18.0000',
            UnitsInStock: 39,
            Discontinued: false
          },
          {
            ProductID: 2,
            ProductName: 'Chang',
            CategoryID: 1,
            UnitPrice: '19.0000',
            UnitsInStock: 17,
            Discontinued: false
          },
          {
            ProductID: 3,
            ProductName: 'Aniseed Syrup',
            CategoryID: 2,
            UnitPrice: '10.0000',
            UnitsInStock: 13,
            Discontinued: false
          }
        ];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ d: { results: products } }));
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise((resolve) => mockNorthwindServer.listen(0, '127.0.0.1', resolve));
    const nwPort = mockNorthwindServer.address().port;
    mockNorthwindUrl = `http://127.0.0.1:${nwPort}/`;

    // 2. Boot CAP server on an in-memory SQLite DB and ephemeral port
    cds.env.requires.db = { kind: 'sqlite', credentials: { url: ':memory:' } };
    cds.env.requires.Northwind.credentials.url = mockNorthwindUrl;

    const app = await cds.server({ port: 0, in_memory: true });
    server = app;
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (cds.db?.disconnect) {
      await cds.db.disconnect();
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mockNorthwindServer) {
      await new Promise((resolve) => mockNorthwindServer.close(resolve));
    }
  });

  it('AC-01: Startup & full CRUD for Categories, Products, Customers + filter/sort/search', async () => {
    const catCreate = await api('/Categories', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'CAT-LOCAL', name: 'Local Electronics', description: 'Gadgets' }
    });
    assert.equal(catCreate.status, 201);

    const catPatch = await api('/Categories/CAT-LOCAL', {
      method: 'PATCH',
      user: 'admin',
      body: { description: 'Updated Gadgets' }
    });
    assert.equal(catPatch.status, 200);
    assert.equal(catPatch.data.description, 'Updated Gadgets');

    const prodCreate = await api('/Products', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'PROD-A', name: 'Wireless Mouse', unitPrice: 20.0, unitsInStock: 50, category_ID: 'CAT-LOCAL' }
    });
    assert.equal(prodCreate.status, 201);

    const prodCreate2 = await api('/Products', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'PROD-B', name: 'Mechanical Keyboard', unitPrice: 80.0, unitsInStock: 10, category_ID: 'CAT-LOCAL' }
    });
    assert.equal(prodCreate2.status, 201);

    // Filter, orderby, expand
    const prodList = await api('/Products?$expand=category&$filter=unitPrice%20gt%2030&$orderby=unitPrice%20desc', {
      user: 'salesrep'
    });
    assert.equal(prodList.status, 200);
    assert.equal(prodList.data.value.length, 1);
    assert.equal(prodList.data.value[0].category.name, 'Local Electronics');

    // Customer CRUD by SalesRep
    const custCreate = await api('/Customers', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'CUST-1', name: 'Acme Corp', email: 'buyer@acme.com', city: 'Pune', country: 'India' }
    });
    assert.equal(custCreate.status, 201);

    const custTemp = await api('/Customers', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'CUST-TEMP', name: 'Temp User', email: 'temp@acme.com' }
    });
    assert.equal(custTemp.status, 201);
    const custDel = await api('/Customers/CUST-TEMP', { method: 'DELETE', user: 'salesrep' });
    assert.equal(custDel.status, 204);
  });

  it('AC-02: Rejects invalid master data (blank fields, negative price/stock, bad email, duplicate ID, missing Category)', async () => {
    const blankCat = await api('/Categories', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'CAT-BLANK', name: '   ' }
    });
    assert.equal(blankCat.status, 400);

    const dupCat = await api('/Categories', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'CAT-LOCAL', name: 'Duplicate' }
    });
    assert.equal(dupCat.status, 409);

    const negPrice = await api('/Products', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'PROD-NEG', name: 'Bad Price', unitPrice: -1, category_ID: 'CAT-LOCAL' }
    });
    assert.equal(negPrice.status, 400);

    const negStock = await api('/Products', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'PROD-STK', name: 'Bad Stock', unitPrice: 10, unitsInStock: -3, category_ID: 'CAT-LOCAL' }
    });
    assert.equal(negStock.status, 400);

    const missingCat = await api('/Products', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'PROD-NOCAT', name: 'No Cat', unitPrice: 10, category_ID: 'CAT-MISSING' }
    });
    assert.equal(missingCat.status, 404);

    const badEmail = await api('/Customers', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'CUST-BAD', name: 'Bad Email', email: 'invalid-email' }
    });
    assert.equal(badEmail.status, 400);
  });

  it('AC-03 & AC-09: Multi-item Draft totals auto-recalculate & snapshots protect old orders from price edits', async () => {
    // Create Draft order (client attempts to spoof totalAmount: 9999 -> must be ignored)
    const orderRes = await api('/SalesOrders', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'SO-1', customer_ID: 'CUST-1', totalAmount: 9999, notes: 'First order' }
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.data.status, 'Draft');
    assert.equal(Number(orderRes.data.totalAmount), 0);

    // Add item 1: 2 x 20.00 = 40.00
    const item1 = await api('/SalesOrderItems', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'SOI-1', order_ID: 'SO-1', product_ID: 'PROD-A', quantity: 2 }
    });
    assert.equal(item1.status, 201);
    assert.equal(Number(item1.data.lineTotal), 40);
    assert.equal(item1.data.productNameSnapshot, 'Wireless Mouse');

    // Add item 2: 1 x 80.00 = 80.00 -> total 120.00
    const item2 = await api('/SalesOrderItems', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'SOI-2', order_ID: 'SO-1', product_ID: 'PROD-B', quantity: 1 }
    });
    assert.equal(item2.status, 201);
    assert.equal(Number(item2.data.lineTotal), 80);

    let orderRead = await api('/SalesOrders/SO-1?$expand=customer,items', { user: 'salesrep' });
    assert.equal(Number(orderRead.data.totalAmount), 120);
    assert.equal(orderRead.data.items.length, 2);

    // Update item 1 quantity to 3 -> 60 + 80 = 140
    const item1Patch = await api('/SalesOrderItems/SOI-1', {
      method: 'PATCH',
      user: 'salesrep',
      body: { quantity: 3 }
    });
    assert.equal(item1Patch.status, 200);
    assert.equal(Number(item1Patch.data.lineTotal), 60);

    orderRead = await api('/SalesOrders/SO-1', { user: 'salesrep' });
    assert.equal(Number(orderRead.data.totalAmount), 140);

    // Delete item 2 -> total = 60
    const item2Del = await api('/SalesOrderItems/SOI-2', { method: 'DELETE', user: 'salesrep' });
    assert.equal(item2Del.status, 204);

    orderRead = await api('/SalesOrders/SO-1', { user: 'salesrep' });
    assert.equal(Number(orderRead.data.totalAmount), 60);

    // AC-09 Price protection: Admin changes PROD-A price from 20 -> 999 and name
    const prodPatch = await api('/Products/PROD-A', {
      method: 'PATCH',
      user: 'admin',
      body: { unitPrice: 999, name: 'Super Mouse' }
    });
    assert.equal(prodPatch.status, 200);

    // Existing order SO-1 must still have snapshot price 20, name 'Wireless Mouse', total 60
    orderRead = await api('/SalesOrders/SO-1?$expand=items', { user: 'salesrep' });
    assert.equal(Number(orderRead.data.totalAmount), 60);
    assert.equal(Number(orderRead.data.items[0].unitPriceSnapshot), 20);
    assert.equal(orderRead.data.items[0].productNameSnapshot, 'Wireless Mouse');

    // Restore PROD-A price for later checks
    await api('/Products/PROD-A', { method: 'PATCH', user: 'admin', body: { unitPrice: 20, name: 'Wireless Mouse' } });
  });

  it('AC-04: Rejects inactive Customer, discontinued Product, quantity <= 0, and submitting zero-item order', async () => {
    await api('/Customers', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'CUST-INACTIVE', name: 'Closed Co', email: 'closed@co.com', active: false }
    });
    await api('/Products', {
      method: 'POST',
      user: 'admin',
      body: { ID: 'PROD-DISC', name: 'Old Cable', unitPrice: 5, discontinued: true, category_ID: 'CAT-LOCAL' }
    });

    const inactiveOrder = await api('/SalesOrders', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'SO-BAD-CUST', customer_ID: 'CUST-INACTIVE' }
    });
    assert.equal(inactiveOrder.status, 400);

    const discItem = await api('/SalesOrderItems', {
      method: 'POST',
      user: 'salesrep',
      body: { order_ID: 'SO-1', product_ID: 'PROD-DISC', quantity: 1 }
    });
    assert.equal(discItem.status, 400);

    const zeroQty = await api('/SalesOrderItems', {
      method: 'POST',
      user: 'salesrep',
      body: { order_ID: 'SO-1', product_ID: 'PROD-A', quantity: 0 }
    });
    assert.equal(zeroQty.status, 400);

    // Empty Draft order cannot be submitted
    const emptyOrder = await api('/SalesOrders', {
      method: 'POST',
      user: 'salesrep',
      body: { ID: 'SO-EMPTY', customer_ID: 'CUST-1' }
    });
    assert.equal(emptyOrder.status, 201);

    const submitEmpty = await api('/SalesOrders/SO-EMPTY/SalesService.submit', {
      method: 'POST',
      user: 'salesrep',
      body: {}
    });
    assert.equal(submitEmpty.status, 400);
  });

  it('AC-05, AC-06, AC-07, AC-08: Full approval lifecycle, role enforcement, edit locks, and terminal immutability', async () => {
    // Raw status overwrite is forbidden (BR-05)
    const rawStatus = await api('/SalesOrders/SO-1', {
      method: 'PATCH',
      user: 'salesrep',
      body: { status: 'Approved' }
    });
    assert.equal(rawStatus.status, 409);

    // Submit SO-1 (Draft -> Submitted)
    const submitRes = await api('/SalesOrders/SO-1/SalesService.submit', {
      method: 'POST',
      user: 'salesrep',
      body: {}
    });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.data.status, 'Submitted');

    // Direct edits blocked after submission (AC-05)
    const editSubmitted = await api('/SalesOrders/SO-1', {
      method: 'PATCH',
      user: 'salesrep',
      body: { notes: 'Should fail' }
    });
    assert.equal(editSubmitted.status, 409);

    const addItemSubmitted = await api('/SalesOrderItems', {
      method: 'POST',
      user: 'salesrep',
      body: { order_ID: 'SO-1', product_ID: 'PROD-B', quantity: 1 }
    });
    assert.equal(addItemSubmitted.status, 409);

    // Non-manager cannot approve or reject (AC-06)
    const repApprove = await api('/SalesOrders/SO-1/SalesService.approve', {
      method: 'POST',
      user: 'salesrep',
      body: {}
    });
    assert.equal(repApprove.status, 403);

    const adminReject = await api('/SalesOrders/SO-1/SalesService.reject', {
      method: 'POST',
      user: 'admin',
      body: { reason: 'Admin cannot reject' }
    });
    assert.equal(adminReject.status, 403);

    // Reject without reason is rejected with 400 (AC-07)
    const emptyReject = await api('/SalesOrders/SO-1/SalesService.reject', {
      method: 'POST',
      user: 'manager',
      body: { reason: '   ' }
    });
    assert.equal(emptyReject.status, 400);

    // Manager rejects with reason -> Rejected
    const rejectRes = await api('/SalesOrders/SO-1/SalesService.reject', {
      method: 'POST',
      user: 'manager',
      body: { reason: 'Discount missing' }
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.status, 'Rejected');
    assert.equal(rejectRes.data.rejectionReason, 'Discount missing');
    assert.equal(rejectRes.data.reviewedBy, 'manager');
    assert.ok(rejectRes.data.reviewedAt);

    // Reopen Rejected -> Draft (keeps rejectionReason visible)
    const reopenRes = await api('/SalesOrders/SO-1/SalesService.reopen', {
      method: 'POST',
      user: 'salesrep',
      body: {}
    });
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.data.status, 'Draft');
    assert.equal(reopenRes.data.rejectionReason, 'Discount missing');

    // Resubmit & Manager approves -> clears prior rejection reason
    await api('/SalesOrders/SO-1/SalesService.submit', { method: 'POST', user: 'salesrep', body: {} });
    const approveRes = await api('/SalesOrders/SO-1/SalesService.approve', {
      method: 'POST',
      user: 'manager',
      body: {}
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.status, 'Approved');
    assert.equal(approveRes.data.rejectionReason, null);
    assert.equal(approveRes.data.reviewedBy, 'manager');

    // Confirm Approved -> Confirmed (permanent)
    const confirmRes = await api('/SalesOrders/SO-1/SalesService.confirm', {
      method: 'POST',
      user: 'salesrep',
      body: {}
    });
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.data.status, 'Confirmed');

    // Terminal state is immutable (cannot edit, delete, or cancel)
    const editConfirmed = await api('/SalesOrders/SO-1', {
      method: 'PATCH',
      user: 'admin',
      body: { notes: 'Mutate terminal' }
    });
    assert.equal(editConfirmed.status, 409);

    const cancelConfirmed = await api('/SalesOrders/SO-1/SalesService.cancel', {
      method: 'POST',
      user: 'manager',
      body: {}
    });
    assert.equal(cancelConfirmed.status, 409);

    const delConfirmed = await api('/SalesOrders/SO-1', { method: 'DELETE', user: 'admin' });
    assert.equal(delConfirmed.status, 409);

    // Cancel path from Draft (SO-EMPTY -> Cancelled, terminal)
    const cancelRes = await api('/SalesOrders/SO-EMPTY/SalesService.cancel', {
      method: 'POST',
      user: 'salesrep',
      body: {}
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.status, 'Cancelled');
  });

  it('AC-10: Blocks deleting referenced Categories, Products, and Customers', async () => {
    const delCat = await api('/Categories/CAT-LOCAL', { method: 'DELETE', user: 'admin' });
    assert.equal(delCat.status, 409);

    const delProd = await api('/Products/PROD-A', { method: 'DELETE', user: 'admin' });
    assert.equal(delProd.status, 409);

    const delCust = await api('/Customers/CUST-1', { method: 'DELETE', user: 'admin' });
    assert.equal(delCust.status, 409);
  });

  it('AC-11 & AC-12: Idempotent Northwind sync, local preservation, and graceful offline resilience', async () => {
    // Non-admin cannot sync
    const repSync = await api('/syncNorthwind', { method: 'POST', user: 'salesrep', body: {} });
    assert.equal(repSync.status, 403);

    // 1st Sync: Inserts 2 Categories and 3 Products
    const sync1 = await api('/syncNorthwind', { method: 'POST', user: 'admin', body: {} });
    assert.equal(sync1.status, 200);
    assert.deepEqual(sync1.data.categories, { read: 2, inserted: 2, updated: 0, failed: 0 });
    assert.deepEqual(sync1.data.products, { read: 3, inserted: 3, updated: 0, failed: 0 });

    // 2nd Sync (with updated Northwind data): Updates existing without duplicates (idempotent)
    mockMode = 'updated';
    const sync2 = await api('/syncNorthwind', { method: 'POST', user: 'admin', body: {} });
    assert.equal(sync2.status, 200);
    assert.deepEqual(sync2.data.categories, { read: 2, inserted: 0, updated: 2, failed: 0 });
    assert.deepEqual(sync2.data.products, { read: 3, inserted: 0, updated: 3, failed: 0 });

    // Local-only category CAT-LOCAL is still preserved (BR-11)
    const localCat = await api('/Categories/CAT-LOCAL', { user: 'admin' });
    assert.equal(localCat.status, 200);
    assert.equal(localCat.data.isExternal, false);

    // Historical order SO-1 price/total is still 60 (never altered by Northwind sync)
    const oldOrder = await api('/SalesOrders/SO-1', { user: 'salesrep' });
    assert.equal(Number(oldOrder.data.totalAmount), 60);

    // AC-12: Northwind offline -> sync fails gracefully, local CRUD and orders keep working
    mockMode = 'offline';
    const offlineSync = await api('/syncNorthwind', { method: 'POST', user: 'admin', body: {} });
    assert.equal(offlineSync.status, 502);

    const localOrderWhileOffline = await api('/SalesOrders', {
      method: 'POST',
      user: 'salesrep',
      body: {
        ID: 'SO-OFFLINE',
        customer_ID: 'CUST-1',
        items: [{ product_ID: 'NW-PROD-1', quantity: 2 }]
      }
    });
    assert.equal(localOrderWhileOffline.status, 201);
    assert.equal(Number(localOrderWhileOffline.data.totalAmount), 50); // 2 * 25.00 synced Chai price
  });

  it('Fiori UI: Serves Launchpad, manifests, OData UI annotations, and nested Draft item mutations', async () => {
    const launchpad = await fetch(`${baseUrl}/launchpad.html`);
    assert.equal(launchpad.status, 200);
    const launchpadHtml = await launchpad.text();
    assert.ok(launchpadHtml.includes('SalesOrders-manage'));
    assert.ok(launchpadHtml.includes('Products-manage'));

    const sharedApi = await fetch(`${baseUrl}/shared/SalesApi.js`);
    assert.equal(sharedApi.status, 200);

    for (const appName of ['sales-orders', 'products', 'categories', 'customers']) {
      const manifestRes = await fetch(`${baseUrl}/${appName}/webapp/manifest.json`);
      assert.equal(manifestRes.status, 200);
      const manifest = await manifestRes.json();
      assert.equal(manifest['sap.app'].dataSources.mainService.uri, '/sales/');
    }

    const listViewRes = await fetch(`${baseUrl}/sales-orders/webapp/view/SalesOrdersList.view.xml`);
    assert.equal(listViewRes.status, 200);

    const metaRes = await fetch(`${baseUrl}/sales/$metadata`, {
      headers: authHeader('salesrep', 'salesrep')
    });
    assert.equal(metaRes.status, 200);
    const metadataXml = await metaRes.text();
    assert.ok(metadataXml.includes('UI.LineItem'));
    assert.ok(metadataXml.includes('Core.OperationAvailable'));
    assert.ok(metadataXml.includes('Common.ValueList'));

    // Verify nested Fiori OData item path: /SalesOrders('...')/items('...')
    const orderRes = await api('/SalesOrders', {
      method: 'POST',
      user: 'salesrep',
      body: { customer_ID: 'CUST-1', notes: 'Fiori nested items test' }
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.data.ID;
    assert.ok(orderId.startsWith('SO-'));

    const itemPost = await api(`/SalesOrders('${orderId}')/items`, {
      method: 'POST',
      user: 'salesrep',
      body: { product_ID: 'PROD-A', quantity: 2 }
    });
    assert.equal(itemPost.status, 201);
    const itemId = itemPost.data.ID;
    assert.equal(Number(itemPost.data.lineTotal), 40);

    const itemPatch = await api(`/SalesOrders('${orderId}')/items('${itemId}')`, {
      method: 'PATCH',
      user: 'salesrep',
      body: { quantity: 4 }
    });
    assert.equal(itemPatch.status, 200);
    assert.equal(Number(itemPatch.data.lineTotal), 80);

    const orderAfterPatch = await api(`/SalesOrders('${orderId}')`, { user: 'salesrep' });
    assert.equal(Number(orderAfterPatch.data.totalAmount), 80);

    const itemDelete = await api(`/SalesOrders('${orderId}')/items('${itemId}')`, {
      method: 'DELETE',
      user: 'salesrep'
    });
    assert.equal(itemDelete.status, 204);

    const orderAfterDelete = await api(`/SalesOrders('${orderId}')`, { user: 'salesrep' });
    assert.equal(Number(orderAfterDelete.data.totalAmount), 0);
  });
});
