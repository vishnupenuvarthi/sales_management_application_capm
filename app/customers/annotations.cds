using SalesService from '../../srv/sales-services';

annotate SalesService.Customers with @(
  UI.HeaderInfo: {
    TypeName       : 'Customer',
    TypeNamePlural : 'Customers',
    Title          : { Value: name },
    Description    : { Value: ID }
  },

  UI.HeaderFacets: [
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'CustomerActiveFacet',
      Target : '@UI.DataPoint#ActiveStatus'
    }
  ],

  UI.DataPoint #ActiveStatus: {
    Value       : active,
    Title       : 'Active',
    Criticality : (active ? 3 : 1)
  },

  UI.SelectionFields: [
    ID,
    name,
    active,
    city,
    country
  ],

  UI.LineItem: [
    { Value: ID },
    { Value: name },
    { Value: email },
    {
      $Type       : 'UI.DataField',
      Value       : active,
      Criticality : (active ? 3 : 1)
    },
    { Value: phone },
    { Value: city },
    { Value: country }
  ],

  UI.FieldGroup #GeneralInfo: {
    Data: [
      { Value: ID },
      { Value: name },
      { Value: email },
      { Value: active }
    ]
  },

  UI.FieldGroup #ContactInfo: {
    Data: [
      { Value: phone },
      { Value: address },
      { Value: city },
      { Value: country }
    ]
  },

  UI.Facets: [
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'CustomerGeneralFacet',
      Label  : 'Customer Details',
      Target : '@UI.FieldGroup#GeneralInfo'
    },
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'CustomerContactFacet',
      Label  : 'Contact & Address',
      Target : '@UI.FieldGroup#ContactInfo'
    }
  ]
);
