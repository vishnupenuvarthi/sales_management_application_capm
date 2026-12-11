using SalesService from '../../srv/sales-services';

annotate SalesService.SalesOrders with @(
  UI.UpdateHidden: (status != 'Draft'),
  UI.DeleteHidden: (status != 'Draft'),

  UI.HeaderInfo: {
    TypeName       : 'Sales Order',
    TypeNamePlural : 'Sales Orders',
    Title          : { Value: ID },
    Description    : { Value: customer.name }
  },

  UI.HeaderFacets: [
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'HeaderStatus',
      Target : '@UI.DataPoint#Status'
    },
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'HeaderTotal',
      Target : '@UI.DataPoint#TotalAmount'
    },
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'HeaderDate',
      Target : '@UI.DataPoint#OrderDate'
    }
  ],

  UI.DataPoint #Status: {
    Value       : status,
    Title       : 'Status',
    Criticality : (
      status = 'Approved' or status = 'Confirmed' ? 3 :
      (status = 'Rejected' or status = 'Cancelled' ? 1 :
      (status = 'Submitted' ? 2 : 0))
    )
  },

  UI.DataPoint #TotalAmount: {
    Value : totalAmount,
    Title : 'Order Total'
  },

  UI.DataPoint #OrderDate: {
    Value : orderDate,
    Title : 'Order Date'
  },

  UI.SelectionFields: [
    status,
    customer_ID,
    orderDate,
    currency
  ],

  UI.LineItem: [
    {
      $Type : 'UI.DataField',
      Value : ID
    },
    {
      $Type : 'UI.DataField',
      Value : customer_ID
    },
    {
      $Type       : 'UI.DataField',
      Value       : status,
      Criticality : (
        status = 'Approved' or status = 'Confirmed' ? 3 :
        (status = 'Rejected' or status = 'Cancelled' ? 1 :
        (status = 'Submitted' ? 2 : 0))
      )
    },
    {
      $Type : 'UI.DataField',
      Value : orderDate
    },
    {
      $Type : 'UI.DataField',
      Value : totalAmount
    },
    {
      $Type : 'UI.DataField',
      Value : reviewedBy
    },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.submit',
      Label  : 'Submit'
    },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.approve',
      Label  : 'Approve'
    },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.reject',
      Label  : 'Reject'
    },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.reopen',
      Label  : 'Reopen'
    },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.confirm',
      Label  : 'Confirm'
    },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.cancel',
      Label  : 'Cancel Order'
    }
  ],

  UI.Identification: [
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.submit',
      Label  : 'Submit'
    },
    {
      $Type       : 'UI.DataFieldForAction',
      Action      : 'SalesService.approve',
      Label       : 'Approve',
      Criticality : 3
    },
    {
      $Type       : 'UI.DataFieldForAction',
      Action      : 'SalesService.reject',
      Label       : 'Reject',
      Criticality : 1
    },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.reopen',
      Label  : 'Reopen to Draft'
    },
    {
      $Type       : 'UI.DataFieldForAction',
      Action      : 'SalesService.confirm',
      Label       : 'Confirm',
      Criticality : 3
    },
    {
      $Type  : 'UI.DataFieldForAction',
      Action : 'SalesService.cancel',
      Label  : 'Cancel Order'
    }
  ],

  UI.FieldGroup #OrderInfo: {
    Data: [
      { Value: customer_ID },
      { Value: currency },
      { Value: orderDate },
      { Value: totalAmount },
      { Value: notes }
    ]
  },

  UI.FieldGroup #ApprovalInfo: {
    Data: [
      { Value: reviewedBy },
      { Value: reviewedAt },
      { Value: rejectionReason }
    ]
  },

  UI.Facets: [
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'OrderInfoFacet',
      Label  : 'Order Details',
      Target : '@UI.FieldGroup#OrderInfo'
    },
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'OrderItemsFacet',
      Label  : 'Order Items',
      Target : 'items/@UI.LineItem'
    },
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'ApprovalInfoFacet',
      Label  : 'Approval & Review',
      Target : '@UI.FieldGroup#ApprovalInfo'
    }
  ]
);

annotate SalesService.SalesOrderItems with @(
  UI.CreateHidden: (order.status != 'Draft'),
  UI.UpdateHidden: (order.status != 'Draft'),
  UI.DeleteHidden: (order.status != 'Draft'),

  UI.HeaderInfo: {
    TypeName       : 'Order Item',
    TypeNamePlural : 'Order Items',
    Title          : { Value: productNameSnapshot },
    Description    : { Value: ID }
  },

  UI.LineItem: [
    { Value: ID },
    { Value: product_ID },
    { Value: productNameSnapshot },
    { Value: quantity },
    { Value: unitPriceSnapshot },
    { Value: lineTotal },
    { Value: lineNotes }
  ],

  UI.FieldGroup #ItemDetails: {
    Data: [
      { Value: product_ID },
      { Value: quantity },
      { Value: lineNotes },
      { Value: productNameSnapshot },
      { Value: unitPriceSnapshot },
      { Value: lineTotal }
    ]
  },

  UI.Facets: [
    {
      $Type  : 'UI.ReferenceFacet',
      ID     : 'ItemDetailsFacet',
      Label  : 'Order Item Details',
      Target : '@UI.FieldGroup#ItemDetails'
    }
  ]
);
