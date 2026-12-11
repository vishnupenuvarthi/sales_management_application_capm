import crypto from 'node:crypto';
import cds from '@sap/cds';
import { syncFromNorthwind } from './lib/northwind-sync.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TERMINAL_STATUSES = new Set(['Confirmed', 'Cancelled']);

const isBlank = (val) => typeof val !== 'string' || val.trim().length === 0;
const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;
const makeId = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

const extractKeyId = (req) => {
  const param = req.params?.at(-1);
  if (param && typeof param === 'object') return param.ID ?? param.id;
  if (typeof param === 'string') return param;
  return req.data?.ID;
};

export default class SalesService extends cds.ApplicationService {
  async init() {
    const { Categories, Products, Customers, SalesOrders, SalesOrderItems } = this.entities;

    // -------------------------------------------------------------------------
    // Shared Helpers
    // -------------------------------------------------------------------------
    const ensureUniqueId = async (entity, id, label, req) => {
      if (isBlank(id)) {
        return req.reject(400, `${label} ID must not be empty or whitespace.`);
      }
      const existing = await SELECT.one.from(entity).columns('ID').where({ ID: id });
      if (existing) {
        return req.reject(409, `${label} with ID '${id}' already exists.`);
      }
    };

    const getActiveCustomerOrReject = async (customerId, req) => {
      if (isBlank(customerId)) {
        return req.reject(400, 'Customer ID (customer_ID) is required.');
      }
      const customer = await SELECT.one.from(Customers).where({ ID: customerId });
      if (!customer) {
        return req.reject(404, `Referenced Customer '${customerId}' does not exist.`);
      }
      if (!customer.active) {
        return req.reject(400, `Customer '${customerId}' is inactive and cannot be used for Sales Orders.`);
      }
      return customer;
    };

    const getSellableProductOrReject = async (productId, req) => {
      if (isBlank(productId)) {
        return req.reject(400, 'Product ID (product_ID) is required.');
      }
      const product = await SELECT.one.from(Products).where({ ID: productId });
      if (!product) {
        return req.reject(404, `Referenced Product '${productId}' does not exist.`);
      }
      if (product.discontinued) {
        return req.reject(400, `Product '${productId}' is discontinued and cannot be ordered.`);
      }
      return product;
    };

    const validatePositiveInteger = (val, fieldName, req) => {
      const num = Number(val);
      if (val === undefined || val === null || val === '' || !Number.isInteger(num) || num <= 0) {
        return req.reject(400, `${fieldName} must be an integer greater than 0.`);
      }
      return num;
    };

    const recalculateOrderTotal = async (orderId) => {
      if (!orderId) return 0;
      const items = await SELECT.from(SalesOrderItems).columns('lineTotal').where({ order_ID: orderId });
      const total = round2(items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0));
      await UPDATE(SalesOrders).set({ totalAmount: total }).where({ ID: orderId });
      return total;
    };

    const getOrderOrReject = async (orderId, req) => {
      if (!orderId) return req.reject(400, 'Sales Order ID is required.');
      const order = await SELECT.one.from(SalesOrders).where({ ID: orderId });
      if (!order) return req.reject(404, `Sales Order '${orderId}' not found.`);
      return order;
    };

    const getExpandedOrder = async (orderId) =>
      SELECT.one.from(SalesOrders, (o) => {
        o('*');
        o.customer('*');
        o.items('*');
      }).where({ ID: orderId });

    // -------------------------------------------------------------------------
    // 1. CATEGORIES (FR-01, BR-01, BR-08)
    // -------------------------------------------------------------------------
    this.before('CREATE', Categories, async (req) => {
      await ensureUniqueId(Categories, req.data.ID, 'Category', req);
      if (isBlank(req.data.name)) {
        return req.reject(400, 'Category name must not be empty or whitespace.');
      }
      req.data.isExternal = false;
      req.data.externalId = null;
      req.data.lastSyncedAt = null;
    });

    this.before('UPDATE', Categories, (req) => {
      if ('name' in req.data && isBlank(req.data.name)) {
        return req.reject(400, 'Category name must not be empty or whitespace.');
      }
    });

