sap.ui.define([], function () {
  "use strict";

  const ROLE_STORAGE_KEY = "capm_sales_demo_user";

  const DEMO_USERS = {
    "": { label: "Browser Login", auth: null },
    salesrep: { label: "salesrep (SalesRep)", auth: "salesrep:salesrep" },
    manager: { label: "manager (SalesManager)", auth: "manager:manager" },
    admin: { label: "admin (Admin)", auth: "admin:admin" }
  };

  function getSelectedRole() {
    try {
      return window.sessionStorage.getItem(ROLE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  }

  function setSelectedRole(roleKey) {
    try {
      window.sessionStorage.setItem(ROLE_STORAGE_KEY, roleKey || "");
    } catch {
      // Ignore storage errors
    }
  }

  function buildHeaders(extraHeaders) {
    const headers = Object.assign(
      {
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      extraHeaders || {}
    );
    const role = getSelectedRole();
    const entry = DEMO_USERS[role];
    if (entry && entry.auth) {
      headers.Authorization = "Basic " + window.btoa(entry.auth);
    }
    return headers;
  }

  async function request(method, path, body) {
    const url = path.startsWith("/") ? path : "/sales/" + path;
    const options = {
      method: method,
      headers: buildHeaders(),
      credentials: "same-origin"
    };
    if (body !== undefined) {
      options.body = JSON.stringify(body);
    }

    const res = await window.fetch(url, options);
    const text = await res.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = text;
    }

    if (!res.ok) {
      const msg =
        (payload && payload.error && payload.error.message) ||
        (typeof payload === "string" && payload) ||
        "Request failed with status " + res.status;
      const err = new Error(msg);
      err.status = res.status;
      err.payload = payload;
      throw err;
    }

    return payload;
  }

  function statusState(status) {
    switch (status) {
      case "Approved":
      case "Confirmed":
        return "Success";
      case "Submitted":
        return "Warning";
      case "Rejected":
      case "Cancelled":
        return "Error";
      default:
        return "Information";
    }
  }

  function formatDateTime(iso) {
    if (!iso) return "-";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
  }

  function formatMoney(val) {
    if (val === undefined || val === null || val === "") return "0.00";
    return Number(val).toFixed(2);
  }

  function odataKey(id) {
    return "'" + String(id).replace(/'/g, "''") + "'";
  }

  return {
    DEMO_USERS: DEMO_USERS,
    getSelectedRole: getSelectedRole,
    setSelectedRole: setSelectedRole,
    request: request,
    statusState: statusState,
    formatDateTime: formatDateTime,
    formatMoney: formatMoney,
    odataKey: odataKey
  };
});
