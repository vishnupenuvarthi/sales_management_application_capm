sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Label",
    "sap/m/Input",
    "sap/m/TextArea",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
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
    MessageBox,
    MessageToast,
    SimpleForm,
    SalesApi
  ) {
    "use strict";

    return Controller.extend("sales.categories.controller.CategoriesList", {
      onInit: function () {
        this._model = new JSONModel({
          busy: false,
          loaded: false,
          selectedRole: SalesApi.getSelectedRole(),
          search: "",
          categories: [],
          filteredCategories: [],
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
          const res = await SalesApi.request("GET", "Categories?$orderby=name");
          const rows = ((res && res.value) || []).map((c) => ({
            ...c,
            sourceText: c.isExternal ? "Northwind" : "Local",
            lastSyncedFormatted: SalesApi.formatDateTime(c.lastSyncedAt)
          }));
          this._model.setProperty("/categories", rows);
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
        const categories = this._model.getProperty("/categories") || [];
        const query = (this._model.getProperty("/search") || "").trim().toLowerCase();
        const filtered = !query
          ? categories
          : categories.filter((c) =>
              [c.ID, c.name, c.description]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(query))
            );
        this._model.setProperty("/filteredCategories", filtered);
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

      onCreateCategory: function () {
        this._openCategoryDialog(null);
      },

      onEditCategory: function (oEvent) {
        const item = oEvent.getSource().getBindingContext("vm").getObject();
        this._openCategoryDialog(item);
      },

      _openCategoryDialog: function (existing) {
        const isEdit = Boolean(existing);
        const idInput = new Input({
          value: existing ? existing.ID : "",
          editable: !isEdit,
          placeholder: "e.g. CAT-LOCAL"
        });
        const nameInput = new Input({ value: existing ? existing.name : "" });
        const descInput = new TextArea({
          rows: 3,
          width: "100%",
          value: existing ? existing.description || "" : ""
        });

        const dialog = new Dialog({
          title: isEdit ? `Edit Category ${existing.ID}` : "Create Category",
          contentWidth: "26rem",
          content: [
            new SimpleForm({
              editable: true,
              layout: "ResponsiveGridLayout",
              content: [
                new Label({ text: "Category ID", required: !isEdit }),
                idInput,
                new Label({ text: "Category Name", required: true }),
                nameInput,
                new Label({ text: "Description" }),
                descInput
              ]
            })
          ],
          beginButton: new Button({
            text: isEdit ? "Save" : "Create",
            type: "Emphasized",
            press: async () => {
              const payload = {
                name: nameInput.getValue(),
                description: descInput.getValue().trim() || null
              };
              try {
                if (isEdit) {
                  await SalesApi.request(
                    "PATCH",
                    `Categories(${SalesApi.odataKey(existing.ID)})`,
                    payload
                  );
                  MessageToast.show(`Category ${existing.ID} updated`);
                } else {
                  payload.ID = idInput.getValue().trim();
                  await SalesApi.request("POST", "Categories", payload);
                  MessageToast.show(`Category ${payload.ID} created`);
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

      onDeleteCategory: function (oEvent) {
        const item = oEvent.getSource().getBindingContext("vm").getObject();
        MessageBox.confirm(`Delete Category '${item.name}' (${item.ID})?`, {
          onClose: async (action) => {
            if (action !== MessageBox.Action.OK) return;
            try {
              await SalesApi.request("DELETE", `Categories(${SalesApi.odataKey(item.ID)})`);
              MessageToast.show(`Category ${item.ID} deleted`);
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