    this.before('DELETE', Categories, async (req) => {
      const id = extractKeyId(req);
      if (!id) return;
      const linkedProduct = await SELECT.one.from(Products).columns('ID').where({ category_ID: id });
      if (linkedProduct) {
        return req.reject(
          409,
          `Cannot delete Category '${id}' because it is referenced by Product '${linkedProduct.ID}'.`
        );
      }
    });

    // -------------------------------------------------------------------------
    // 2. PRODUCTS (FR-02, BR-01, BR-02, BR-08)
    // -------------------------------------------------------------------------
    this.before(['CREATE', 'UPDATE'], Products, async (req) => {
      const data = req.data;

      if (req.event === 'CREATE') {
        await ensureUniqueId(Products, data.ID, 'Product', req);
        if (isBlank(data.name)) return req.reject(400, 'Product name must not be empty or whitespace.');
        if (data.unitPrice === undefined || data.unitPrice === null) {
          return req.reject(400, 'Product unitPrice is required.');
        }
        if (isBlank(data.category_ID)) return req.reject(400, 'Product category_ID is required.');
        data.isExternal = false;
        data.externalId = null;
        data.lastSyncedAt = null;
      }

      if ('name' in data && isBlank(data.name)) {
        return req.reject(400, 'Product name must not be empty or whitespace.');
      }

      if ('unitPrice' in data) {
        const price = Number(data.unitPrice);
        if (data.unitPrice === '' || data.unitPrice === null || Number.isNaN(price) || price < 0) {
          return req.reject(400, 'Product unitPrice must be a number >= 0.');
        }
      }

      if ('unitsInStock' in data && data.unitsInStock !== null) {
        const stock = Number(data.unitsInStock);
        if (!Number.isInteger(stock) || stock < 0) {
          return req.reject(400, 'Product unitsInStock must be an integer >= 0.');
        }
      }

      if ('category_ID' in data) {
        const category = await SELECT.one.from(Categories).columns('ID').where({ ID: data.category_ID });
        if (!category) {
          return req.reject(404, `Referenced Category '${data.category_ID}' does not exist.`);
        }
      }
    });

    this.before('DELETE', Products, async (req) => {
      const id = extractKeyId(req);
      if (!id) return;
      const usedInItem = await SELECT.one.from(SalesOrderItems).columns('ID', 'order_ID').where({ product_ID: id });
      if (usedInItem) {
        return req.reject(
          409,
          `Cannot delete Product '${id}' because it is referenced in Sales Order '${usedInItem.order_ID}'. Set discontinued=true instead.`
        );
      }
    });

    // -------------------------------------------------------------------------
    // 3. CUSTOMERS (FR-03, BR-01, BR-02, BR-08)
    // -------------------------------------------------------------------------
    this.before(['CREATE', 'UPDATE'], Customers, async (req) => {
      const data = req.data;

      if (req.event === 'CREATE') {
        await ensureUniqueId(Customers, data.ID, 'Customer', req);
        if (isBlank(data.name)) return req.reject(400, 'Customer name must not be empty or whitespace.');
        if (isBlank(data.email)) return req.reject(400, 'Customer email is required.');
      }

      if ('name' in data && isBlank(data.name)) {
        return req.reject(400, 'Customer name must not be empty or whitespace.');
      }

      if ('email' in data) {
        if (isBlank(data.email) || !EMAIL_REGEX.test(data.email.trim())) {
          return req.reject(400, 'Customer email must be a valid email address.');
        }
      }
    });

    this.before('DELETE', Customers, async (req) => {
      const id = extractKeyId(req);
      if (!id) return;
      const linkedOrder = await SELECT.one.from(SalesOrders).columns('ID').where({ customer_ID: id });
      if (linkedOrder) {
        return req.reject(
          409,
          `Cannot delete Customer '${id}' because it is linked to Sales Order '${linkedOrder.ID}'. Deactivate (active=false) instead.`
        );
      }
    });

