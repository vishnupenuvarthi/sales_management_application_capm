using SalesService from '../../srv/sales-services';

annotate SalesService.Categories with @(
  UI.HeaderInfo: {
    TypeName       : 'Category',
    TypeNamePlural : 'Categories',
    Title          : { Value: name },
    Description    : { Value: ID }
  },

  UI.SelectionFields: [
    ID,
    name,
    isExternal
  ],

  UI.LineItem: [
    { Value: ID },
    { Value: name },
    { Value: description },
    { Value: isExternal },
    { Value: externalId },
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
      { Value: description }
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
      ID     : 'CategoryGeneralFacet',
      Label  : 'Category Details',
      Target : '@UI.FieldGroup#GeneralInfo'
    },
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'CategorySyncFacet',
      Label  : 'Northwind Sync Info',
      Target : '@UI.FieldGroup#SyncInfo'
    }
  ]
);
