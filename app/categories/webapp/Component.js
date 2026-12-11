sap.ui.loader.config({
  paths: {
    "sales/shared": "/shared"
  }
});

sap.ui.define(
  ["sap/ui/core/UIComponent"],
  function (UIComponent) {
    "use strict";

    return UIComponent.extend("sales.categories.Component", {
      metadata: {
        manifest: "json"
      }
    });
  }
);