    // -------------------------------------------------------------------------
    // 4. SALES ORDERS (FR-04 to FR-08, BR-03 to BR-05, BR-07, BR-09)
    // -------------------------------------------------------------------------
    this.before('CREATE', SalesOrders, async (req) => {
      const data = req.data;

      if ('status' in data && data.status !== 'Draft') {
        return req.reject(400, 'New Sales Orders must initialize as Draft. Direct status assignment is forbidden.');
      }

      if (data.ID !== undefined && data.ID !== null) {
        await ensureUniqueId(SalesOrders, data.ID, 'Sales Order', req);
      } else {
        data.ID = makeId('SO');
      }

      await getActiveCustomerOrReject(data.customer_ID, req);

      data.status = 'Draft';
      data.orderDate = new Date().toISOString();
      data.reviewedBy = null;
      data.reviewedAt = null;
      data.rejectionReason = null;

      let orderTotal = 0;
      if (Array.isArray(data.items) && data.items.length > 0) {
        const seenItemIds = new Set();
        for (const item of data.items) {
          if (item.ID !== undefined && item.ID !== null) {
            if (seenItemIds.has(item.ID)) {
              return req.reject(409, `Duplicate Order Item ID '${item.ID}' in request.`);
            }
            await ensureUniqueId(SalesOrderItems, item.ID, 'Order Item', req);
            seenItemIds.add(item.ID);
          } else {
            item.ID = makeId('SOI');
          }

          const qty = validatePositiveInteger(item.quantity, 'Order Item quantity', req);
          const product = await getSellableProductOrReject(item.product_ID, req);

          item.productNameSnapshot = product.name;
          item.unitPriceSnapshot = round2(product.unitPrice);
          item.lineTotal = round2(qty * item.unitPriceSnapshot);
          orderTotal = round2(orderTotal + item.lineTotal);
        }
      }

      data.totalAmount = round2(orderTotal);
    });

    this.before('UPDATE', SalesOrders, async (req) => {
      const orderId = extractKeyId(req);
      const existing = await getOrderOrReject(orderId, req);

      if ('status' in req.data) {
        return req.reject(409, 'Direct status overwrite is forbidden. Use workflow actions (submit, approve, reject, reopen, confirm, cancel).');
      }

      if (existing.status !== 'Draft') {
        return req.reject(
          409,
          `Sales Order '${orderId}' is in '${existing.status}' status and cannot be edited. Only Draft orders are editable.`
        );
      }

      if ('customer_ID' in req.data) {
        await getActiveCustomerOrReject(req.data.customer_ID, req);
      }

      if (Array.isArray(req.data.items)) {
        let total = 0;
        for (const item of req.data.items) {
          if (!item.ID) item.ID = makeId('SOI');
          const qty = validatePositiveInteger(item.quantity, 'Order Item quantity', req);
          const product = await getSellableProductOrReject(item.product_ID, req);
          item.productNameSnapshot = product.name;
          item.unitPriceSnapshot = round2(product.unitPrice);
          item.lineTotal = round2(qty * item.unitPriceSnapshot);
          total = round2(total + item.lineTotal);
        }
        req.data.totalAmount = round2(total);
      }
    });

    this.before('DELETE', SalesOrders, async (req) => {
      const orderId = extractKeyId(req);
      const existing = await getOrderOrReject(orderId, req);
      if (existing.status !== 'Draft') {
        return req.reject(
          409,
          `Sales Order '${orderId}' in '${existing.status}' status cannot be deleted. Only Draft orders can be deleted.`
        );
      }
    });

