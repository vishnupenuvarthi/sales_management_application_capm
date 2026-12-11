using SalesService from '../srv/sales-services';

// ============================================================================
// Shared Fiori UI Annotations: Labels, ValueHelps, SideEffects & Capabilities
// ============================================================================

annotate SalesService.Categories with @(
  title               : 'Category',
  Common.SemanticKey  : [ID]
) {
  ID           @Core.Immutable @Common.Label: 'Category ID';
  name         @Common.Label: 'Category Name';
  description  @Common.Label: 'Description' @UI.MultiLineText;
  isExternal   @Common.Label: 'From Northwind' @Common.FieldControl: #ReadOnly;
  externalId   @Common.Label: 'Northwind ID' @Common.FieldControl: #ReadOnly;
  lastSyncedAt @Common.Label: 'Last Synced At' @Common.FieldControl: #ReadOnly;
};

annotate SalesService.Products with @(
  title               : 'Product',
  Common.SemanticKey  : [ID]
) {
  ID           @Core.Immutable @Common.Label: 'Product ID';
  name         @Common.Label: 'Product Name';
  unitPrice    @Common.Label: 'Unit Price';
  unitsInStock @Common.Label: 'Units in Stock';
  discontinued @Common.Label: 'Discontinued';
  category     @(
    Common.Label               : 'Category',
    Common.Text                : category.name,
    Common.TextArrangement     : #TextFirst,
    Common.ValueListWithFixedValues: true,
    Common.ValueList           : {
      CollectionPath: 'Categories',
      Parameters    : [
        { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: category_ID, ValueListProperty: 'ID' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'name' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'description' }
      ]
    }
  );
  isExternal   @Common.Label: 'From Northwind' @Common.FieldControl: #ReadOnly;
  externalId   @Common.Label: 'Northwind ID' @Common.FieldControl: #ReadOnly;
  lastSyncedAt @Common.Label: 'Last Synced At' @Common.FieldControl: #ReadOnly;
};

annotate SalesService.Customers with @(
  title               : 'Customer',
  Common.SemanticKey  : [ID]
) {
  ID      @Core.Immutable @Common.Label: 'Customer ID';
  name    @Common.Label: 'Customer Name';
  email   @Common.Label: 'Email';
  active  @Common.Label: 'Active';
  phone   @Common.Label: 'Phone';
  address @Common.Label: 'Address' @UI.MultiLineText;
  city    @Common.Label: 'City';
  country @Common.Label: 'Country';
};

annotate SalesService.SalesOrders with @(
  title               : 'Sales Order',
  Common.SemanticKey  : [ID],
  Capabilities.NavigationRestrictions: {
    RestrictedProperties: [
      {
        NavigationProperty: items,
        InsertRestrictions: { Insertable: (status = 'Draft') },
        UpdateRestrictions: { Updatable: (status = 'Draft') },
        DeleteRestrictions: { Deletable: (status = 'Draft') }
      }
    ]
  },
  Common.SideEffects #ItemsChanged: {
    SourceEntities  : [items],
    TargetProperties: ['totalAmount']
  }
) {
  ID              @Core.Computed @Common.Label: 'Order ID';
  customer        @(
    Common.Label           : 'Customer',
    Common.Text            : customer.name,
    Common.TextArrangement : #TextFirst,
    Common.ValueList       : {
      CollectionPath: 'Customers',
      Parameters    : [
        { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: customer_ID, ValueListProperty: 'ID' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'name' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'email' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'city' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'active' }
      ]
    }
  );
  orderDate       @Common.Label: 'Order Date';
  status          @Common.Label: 'Status';
  totalAmount     @Common.Label: 'Total Amount' @Measures.ISOCurrency: currency;
  currency        @Common.Label: 'Currency';
  notes           @Common.Label: 'Order Notes' @UI.MultiLineText;
  reviewedBy      @Common.Label: 'Reviewed By';
  reviewedAt      @Common.Label: 'Reviewed At';
  rejectionReason @Common.Label: 'Rejection Reason' @UI.MultiLineText;
} actions {
  submit  @(
    Core.OperationAvailable: ($self.status = 'Draft'),
    Common.SideEffects     : { TargetProperties: ['in/status', 'in/totalAmount'] }
  );
  approve @(
    Core.OperationAvailable: ($self.status = 'Submitted'),
    Common.SideEffects     : { TargetProperties: ['in/status', 'in/reviewedBy', 'in/reviewedAt', 'in/rejectionReason'] }
  );
  reject @(
    Core.OperationAvailable: ($self.status = 'Submitted'),
    Common.SideEffects     : { TargetProperties: ['in/status', 'in/reviewedBy', 'in/reviewedAt', 'in/rejectionReason'] }
  )(
    reason @(
      Common.Label       : 'Rejection Reason',
      Common.FieldControl: #Mandatory,
      UI.MultiLineText
    )
  );
  reopen  @(
    Core.OperationAvailable: ($self.status = 'Rejected'),
    Common.SideEffects     : { TargetProperties: ['in/status'] }
  );
  confirm @(
    Core.OperationAvailable: ($self.status = 'Approved'),
    Common.SideEffects     : { TargetProperties: ['in/status'] }
  );
  cancel  @(
    Core.OperationAvailable: ($self.status != 'Confirmed' and $self.status != 'Cancelled'),
    Common.SideEffects     : { TargetProperties: ['in/status'] }
  );
};

annotate SalesService.SalesOrderItems with @(
  title: 'Order Item',
  Common.SideEffects #ItemCalc: {
    SourceProperties: [product_ID, quantity],
    TargetProperties: ['productNameSnapshot', 'unitPriceSnapshot', 'lineTotal', 'order/totalAmount']
  }
) {
  ID                  @Core.Computed @Common.Label: 'Item ID';
  order               @Common.Label: 'Sales Order';
  product             @(
    Common.Label           : 'Product',
    Common.Text            : product.name,
    Common.TextArrangement : #TextFirst,
    Common.ValueList       : {
      CollectionPath: 'Products',
      Parameters    : [
        { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: product_ID, ValueListProperty: 'ID' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'name' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'unitPrice' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'unitsInStock' },
        { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'discontinued' }
      ]
    }
  );
  productNameSnapshot @Common.Label: 'Product Name (Snapshot)';
  quantity            @Common.Label: 'Quantity';
  unitPriceSnapshot   @Common.Label: 'Unit Price (Snapshot)';
  lineTotal           @Common.Label: 'Line Total';
  lineNotes           @Common.Label: 'Line Notes';
};

annotate SalesService.syncNorthwind with @(
  Common.SideEffects: {
    TargetEntities: [
      '/SalesService.EntityContainer/Products',
      '/SalesService.EntityContainer/Categories'
    ]
  }
);
