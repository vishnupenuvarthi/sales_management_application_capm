using { sales as db } from '../db/schema';

@requires: ['SalesRep', 'SalesManager', 'Admin']
service SalesService @(path: '/sales') {

  type SyncCounts {
    read     : Integer;
    inserted : Integer;
    updated  : Integer;
    failed   : Integer;
  }

  type SyncReport {
    categories : SyncCounts;
    products   : SyncCounts;
    syncedAt   : Timestamp;
  }

  @(restrict: [
    { grant: 'READ', to: ['SalesRep', 'SalesManager', 'Admin'] },
    { grant: ['CREATE', 'UPDATE', 'DELETE'], to: 'Admin' }
  ])
  entity Categories as projection on db.Categories;

  @(restrict: [
    { grant: 'READ', to: ['SalesRep', 'SalesManager', 'Admin'] },
    { grant: ['CREATE', 'UPDATE', 'DELETE'], to: 'Admin' }
  ])
  entity Products as projection on db.Products;

  @(restrict: [
    { grant: 'READ', to: ['SalesRep', 'SalesManager', 'Admin'] },
    { grant: ['CREATE', 'UPDATE', 'DELETE'], to: ['SalesRep', 'Admin'] }
  ])
  entity Customers as projection on db.Customers;

  @(restrict: [
    { grant: 'READ', to: ['SalesRep', 'SalesManager', 'Admin'] },
    { grant: ['CREATE', 'UPDATE', 'DELETE', 'submit', 'reopen'], to: ['SalesRep', 'Admin'] },
    { grant: ['approve', 'reject'], to: 'SalesManager' },
    { grant: ['confirm', 'cancel'], to: ['SalesRep', 'SalesManager', 'Admin'] }
  ])
  entity SalesOrders as projection on db.SalesOrders
    actions {
      action submit() returns SalesOrders;
      action approve() returns SalesOrders;
      action reject(reason : String) returns SalesOrders;
      action reopen() returns SalesOrders;
      action confirm() returns SalesOrders;
      action cancel() returns SalesOrders;
    };

  @(restrict: [
    { grant: 'READ', to: ['SalesRep', 'SalesManager', 'Admin'] },
    { grant: ['CREATE', 'UPDATE', 'DELETE'], to: ['SalesRep', 'Admin'] }
  ])
  entity SalesOrderItems as projection on db.SalesOrderItems;

  annotate SalesOrders with {
    orderDate       @readonly;
    totalAmount     @readonly;
    reviewedBy      @readonly;
    reviewedAt      @readonly;
    rejectionReason @readonly;
  };

  annotate SalesOrderItems with {
    productNameSnapshot @readonly;
    unitPriceSnapshot   @readonly;
    lineTotal           @readonly;
  };

  @(requires: 'Admin')
  action syncNorthwind() returns SyncReport;
}
