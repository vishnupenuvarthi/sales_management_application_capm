sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Label",
    "sap/m/Input",
    "sap/m/TextArea",
    "sap/m/Select",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/core/Item",
    "sap/ui/layout/form/SimpleForm",
    "sales/shared/SalesApi"
  ],
  function (
    Controller,
    JSONModel,
    Dialog,
    Button,
    Label,
    Input,
    TextArea,
    Select,
    MessageBox,
    MessageToast,
    Item,
    SimpleForm,
    SalesApi
  ) {
    "use strict";

    return Controller.extend("sales.orders.controller.SalesOrdersList", {
      onInit: function () {
        this._model = new JSONModel({
          busy: false,
          loaded: false,
          selectedRole: SalesApi.getSelectedRole(),
          search: "",
          statusFilter: "ALL",
          orders: [],
          filteredOrders: [],
          count: 0
        });
        this._model.setSizeLimit(1000);
        this.getView().setModel(this._model, "vm");
        this.getOwnerComponent()
          .getRouter()
          .getRoute("list")
          .attachPatternMatched(this._onRouteMatched, this);
      },

      _onRouteMatched: function () {
        this._model.setProperty("/selectedRole", SalesApi.getSelectedRole());
        this.loadOrders();
      },

      onRoleChange: function (oEvent) {
        const key = oEvent.getSource().getSelectedKey();
        SalesApi.setSelectedRole(key);
        this.loadOrders();
      },

      onRefresh: function () {
        this.loadOrders();
      },

      loadOrders: async function () {
        this._model.setProperty("/busy", true);
        try {
          const data = await SalesApi.request(
            "GET",
            "SalesOrders?$expand=customer&$orderby=orderDate desc"
          );
          const rows = (data && data.value ? data.value : []).map((o) => ({
            ...o,
            customerDisplay: o.customer ? `${o.customer.name} (${o.customer_ID})` : o.customer_ID,
            statusState: SalesApi.statusState(o.status),
            orderDateFormatted: SalesApi.formatDateTime(o.orderDate),
            totalFormatted: SalesApi.formatMoney(o.totalAmount)
          }));
          this._model.setProperty("/orders", rows);
          this._model.setProperty("/loaded", true);
          this._applyFilters();
        } catch (err) {
          MessageBox.error(err.message);
        } finally {
          this._model.setProperty("/busy", false);
        }
      },

      onFilterChange: function () {
        this._applyFilters();
      },

      _applyFilters: function () {
        const orders = this._model.getProperty("/orders") || [];
        const query = (this._model.getProperty("/search") || "").trim().toLowerCase();
        const statusFilter = this._model.getProperty("/statusFilter") || "ALL";

        const filtered = orders.filter((o) => {
          if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
          if (!query) return true;
          return [o.ID, o.customerDisplay, o.notes, o.reviewedBy]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(query));
        });

        this._model.setProperty("/filteredOrders", filtered);
        this._model.setProperty("/count", filtered.length);
      },

      onOrderPress: function (oEvent) {
        const ctx = oEvent.getSource().getBindingContext("vm");
        const orderId = ctx.getProperty("ID");
        this.getOwnerComponent().getRouter().navTo("detail", {
          orderId: encodeURIComponent(orderId)
        });
      },

      onOpenCreateOrder: async function () {
        let customers = [];
        try {
          const res = await SalesApi.request("GET", "Customers?$orderby=name");
          customers = (res && res.value) || [];
        } catch (err) {
          MessageBox.error(err.message);
          return;
        }

        const activeCustomers = customers.filter((c) => c.active);
        if (activeCustomers.length === 0) {
          MessageBox.warning(
            "No active customers exist yet. Open the 'Customers' app first and create an active customer."
          );
          return;
        }

        const idInput = new Input({ placeholder: "Optional (auto-generated if blank)" });
        const customerSelect = new Select({
          width: "100%",
          items: activeCustomers.map(
            (c) => new Item({ key: c.ID, text: `${c.name} (${c.ID})` })
          )
        });
        const currencyInput = new Input({ value: "USD" });
        const notesInput = new TextArea({ rows: 3, width: "100%", placeholder: "Order notes..." });

        const dialog = new Dialog({
          title: "Create Draft Sales Order",
          contentWidth: "28rem",
          content: [
            new SimpleForm({
              editable: true,
              layout: "ResponsiveGridLayout",
              content: [
                new Label({ text: "Order ID" }),
                idInput,
                new Label({ text: "Customer", required: true }),
                customerSelect,
                new Label({ text: "Currency" }),
                currencyInput,
                new Label({ text: "Notes" }),
                notesInput
              ]
            })
          ],
          beginButton: new Button({
            text: "Create",
            type: "Emphasized",
            press: async () => {
              const payload = {
                customer_ID: customerSelect.getSelectedKey(),
                currency: currencyInput.getValue().trim() || "USD",
                notes: notesInput.getValue().trim() || null
              };
              const customId = idInput.getValue().trim();
              if (customId) payload.ID = customId;

              try {
                const created = await SalesApi.request("POST", "SalesOrders", payload);
                dialog.close();
                MessageToast.show(`Draft order ${created.ID} created`);
                this.getOwnerComponent().getRouter().navTo("detail", {
                  orderId: encodeURIComponent(created.ID)
                });
              } catch (err) {
                MessageBox.error(err.message);
              }
            }
          }),
          endButton: new Button({
            text: "Cancel",
            press: () => dialog.close()
          }),
          afterClose: () => dialog.destroy()
        });

        dialog.open();
      }
    });
  }
);