    // -------------------------------------------------------------------------
    // 5. SALES ORDER ITEMS (FR-05, FR-06, FR-08, BR-03, BR-04, BR-07)
    // -------------------------------------------------------------------------
    this.before('CREATE', SalesOrderItems, async (req) => {
      const data = req.data;
      const parentParam = req.params?.[0];
      const orderId =
        data.order_ID ?? (parentParam && typeof parentParam === 'object' ? parentParam.ID : parentParam);

      const order = await getOrderOrReject(orderId, req);
      if (order.status !== 'Draft') {
        return req.reject(
          409,
          `Cannot add items to Sales Order '${order.ID}' because its status is '${order.status}' (must be Draft).`
        );
      }
      data.order_ID = order.ID;

      if (data.ID !== undefined && data.ID !== null) {
        await ensureUniqueId(SalesOrderItems, data.ID, 'Order Item', req);
      } else {
        data.ID = makeId('SOI');
      }

      const qty = validatePositiveInteger(data.quantity, 'Order Item quantity', req);
      const product = await getSellableProductOrReject(data.product_ID, req);

      data.productNameSnapshot = product.name;
      data.unitPriceSnapshot = round2(product.unitPrice);
      data.lineTotal = round2(qty * data.unitPriceSnapshot);
    });

    this.after('CREATE', SalesOrderItems, async (created, req) => {
      const orderId = created?.order_ID ?? req.data?.order_ID;
      if (orderId) {
        await recalculateOrderTotal(orderId);
      }
    });

    this.before('UPDATE', SalesOrderItems, async (req) => {
      const itemId = extractKeyId(req);
      if (!itemId) return req.reject(400, 'Order Item ID is required.');

      const existing = await SELECT.one.from(SalesOrderItems).where({ ID: itemId });
      if (!existing) return req.reject(404, `Sales Order Item '${itemId}' not found.`);

      if ('order_ID' in req.data && req.data.order_ID !== existing.order_ID) {
        return req.reject(400, 'Moving an Order Item to another Sales Order is not permitted.');
      }

      const order = await getOrderOrReject(existing.order_ID, req);
      if (order.status !== 'Draft') {
        return req.reject(
          409,
          `Cannot edit items on Sales Order '${order.ID}' because its status is '${order.status}' (must be Draft).`
        );
      }

      const nextQty =
        'quantity' in req.data
          ? validatePositiveInteger(req.data.quantity, 'Order Item quantity', req)
          : existing.quantity;

      let nextUnitPrice = Number(existing.unitPriceSnapshot);
      if ('product_ID' in req.data && req.data.product_ID !== existing.product_ID) {
        const product = await getSellableProductOrReject(req.data.product_ID, req);
        req.data.productNameSnapshot = product.name;
        nextUnitPrice = round2(product.unitPrice);
        req.data.unitPriceSnapshot = nextUnitPrice;
      }

      req.data.lineTotal = round2(nextQty * nextUnitPrice);
      req._parentOrderId = existing.order_ID;
    });

    this.after('UPDATE', SalesOrderItems, async (_res, req) => {
      if (req._parentOrderId) {
        await recalculateOrderTotal(req._parentOrderId);
      }
    });

    this.before('DELETE', SalesOrderItems, async (req) => {
      const itemId = extractKeyId(req);
      if (!itemId) return;

      const existing = await SELECT.one.from(SalesOrderItems).where({ ID: itemId });
      if (!existing) return req.reject(404, `Sales Order Item '${itemId}' not found.`);

      const order = await getOrderOrReject(existing.order_ID, req);
      if (order.status !== 'Draft') {
        return req.reject(
          409,
          `Cannot remove items from Sales Order '${order.ID}' because its status is '${order.status}' (must be Draft).`
        );
      }
      req._parentOrderId = existing.order_ID;
    });

    this.after('DELETE', SalesOrderItems, async (_res, req) => {
      if (req._parentOrderId) {
        await recalculateOrderTotal(req._parentOrderId);
      }
    });

    // -------------------------------------------------------------------------
    // 6. WORKFLOW ACTIONS (FR-09 to FR-12, Section 7, BR-05, BR-06)
    // -------------------------------------------------------------------------
    this.on('submit', SalesOrders, async (req) => {
      const order = await getOrderOrReject(extractKeyId(req), req);
      if (order.status !== 'Draft') {
        return req.reject(409, `Cannot submit order '${order.ID}' from '${order.status}' status. Must be Draft.`);
      }

      await getActiveCustomerOrReject(order.customer_ID, req);

      const items = await SELECT.from(SalesOrderItems).where({ order_ID: order.ID });
      if (!items.length) {
        return req.reject(400, `Cannot submit order '${order.ID}' with zero items.`);
      }

      for (const item of items) {
        validatePositiveInteger(item.quantity, `Item '${item.ID}' quantity`, req);
        await getSellableProductOrReject(item.product_ID, req);
      }

      await recalculateOrderTotal(order.ID);
      await UPDATE(SalesOrders).set({ status: 'Submitted' }).where({ ID: order.ID });
      return getExpandedOrder(order.ID);
    });

