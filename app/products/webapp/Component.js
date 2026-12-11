sap.ui.loader.config({
  paths: {
    "sales/shared": "/shared"
  }
});

sap.ui.define(
  ["sap/ui/core/UIComponent"],
  function (UIComponent) {
    "use strict";

    return UIComponent.extend("sales.products.Component", {
      metadata: {
        manifest: "json"
      }
    });
  }
);
