sap.ui.loader.config({
  paths: {
    "sales/shared": "/shared"
  }
});

sap.ui.define(
  ["sap/ui/core/UIComponent"],
  function (UIComponent) {
    "use strict";

    return UIComponent.extend("sales.orders.Component", {
      metadata: {
        manifest: "json"
      },

      init: function () {
        UIComponent.prototype.init.apply(this, arguments);
        this.getRouter().initialize();
      }
    });
  }
);