    this.on('approve', SalesOrders, async (req) => {
      if (!req.user.is('SalesManager')) {
        return req.reject(403, 'Only a Sales Manager can approve Submitted sales orders.');
      }

      const order = await getOrderOrReject(extractKeyId(req), req);
      if (order.status !== 'Submitted') {
        return req.reject(409, `Cannot approve order '${order.ID}' from '${order.status}' status. Must be Submitted.`);
      }

      await UPDATE(SalesOrders)
        .set({
          status: 'Approved',
          reviewedBy: req.user.id,
          reviewedAt: new Date().toISOString(),
          rejectionReason: null
        })
        .where({ ID: order.ID });

      return getExpandedOrder(order.ID);
    });

    this.on('reject', SalesOrders, async (req) => {
      if (!req.user.is('SalesManager')) {
        return req.reject(403, 'Only a Sales Manager can reject Submitted sales orders.');
      }

      const order = await getOrderOrReject(extractKeyId(req), req);
      if (order.status !== 'Submitted') {
        return req.reject(409, `Cannot reject order '${order.ID}' from '${order.status}' status. Must be Submitted.`);
      }

      const reason = req.data?.reason;
      if (isBlank(reason)) {
        return req.reject(400, 'A non-empty Rejection Reason is mandatory when rejecting a Sales Order.');
      }

      await UPDATE(SalesOrders)
        .set({
          status: 'Rejected',
          rejectionReason: reason.trim(),
          reviewedBy: req.user.id,
          reviewedAt: new Date().toISOString()
        })
        .where({ ID: order.ID });

      return getExpandedOrder(order.ID);
    });

    this.on('reopen', SalesOrders, async (req) => {
      const order = await getOrderOrReject(extractKeyId(req), req);
      if (order.status !== 'Rejected') {
        return req.reject(409, `Cannot reopen order '${order.ID}' from '${order.status}' status. Must be Rejected.`);
      }

      await UPDATE(SalesOrders).set({ status: 'Draft' }).where({ ID: order.ID });
      return getExpandedOrder(order.ID);
    });

    this.on('confirm', SalesOrders, async (req) => {
      const order = await getOrderOrReject(extractKeyId(req), req);
      if (order.status !== 'Approved') {
        return req.reject(409, `Cannot confirm order '${order.ID}' from '${order.status}' status. Must be Approved.`);
      }

      await UPDATE(SalesOrders).set({ status: 'Confirmed' }).where({ ID: order.ID });
      return getExpandedOrder(order.ID);
    });

    this.on('cancel', SalesOrders, async (req) => {
      const order = await getOrderOrReject(extractKeyId(req), req);
      if (TERMINAL_STATUSES.has(order.status)) {
        return req.reject(409, `Sales Order '${order.ID}' is already in terminal status '${order.status}' and cannot be cancelled.`);
      }

      await UPDATE(SalesOrders).set({ status: 'Cancelled' }).where({ ID: order.ID });
      return getExpandedOrder(order.ID);
    });

    // -------------------------------------------------------------------------
    // 7. NORTHWIND SYNCHRONIZATION (FR-13 to FR-15, BR-10 to BR-12)
    // -------------------------------------------------------------------------
    this.on('syncNorthwind', async (req) => {
      if (!req.user.is('Admin')) {
        return req.reject(403, 'Only a Catalog / System Admin can trigger Northwind synchronization.');
      }

      try {
        return await syncFromNorthwind({ Categories, Products });
      } catch (err) {
        return req.reject(err.statusCode || 502, err.message);
      }
    });

    return super.init();
  }
}
