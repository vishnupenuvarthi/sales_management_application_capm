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
    "sap/m/StepInput",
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
    StepInput,
    MessageBox,
    MessageToast,
    Item,
    SimpleForm,
    SalesApi
  ) {
    "use strict";

    return Controller.extend("sales.orders.controller.SalesOrderDetail", {
      onInit: function () {
        this._model = new JSONModel({
          busy: false,
          editing: false,
          selectedRole: SalesApi.getSelectedRole(),
          customers: [],
          items: []
        });
        this.getView().setModel(this._model, "order");
        this.getOwnerComponent()
          .getRouter()
          .getRoute("detail")
          .attachPatternMatched(this._onRouteMatched, this);
      },

      _onRouteMatched: function (oEvent) {
        this._orderId = decodeURIComponent(oEvent.getParameter("arguments").orderId);
        this._model.setProperty("/selectedRole", SalesApi.getSelectedRole());
        this._model.setProperty("/editing", false);
        this._loadOrder();
      },

      onNavBack: function () {
        this.getOwnerComponent().getRouter().navTo("list");
      },

      onRoleChange: function (oEvent) {
        SalesApi.setSelectedRole(oEvent.getSource().getSelectedKey());
        this._loadOrder();
      },

      _loadOrder: async function () {
        this._model.setProperty("/busy", true);
        try {
          const key = SalesApi.odataKey(this._orderId);
          const [orderData, customersRes] = await Promise.all([
            SalesApi.request("GET", `SalesOrders(${key})?$expand=customer,items`),
            SalesApi.request("GET", "Customers?$orderby=name")
          ]);
          const activeCustomers = ((customersRes && customersRes.value) || []).filter((c) => c.active);
          this._applyOrderData(orderData, activeCustomers);
        } catch (err) {
          MessageBox.error(err.message);
        } finally {
          this._model.setProperty("/busy", false);
        }
      },

      _applyOrderData: function (o, customers) {
        const items = (o.items || []).map((it) => ({
          ...it,
          unitPriceFormatted: SalesApi.formatMoney(it.unitPriceSnapshot),
          lineTotalFormatted: SalesApi.formatMoney(it.lineTotal)
        }));
        const status = o.status;
        const editing = Boolean(this._model.getProperty("/editing"));
        const isDraft = status === "Draft";
        const isTerminal = status === "Confirmed" || status === "Cancelled";

        this._model.setData({
          busy: false,
          editing: editing && isDraft,
          selectedRole: SalesApi.getSelectedRole(),
          customers: customers || this._model.getProperty("/customers") || [],
          ID: o.ID,
          customer_ID: o.customer_ID,
          customerDisplay: o.customer ? `${o.customer.name} (${o.customer_ID})` : o.customer_ID,
          status: status,
          statusState: SalesApi.statusState(status),
          currency: o.currency || "USD",
          notes: o.notes || "",
          orderDate: o.orderDate,
          orderDateFormatted: SalesApi.formatDateTime(o.orderDate),
          totalAmount: o.totalAmount,
          totalFormatted: SalesApi.formatMoney(o.totalAmount),
          reviewedBy: o.reviewedBy,
          reviewedAtFormatted: SalesApi.formatDateTime(o.reviewedAt),
          rejectionReason: o.rejectionReason,
          items: items,
          itemCount: items.length,
          editCustomerId: o.customer_ID,
          editCurrency: o.currency || "USD",
          editNotes: o.notes || "",
          isDraft: isDraft,
          canStartEdit: isDraft && !editing,
          canDelete: isDraft && !editing,
          canSubmit: isDraft && !editing,
          canApprove: status === "Submitted",
          canReject: status === "Submitted",
          canReopen: status === "Rejected",
          canConfirm: status === "Approved",
          canCancel: !isTerminal && !editing
        });
      },

      onStartEdit: function () {
        this._model.setProperty("/editing", true);
        this._model.setProperty("/canStartEdit", false);
        this._model.setProperty("/canDelete", false);
        this._model.setProperty("/canSubmit", false);
        this._model.setProperty("/canCancel", false);
      },

      onCancelEdit: function () {
        this._model.setProperty("/editing", false);
        this._loadOrder();
      },

      onSaveHeader: async function () {
        const key = SalesApi.odataKey(this._orderId);
        const payload = {
          customer_ID: this._model.getProperty("/editCustomerId"),
          currency: (this._model.getProperty("/editCurrency") || "USD").trim(),
          notes: (this._model.getProperty("/editNotes") || "").trim() || null
        };
        try {
          await SalesApi.request("PATCH", `SalesOrders(${key})`, payload);
          this._model.setProperty("/editing", false);
          MessageToast.show("Order updated");
          await this._loadOrder();
        } catch (err) {
          MessageBox.error(err.message);
        }
      },

      onDeleteOrder: function () {
        MessageBox.confirm(`Delete Draft order ${this._orderId}?`, {
          onClose: async (action) => {
            if (action !== MessageBox.Action.OK) return;
            try {
              await SalesApi.request("DELETE", `SalesOrders(${SalesApi.odataKey(this._orderId)})`);
              MessageToast.show(`Order ${this._orderId} deleted`);
              this.onNavBack();
            } catch (err) {
              MessageBox.error(err.message);
            }
          }
        });
      },

      onAddItem: async function () {
        let products = [];
        try {
          const res = await SalesApi.request("GET", "Products?$orderby=name");
          products = (res && res.value) || [];
        } catch (err) {
          MessageBox.error(err.message);
          return;
        }

        const sellable = products.filter((p) => !p.discontinued);
        if (sellable.length === 0) {
          MessageBox.warning(
            "No active products available. Open 'Products Catalog' and sync Northwind or create a product first."
          );
          return;
        }

        const productSelect = new Select({
          width: "100%",
          items: sellable.map(
            (p) =>
              new Item({
                key: p.ID,
                text: `${p.name} (${p.ID}) — $${SalesApi.formatMoney(p.unitPrice)}`
              })
          )
        });
        const qtyInput = new StepInput({ value: 1, min: 1, step: 1, width: "100%" });
        const notesInput = new Input({ placeholder: "Optional line notes..." });

        const dialog = new Dialog({
          title: "Add Order Item",
          contentWidth: "28rem",
          content: [
            new SimpleForm({
              editable: true,
              layout: "ResponsiveGridLayout",
              content: [
                new Label({ text: "Product", required: true }),
                productSelect,
                new Label({ text: "Quantity", required: true }),
                qtyInput,
                new Label({ text: "Line Notes" }),
                notesInput
              ]
            })
          ],
          beginButton: new Button({
            text: "Add",
            type: "Emphasized",
            press: async () => {
              try {
                await SalesApi.request(
                  "POST",
                  `SalesOrders(${SalesApi.odataKey(this._orderId)})/items`,
                  {
                    product_ID: productSelect.getSelectedKey(),
                    quantity: Number(qtyInput.getValue()),
                    lineNotes: notesInput.getValue().trim() || null
                  }
                );
                dialog.close();
                MessageToast.show("Item added");
                await this._loadOrder();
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
      },

      onEditItem: async function (oEvent) {
        const item = oEvent.getSource().getBindingContext("order").getObject();
        let products = [];
        try {
          const res = await SalesApi.request("GET", "Products?$orderby=name");
          products = ((res && res.value) || []).filter((p) => !p.discontinued || p.ID === item.product_ID);
        } catch (err) {
          MessageBox.error(err.message);
          return;
        }

        const productSelect = new Select({
          width: "100%",
          selectedKey: item.product_ID,
          items: products.map(
            (p) =>
              new Item({
                key: p.ID,
                text: `${p.name} (${p.ID}) — $${SalesApi.formatMoney(p.unitPrice)}`
              })
          )
        });
        const qtyInput = new StepInput({ value: Number(item.quantity), min: 1, step: 1, width: "100%" });
        const notesInput = new Input({ value: item.lineNotes || "" });

        const dialog = new Dialog({
          title: `Edit Item ${item.ID}`,
          contentWidth: "28rem",
          content: [
            new SimpleForm({
              editable: true,
              layout: "ResponsiveGridLayout",
              content: [
                new Label({ text: "Product", required: true }),
                productSelect,
                new Label({ text: "Quantity", required: true }),
                qtyInput,
                new Label({ text: "Line Notes" }),
                notesInput
              ]
            })
          ],
          beginButton: new Button({
            text: "Save",
            type: "Emphasized",
            press: async () => {
              const payload = {
                quantity: Number(qtyInput.getValue()),
                lineNotes: notesInput.getValue().trim() || null
              };
              if (productSelect.getSelectedKey() !== item.product_ID) {
                payload.product_ID = productSelect.getSelectedKey();
              }
              try {
                await SalesApi.request(
                  "PATCH",
                  `SalesOrders(${SalesApi.odataKey(this._orderId)})/items(${SalesApi.odataKey(item.ID)})`,
                  payload
                );
                dialog.close();
                MessageToast.show("Item updated");
                await this._loadOrder();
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
      },

      onDeleteItem: function (oEvent) {
        const item = oEvent.getSource().getBindingContext("order").getObject();
        MessageBox.confirm(`Remove item '${item.productNameSnapshot}' (${item.ID})?`, {
          onClose: async (action) => {
            if (action !== MessageBox.Action.OK) return;
            try {
              await SalesApi.request(
                "DELETE",
                `SalesOrders(${SalesApi.odataKey(this._orderId)})/items(${SalesApi.odataKey(item.ID)})`
              );
              MessageToast.show("Item removed");
              await this._loadOrder();
            } catch (err) {
              MessageBox.error(err.message);
            }
          }
        });
      },

      _runWorkflowAction: async function (actionName, body, successMsg) {
        this._model.setProperty("/busy", true);
        try {
          const updated = await SalesApi.request(
            "POST",
            `SalesOrders(${SalesApi.odataKey(this._orderId)})/SalesService.${actionName}`,
            body || {}
          );
          this._applyOrderData(updated);
          MessageToast.show(successMsg);
        } catch (err) {
          MessageBox.error(err.message);
        } finally {
          this._model.setProperty("/busy", false);
        }
      },

      onSubmit: function () {
        this._runWorkflowAction("submit", {}, "Order submitted for approval");
      },

      onApprove: function () {
        this._runWorkflowAction("approve", {}, "Order approved");
      },

      onReject: function () {
        const reasonInput = new TextArea({
          rows: 3,
          width: "100%",
          placeholder: "Enter mandatory rejection reason..."
        });
        const dialog = new Dialog({
          title: "Reject Sales Order",
          contentWidth: "26rem",
          content: [
            new SimpleForm({
              editable: true,
              layout: "ResponsiveGridLayout",
              content: [
                new Label({ text: "Rejection Reason", required: true }),
                reasonInput
              ]
            })
          ],
          beginButton: new Button({
            text: "Reject",
            type: "Reject",
            press: async () => {
              const reason = reasonInput.getValue();
              if (!reason || !reason.trim()) {
                MessageBox.warning("Rejection reason is mandatory.");
                return;
              }
              dialog.close();
              await this._runWorkflowAction("reject", { reason: reason.trim() }, "Order rejected");
            }
          }),
          endButton: new Button({
            text: "Cancel",
            press: () => dialog.close()
          }),
          afterClose: () => dialog.destroy()
        });
        dialog.open();
      },

      onReopen: function () {
        this._runWorkflowAction("reopen", {}, "Order reopened to Draft");
      },

      onConfirm: function () {
        this._runWorkflowAction("confirm", {}, "Order permanently confirmed");
      },

      onCancelOrder: function () {
        MessageBox.confirm(`Permanently cancel order ${this._orderId}?`, {
          onClose: async (action) => {
            if (action !== MessageBox.Action.OK) return;
            await this._runWorkflowAction("cancel", {}, "Order cancelled");
          }
        });
      }
    });
  }
);
