sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Label",
    "sap/m/Input",
    "sap/m/Switch",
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
    Switch,
    MessageBox,
    MessageToast,
    SimpleForm,
    SalesApi
  ) {
    "use strict";

    return Controller.extend("sales.customers.controller.CustomersList", {
      onInit: function () {
        this._model = new JSONModel({
          busy: false,
          loaded: false,
          selectedRole: SalesApi.getSelectedRole(),
          search: "",
          statusFilter: "ALL",
          customers: [],
          filteredCustomers: [],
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
          const res = await SalesApi.request("GET", "Customers?$orderby=name");
          const rows = ((res && res.value) || []).map((c) => ({
            ...c,
            statusText: c.active ? "Active" : "Inactive",
            statusState: c.active ? "Success" : "Error",
            locationText: [c.city, c.country].filter(Boolean).join(", ") || "-"
          }));
          this._model.setProperty("/customers", rows);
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
        const customers = this._model.getProperty("/customers") || [];
        const query = (this._model.getProperty("/search") || "").trim().toLowerCase();
        const statusFilter = this._model.getProperty("/statusFilter") || "ALL";

        const filtered = customers.filter((c) => {
          if (statusFilter === "ACTIVE" && !c.active) return false;
          if (statusFilter === "INACTIVE" && c.active) return false;
          if (!query) return true;
          return [c.ID, c.name, c.email, c.city, c.country]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(query));
        });

        this._model.setProperty("/filteredCustomers", filtered);
        this._model.setProperty("/count", filtered.length);
      },

      onCreateCustomer: function () {
        this._openCustomerDialog(null);
      },

      onEditCustomer: function (oEvent) {
        const item = oEvent.getSource().getBindingContext("vm").getObject();
        this._openCustomerDialog(item);
      },

      _openCustomerDialog: function (existing) {
        const isEdit = Boolean(existing);
        const idInput = new Input({
          value: existing ? existing.ID : "",
          editable: !isEdit,
          placeholder: "e.g. CUST-1"
        });
        const nameInput = new Input({ value: existing ? existing.name : "" });
        const emailInput = new Input({
          type: "Email",
          value: existing ? existing.email : "",
          placeholder: "orders@company.com"
        });
        const activeSwitch = new Switch({ state: existing ? Boolean(existing.active) : true });
        const phoneInput = new Input({ value: existing ? existing.phone || "" : "" });
        const addressInput = new Input({ value: existing ? existing.address || "" : "" });
        const cityInput = new Input({ value: existing ? existing.city || "" : "" });
        const countryInput = new Input({ value: existing ? existing.country || "" : "" });

        const dialog = new Dialog({
          title: isEdit ? `Edit Customer ${existing.ID}` : "Create Customer",
          contentWidth: "28rem",
          content: [
            new SimpleForm({
              editable: true,
              layout: "ResponsiveGridLayout",
              content: [
                new Label({ text: "Customer ID", required: !isEdit }),
                idInput,
                new Label({ text: "Customer Name", required: true }),
                nameInput,
                new Label({ text: "Email", required: true }),
                emailInput,
                new Label({ text: "Active" }),
                activeSwitch,
                new Label({ text: "Phone" }),
                phoneInput,
                new Label({ text: "Address" }),
                addressInput,
                new Label({ text: "City" }),
                cityInput,
                new Label({ text: "Country" }),
                countryInput
              ]
            })
          ],
          beginButton: new Button({
            text: isEdit ? "Save" : "Create",
            type: "Emphasized",
            press: async () => {
              const payload = {
                name: nameInput.getValue(),
                email: emailInput.getValue(),
                active: activeSwitch.getState(),
                phone: phoneInput.getValue().trim() || null,
                address: addressInput.getValue().trim() || null,
                city: cityInput.getValue().trim() || null,
                country: countryInput.getValue().trim() || null
              };
              try {
                if (isEdit) {
                  await SalesApi.request(
                    "PATCH",
                    `Customers(${SalesApi.odataKey(existing.ID)})`,
                    payload
                  );
                  MessageToast.show(`Customer ${existing.ID} updated`);
                } else {
                  payload.ID = idInput.getValue().trim();
                  await SalesApi.request("POST", "Customers", payload);
                  MessageToast.show(`Customer ${payload.ID} created`);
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

      onDeleteCustomer: function (oEvent) {
        const item = oEvent.getSource().getBindingContext("vm").getObject();
        MessageBox.confirm(`Delete Customer '${item.name}' (${item.ID})?`, {
          onClose: async (action) => {
            if (action !== MessageBox.Action.OK) return;
            try {
              await SalesApi.request("DELETE", `Customers(${SalesApi.odataKey(item.ID)})`);
              MessageToast.show(`Customer ${item.ID} deleted`);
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
