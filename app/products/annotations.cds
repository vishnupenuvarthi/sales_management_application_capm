using SalesService from '../../srv/sales-services';

annotate SalesService.Products with @(
  UI.HeaderInfo: {
    TypeName       : 'Product',
    TypeNamePlural : 'Products',
    Title          : { Value: name },
    Description    : { Value: ID }
  },

  UI.HeaderFacets: [
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'ProductPriceFacet',
      Target : '@UI.DataPoint#Price'
    },
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'ProductStockFacet',
      Target : '@UI.DataPoint#Stock'
    }
  ],

  UI.DataPoint #Price: {
    Value : unitPrice,
    Title : 'Unit Price'
  },

  UI.DataPoint #Stock: {
    Value       : unitsInStock,
    Title       : 'Units in Stock',
    Criticality : (unitsInStock > 0 ? 3 : 2)
  },

  UI.SelectionFields: [
    category_ID,
    discontinued,
    isExternal
  ],

  UI.LineItem: [
    { Value: ID },
    { Value: name },
    { Value: category_ID },
    { Value: unitPrice },
    { Value: unitsInStock },
    {
      $Type       : 'UI.DataField',
      Value       : discontinued,
      Criticality : (discontinued ? 1 : 3)
    },
    { Value: isExternal },
    { Value: lastSyncedAt },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.EntityContainer/syncNorthwind',
      Label  : 'Sync Northwind'
    }
  ],

  UI.FieldGroup #GeneralInfo: {
    Data: [
      { Value: ID },
      { Value: name },
      { Value: category_ID },
      { Value: unitPrice },
      { Value: unitsInStock },
      { Value: discontinued }
    ]
  },

  UI.FieldGroup #SyncInfo: {
    Data: [
      { Value: isExternal },
      { Value: externalId },
      { Value: lastSyncedAt }
    ]
  },

  UI.Facets: [
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'ProductGeneralFacet',
      Label  : 'Product Details',
      Target : '@UI.FieldGroup#GeneralInfo'
    },
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'ProductSyncFacet',
      Label  : 'Northwind Sync Info',
      Target : '@UI.FieldGroup#SyncInfo'
    }
  ]
);
