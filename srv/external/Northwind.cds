@cds.external
service Northwind {
  entity Categories {
    key CategoryID   : Integer;
        CategoryName : String(15);
        Description  : String;
  }

  entity Products {
    key ProductID       : Integer;
        ProductName     : String(40);
        SupplierID      : Integer;
        CategoryID      : Integer;
        QuantityPerUnit : String(20);
        UnitPrice       : Decimal(19, 4);
        UnitsInStock    : Integer;
        UnitsOnOrder    : Integer;
        ReorderLevel    : Integer;
        Discontinued    : Boolean;
  }
}
