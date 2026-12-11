sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Label",
    "sap/m/Input",
    "sap/m/Select",
    "sap/m/Switch",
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
    Select,
    Switch,
    MessageBox,
    MessageToast,
    Item,
    SimpleForm,
    SalesApi
  ) {
    "use strict";

    return Controller.extend("sales.products.controller.ProductsList", {
      onInit: function () {
        this._model = new JSONModel({
          busy: false,
          loaded: false,
          selectedRole: SalesApi.getSelectedRole(),
          search: "",
          categoryFilter: "ALL",
          statusFilter: "ALL",
          categoryFilterItems: [{ ID: "ALL", name: "All Categories" }],
          categories: [],
          products: [],
          filteredProducts: [],
          count: 0
        });
        this._model.setSizeLimit(1000);
        this.getView().setModel(this._model, "vm");
        this.loadData();
      },

      onRoleChange: function (oEvent) {
        SalesApi.setSelectedRole(oEvent.getSource().getSelectedKey());
        this.loadData();
      },

      onRefresh: function () {
        this.loadData();
      },

      loadData: async function () {
        this._model.setProperty("/busy", true);
        try {
          const [prodRes, catRes] = await Promise.all([
            SalesApi.request("GET", "Products?$expand=category&$orderby=name"),
            SalesApi.request("GET", "Categories?$orderby=name")
          ]);
          const cats = (catRes && catRes.value) || [];
          const prods = ((prodRes && prodRes.value) || []).map((p) => ({
            ...p,
            categoryDisplay: p.category ? `${p.category.name} (${p.category_ID})` : p.category_ID,
            unitPriceFormatted: SalesApi.formatMoney(p.unitPrice),
            statusText: p.discontinued ? "Discontinued" : "Active",
            statusState: p.discontinued ? "Error" : "Success",
            sourceText: p.isExternal ? "Northwind" : "Local",
            lastSyncedFormatted: SalesApi.formatDateTime(p.lastSyncedAt)
          }));

          this._model.setProperty("/categories", cats);
          this._model.setProperty("/categoryFilterItems", [
            { ID: "ALL", name: "All Categories" },
            ...cats
          ]);
          this._model.setProperty("/products", prods);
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
        const products = this._model.getProperty("/products") || [];
        const query = (this._model.getProperty("/search") || "").trim().toLowerCase();
        const catFilter = this._model.getProperty("/categoryFilter") || "ALL";
        const statusFilter = this._model.getProperty("/statusFilter") || "ALL";

        const filtered = products.filter((p) => {
          if (catFilter !== "ALL" && p.category_ID !== catFilter) return false;
          if (statusFilter === "ACTIVE" && p.discontinued) return false;
          if (statusFilter === "DISC" && !p.discontinued) return false;
          if (!query) return true;
          return [p.ID, p.name, p.categoryDisplay]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(query));
        });

        this._model.setProperty("/filteredProducts", filtered);
        this._model.setProperty("/count", filtered.length);
      },

      onSyncNorthwind: async function () {
        this._model.setProperty("/busy", true);
        try {
          const report = await SalesApi.request("POST", "syncNorthwind", {});
          const c = report.categories || {};
          const p = report.products || {};
          MessageBox.success(
            `Northwind Sync Completed:\n\n` +
              `Categories — Read: ${c.read}, Inserted: ${c.inserted}, Updated: ${c.updated}, Failed: ${c.failed}\n` +
              `Products — Read: ${p.read}, Inserted: ${p.inserted}, Updated: ${p.updated}, Failed: ${p.failed}`
          );
          await this.loadData();
        } catch (err) {
          MessageBox.error(err.message);
        } finally {
          this._model.setProperty("/busy", false);
        }
      },

      onCreateProduct: function () {
        this._openProductDialog(null);
      },

      onEditProduct: function (oEvent) {
        const item = oEvent.getSource().getBindingContext("vm").getObject();
        this._openProductDialog(item);
      },

      _openProductDialog: function (existing) {
        const cats = this._model.getProperty("/categories") || [];
        if (cats.length === 0) {
          MessageBox.warning("Create a Category (or run Sync Northwind) before creating a Product.");
          return;
        }
        const isEdit = Boolean(existing);

        const idInput = new Input({
          value: existing ? existing.ID : "",
          editable: !isEdit,
          placeholder: "e.g. PROD-1"
        });
        const nameInput = new Input({ value: existing ? existing.name : "" });
        const catSelect = new Select({
          width: "100%",
          selectedKey: existing ? existing.category_ID : cats[0].ID,
          items: cats.map((c) => new Item({ key: c.ID, text: `${c.name} (${c.ID})` }))
        });
        const priceInput = new Input({
          type: "Number",
          value: existing ? String(existing.unitPrice) : "0"
        });
        const stockInput = new Input({
          type: "Number",
          value: existing ? String(existing.unitsInStock ?? 0) : "0"
        });
        const discSwitch = new Switch({
          state: existing ? Boolean(existing.discontinued) : false
        });

        const dialog = new Dialog({
          title: isEdit ? `Edit Product ${existing.ID}` : "Create Product",
          contentWidth: "28rem",
          content: [
            new SimpleForm({
              editable: true,
              layout: "ResponsiveGridLayout",
              content: [
                new Label({ text: "Product ID", required: !isEdit }),
                idInput,
                new Label({ text: "Product Name", required: true }),
                nameInput,
                new Label({ text: "Category", required: true }),
                catSelect,
                new Label({ text: "Unit Price", required: true }),
                priceInput,
                new Label({ text: "Units in Stock" }),
                stockInput,
                new Label({ text: "Discontinued" }),
                discSwitch
              ]
            })
          ],
          beginButton: new Button({
            text: isEdit ? "Save" : "Create",
            type: "Emphasized",
            press: async () => {
              const payload = {
                name: nameInput.getValue(),
                category_ID: catSelect.getSelectedKey(),
                unitPrice: Number(priceInput.getValue()),
                unitsInStock: Number(stockInput.getValue()),
                discontinued: discSwitch.getState()
              };
              try {
                if (isEdit) {
                  await SalesApi.request(
                    "PATCH",
                    `Products(${SalesApi.odataKey(existing.ID)})`,
                    payload
                  );
                  MessageToast.show(`Product ${existing.ID} updated`);
                } else {
                  payload.ID = idInput.getValue().trim();
                  await SalesApi.request("POST", "Products", payload);
                  MessageToast.show(`Product ${payload.ID} created`);
                }
                dialog.close();
                await this.loadData();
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

      onDeleteProduct: function (oEvent) {
        const item = oEvent.getSource().getBindingContext("vm").getObject();
        MessageBox.confirm(`Delete Product '${item.name}' (${item.ID})?`, {
          onClose: async (action) => {
            if (action !== MessageBox.Action.OK) return;
            try {
              await SalesApi.request("DELETE", `Products(${SalesApi.odataKey(item.ID)})`);
              MessageToast.show(`Product ${item.ID} deleted`);
              await this.loadData();
            } catch (err) {
              MessageBox.error(err.message);
            }
          }
        });
      }
    });
  }
);
