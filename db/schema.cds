namespace sales;

type OrderStatus : String(20) enum {
  Draft;
  Submitted;
  Approved;
  Rejected;
  Confirmed;
  Cancelled;
}

entity Categories {
  key ID           : String(50);
      name         : String(100) @mandatory;
      description  : String(500);
      isExternal   : Boolean default false;
      externalId   : Integer;
      lastSyncedAt : Timestamp;
}

entity Products {
  key ID           : String(50);
      name         : String(100) @mandatory;
      unitPrice    : Decimal(10, 2) @mandatory;
      unitsInStock : Integer default 0;
      discontinued : Boolean default false;
      category     : Association to Categories @mandatory;
      isExternal   : Boolean default false;
      externalId   : Integer;
      lastSyncedAt : Timestamp;
}

entity Customers {
  key ID      : String(50);
      name    : String(100) @mandatory;
      email   : String(150) @mandatory;
      active  : Boolean default true;
      phone   : String(50);
      address : String(255);
      city    : String(100);
      country : String(100);
}

entity SalesOrders {
  key ID              : String(50);
      customer        : Association to Customers @mandatory;
      orderDate       : Timestamp;
      status          : OrderStatus default 'Draft';
      totalAmount     : Decimal(12, 2) default 0.00;
      currency        : String(10) default 'USD';
      notes           : String(500);
      reviewedBy      : String(100);
      reviewedAt      : Timestamp;
      rejectionReason : String(500);
      items           : Composition of many SalesOrderItems on items.order = $self;
}

entity SalesOrderItems {
  key ID                  : String(50);
      order               : Association to SalesOrders @mandatory;
      product             : Association to Products @mandatory;
      productNameSnapshot : String(100);
      quantity            : Integer @mandatory;
      unitPriceSnapshot   : Decimal(10, 2);
      lineTotal           : Decimal(12, 2) default 0.00;
      lineNotes           : String(500);
}