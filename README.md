# Sales Management Application (SAP CAP + SAPUI5 + SQLite)

A full-stack **Sales Management** web application built with **SAP Cloud Application Programming Model (CAP / Node.js)**, **SQLite**, and an **SAPUI5 / Fiori Launchpad** interface.

It provides end-to-end management of **Categories**, **Products**, **Customers**, and multi-item **Sales Orders**, complete with a **role-based approval workflow**, **historical price protection**, and **one-click catalog sync** from the public **Northwind OData V2** service.

---

## Executive Overview (For Managers & Reviewers)

| Area | What the Application Does |
| :--- | :--- |
| **Product Catalog** | Manages product `Categories` and `Products` locally, and imports/updates real sample catalog data from Northwind without overwriting local items. |
| **Customer Accounts** | Maintains local `Customers` with email validation and active/inactive status controls. |
| **Multi-Item Sales Orders** | Lets sales reps create `SalesOrders` with multiple line items (`SalesOrderItems`), automatically computing line totals and order totals on the server. |
| **Approval Governance** | Separates duties across `SalesRep`, `SalesManager`, and `Admin` roles—only a `SalesManager` can approve or reject submitted orders, and rejections require a written reason. |
| **Historical Price Protection** | Saves a snapshot of each product's name and unit price when added to an order, so later catalog price edits or Northwind syncs never change existing orders. |
| **Offline Resilience** | If the external Northwind service goes down, synchronization reports a clean `502` error while all local catalog, customer, and order features keep working normally. |

---

## How the Application Works (Architecture)

```mermaid
flowchart LR
    UI["SAPUI5 Apps & Fiori Launchpad\n(app/launchpad.html)"]
    API["CAP OData V4 Service\n(/sales — srv/sales-services.cds & .js)"]
    DB[("Local SQLite Database\n(db.sqlite via db/schema.cds)")]
    NW["External Northwind OData V2\n(srv/lib/northwind-sync.js)"]

    UI -->|"REST / OData V4 + Role Auth"| API
    API -->|"Read / Write"| DB
    API -->|"Admin Sync (Paginated Upsert)"| NW
```

The project is organized into three clean layers:

1. **Database Layer (`db/`)** — Defined in [`db/schema.cds`](db/schema.cds) and stored in `db.sqlite`:
   - `Categories` & `Products` (catalog master data, with `isExternal`, `externalId`, and `lastSyncedAt` sync tracking)
   - `Customers` (customer accounts with `active` status)
   - `SalesOrders` & `SalesOrderItems` (order headers, line items, totals, review audit fields, and price snapshots)
   - `OrderStatus` enum (`Draft`, `Submitted`, `Approved`, `Rejected`, `Confirmed`, `Cancelled`)
2. **Backend Service & Logic (`srv/`)** — Exposes an OData V4 API at `/sales`:
   - [`srv/sales-services.cds`](srv/sales-services.cds): Defines the `SalesService` contract, role-based access control (`@requires`, `@restrict`), `@readonly` computed/audit fields, and workflow actions.
   - [`srv/sales-services.js`](srv/sales-services.js): Enforces validation rules, server-side `lineTotal` / `totalAmount` calculation, price/name snapshots, deletion locks, and order state transitions.
   - [`srv/lib/northwind-sync.js`](srv/lib/northwind-sync.js) & [`srv/external/Northwind.cds`](srv/external/Northwind.cds): Connects to Northwind OData V2, fetches `Categories` and `Products` in pages of 20, and performs idempotent upserts (`NW-CAT-*` / `NW-PROD-*`).
3. **Frontend UI (`app/`)** — Four SAPUI5 apps hosted inside [`app/launchpad.html`](app/launchpad.html):
   - **Sales Orders** (`app/sales-orders/`) — List view + detail view with line items and workflow buttons (`Submit`, `Approve`, `Reject`, `Reopen`, `Confirm`, `Cancel`)
   - **Products Catalog** (`app/products/`) — Create/edit/delete products and trigger **Sync Northwind**
   - **Categories** (`app/categories/`) — Manage product categories and trigger **Sync Northwind**
   - **Customers** (`app/customers/`) — Create/edit/deactivate customer accounts
   - [`app/shared/SalesApi.js`](app/shared/SalesApi.js) — Shared API client and browser-tab **Role** switcher (`sessionStorage` + HTTP Basic Auth)
   - [`app/common.cds`](app/common.cds) & `app/*/annotations.cds` — OData/Fiori UI annotations (field labels, value helps, side effects, and action availability)

---

## Order Approval Workflow

Orders can only move forward or backward through controlled actions—direct edits to `status` are blocked, and orders are locked for editing as soon as they leave `Draft`:

```mermaid
stateDiagram-v2
    [*] --> Draft: Create Order
    Draft --> Submitted: submit (SalesRep / Admin)
    Submitted --> Approved: approve (SalesManager only)
    Submitted --> Rejected: reject with reason (SalesManager only)
    Rejected --> Draft: reopen (SalesRep / Admin)
    Approved --> Confirmed: confirm (Any role)
    Draft --> Cancelled: cancel
    Submitted --> Cancelled: cancel
    Approved --> Cancelled: cancel
    Rejected --> Cancelled: cancel
    Confirmed --> [*]
    Cancelled --> [*]
```

- **Terminal states:** `Confirmed` and `Cancelled` orders cannot be modified, cancelled, or deleted.
- **Edit & Delete locks:** Only `Draft` orders (and their line items) can be edited or deleted.

---

## User Roles & Demo Credentials

Mock HTTP Basic Auth users are configured in [`package.json`](package.json) under `cds.requires.auth.users`:

| Username | Password | Role | Permissions |
| :--- | :--- | :--- | :--- |
| `salesrep` | `salesrep` | `SalesRep` | Read catalog; create/edit/delete Customers; create/edit/delete `Draft` orders; `submit`, `reopen`, `confirm`, `cancel` orders |
| `manager` | `manager` | `SalesManager` | Read catalog, customers, and orders; `approve` or `reject` `Submitted` orders (with mandatory reason); `confirm`, `cancel` orders |
| `admin` | `admin` | `Admin` | Full CRUD on Categories, Products, Customers; run `syncNorthwind`; order lifecycle actions except `approve` and `reject` |

> **Built-in UI Role Switcher:** Every screen has a **Role** dropdown in the top bar (`Browser Login`, `salesrep`, `manager`, `admin`) so you can test the entire multi-role workflow from a single browser tab without logging out.

---

## Project Structure

```text
capm_in/
├── db/
│   └── schema.cds                  # Database tables (Categories, Products, Customers, SalesOrders, SalesOrderItems)
├── srv/
│   ├── external/
│   │   ├── Northwind.cds           # External Northwind OData V2 service definition
│   │   └── Northwind.edmx          # Northwind EDMX metadata contract
│   ├── lib/
│   │   └── northwind-sync.js       # Paginated, idempotent Northwind sync engine
│   ├── sales-services.cds          # OData V4 service exposure, RBAC rules, readonly fields & actions
│   └── sales-services.js           # Business logic, validation, totals, snapshots & state machine
├── app/
│   ├── launchpad.html              # SAP Fiori Launchpad sandbox hosting all 4 apps
│   ├── common.cds                  # Shared Fiori UI labels, value helps & side effects
│   ├── shared/SalesApi.js          # Shared fetch client & Role switcher helper
│   ├── appconfig/                  # Fiori sandbox launchpad configuration
│   ├── sales-orders/               # Sales Orders list & detail SAPUI5 app + annotations
│   ├── products/                   # Products Catalog SAPUI5 app + annotations
│   ├── categories/                 # Categories SAPUI5 app + annotations
│   └── customers/                  # Customers SAPUI5 app + annotations
├── test/
│   ├── sales.test.js               # Automated HTTP test suite (12 acceptance criteria + UI checks)
│   └── requests.http               # Sample HTTP requests for VS Code REST Client
├── package.json                    # Dependencies, npm scripts, SQLite, mock users & Northwind config
├── eslint.config.mjs               # CAP ESLint configuration
└── .gitignore                      # Ignores node_modules, build artifacts, and local SQLite files
```

---

## Prerequisites

- **Node.js** (v18+ or v20+ LTS recommended)
- **npm** (comes with Node.js)
- **Git** (if cloning or pushing to GitHub)

---

## Setup & Run Commands (Step-by-Step)

Run these commands from the project root folder:

### 1. Install dependencies
```bash
npm install
```

### 2. Initialize / update the local SQLite database (`db.sqlite`)
```bash
npm run deploy
```
*(Runs `cds-deploy --to sqlite` to create all database tables from `db/schema.cds`.)*

### 3. Start the full-stack application
```bash
npm start
```
*(Runs `cds-serve`. For development with automatic server restart on file changes, use `npx cds watch` instead.)*

### 4. Open the application in your browser

Once the server is running on port `4004`:

- **Full-Stack Fiori Launchpad (All 4 Apps):** http://localhost:4004/launchpad.html
- **CAP Developer Index:** http://localhost:4004/
- **OData V4 Service Root:** http://localhost:4004/sales

Direct standalone app URLs:
- **Sales Orders:** http://localhost:4004/sales-orders/webapp/index.html
- **Products Catalog:** http://localhost:4004/products/webapp/index.html
- **Categories:** http://localhost:4004/categories/webapp/index.html
- **Customers:** http://localhost:4004/customers/webapp/index.html

---

## Guided Browser Walkthrough (5-Minute Demo)

1. **Load Sample Catalog Data (`Admin`)**
   - Open http://localhost:4004/launchpad.html and click **Products Catalog**.
   - In the top-right **Role** selector, choose `admin (Admin)`.
   - Click **Sync Northwind** to pull categories and products from Northwind into your local database.
2. **Create a Customer & Order (`SalesRep`)**
   - Switch the **Role** selector to `salesrep (SalesRep)`.
   - Open **Customers** and create a customer (make sure **Active** is enabled).
   - Open **Sales Orders**, create a new `Draft` order for that customer, open it, and add one or more product line items.
   - Notice `lineTotal`, `totalAmount`, `productNameSnapshot`, and `unitPriceSnapshot` are filled automatically.
   - Click **Submit** (`Draft` → `Submitted`). Editing is now locked.
3. **Review the Order (`SalesManager`)**
   - Switch the **Role** selector to `manager (SalesManager)`.
   - Open the submitted order and click **Reject** (enter a reason) or **Approve** (`Submitted` → `Approved`).
   - If rejected, switch back to `salesrep`, click **Reopen** (`Rejected` → `Draft`), adjust items, and **Submit** again.
4. **Confirm the Order (`SalesRep` / `SalesManager` / `Admin`)**
   - Once `Approved`, click **Confirm** (`Approved` → `Confirmed`). The order is now permanently finalized.

---

## Automated Tests

Run the full test suite (uses Node's built-in test runner and an in-process mock Northwind server, so tests work even offline):

```bash
npm test
```

The suite in [`test/sales.test.js`](test/sales.test.js) verifies:
- Master data CRUD + `$filter`, `$orderby`, `$expand`
- Field & reference validations (blank names, negative prices/stock, email format, duplicate IDs, unknown foreign keys)
- Automatic line/order totals and server-enforced read-only snapshots
- Order validation (inactive customers, discontinued products, invalid quantities, empty submissions)
- Draft locks, role-based `approve`/`reject` enforcement, mandatory rejection reason, and terminal state immutability
- Deletion protection for referenced categories, products, customers, and non-`Draft` orders
- Idempotent Northwind sync + graceful `502` handling when Northwind is offline
- Launchpad HTML, app manifests, SAPUI5 views, OData `$metadata` UI annotations, and nested `/SalesOrders('...')/items` mutations

---

## Sample API Requests (`curl` & REST Client)

You can run ready-made requests directly in VS Code using [`test/requests.http`](test/requests.http) (with the REST Client extension) or via `curl`:

### Sync Northwind Catalog (`Admin`)
```bash
curl -X POST http://localhost:4004/sales/syncNorthwind \
  -u admin:admin -H "Content-Type: application/json" -d '{}'
```

### Query Products with Expanded Category, Filter & Sort
```bash
curl -u salesrep:salesrep \
  "http://localhost:4004/sales/Products?\$expand=category&\$filter=unitPrice%20gt%2020&\$orderby=unitPrice%20desc"
```

### Create a Customer, Draft Order & Item (`SalesRep`)
```bash
curl -X POST http://localhost:4004/sales/Customers \
  -u salesrep:salesrep -H "Content-Type: application/json" \
  -d '{"ID":"CUST-1","name":"Acme Corp","email":"orders@acme.com"}'

curl -X POST http://localhost:4004/sales/SalesOrders \
  -u salesrep:salesrep -H "Content-Type: application/json" \
  -d '{"ID":"SO-1","customer_ID":"CUST-1","notes":"Initial order"}'

curl -X POST http://localhost:4004/sales/SalesOrderItems \
  -u salesrep:salesrep -H "Content-Type: application/json" \
  -d '{"order_ID":"SO-1","product_ID":"NW-PROD-1","quantity":3}'
```

### Run Order Approval Lifecycle (`submit` → `reject` → `reopen` → `submit` → `approve` → `confirm`)
```bash
# Submit (SalesRep)
curl -X POST http://localhost:4004/sales/SalesOrders/SO-1/SalesService.submit \
  -u salesrep:salesrep -H "Content-Type: application/json" -d '{}'

# Reject with mandatory reason (SalesManager only)
curl -X POST http://localhost:4004/sales/SalesOrders/SO-1/SalesService.reject \
  -u manager:manager -H "Content-Type: application/json" -d '{"reason":"Verify quantity"}'

# Reopen to Draft (SalesRep)
curl -X POST http://localhost:4004/sales/SalesOrders/SO-1/SalesService.reopen \
  -u salesrep:salesrep -H "Content-Type: application/json" -d '{}'

# Resubmit & Approve (SalesManager only)
curl -X POST http://localhost:4004/sales/SalesOrders/SO-1/SalesService.submit \
  -u salesrep:salesrep -H "Content-Type: application/json" -d '{}'

curl -X POST http://localhost:4004/sales/SalesOrders/SO-1/SalesService.approve \
  -u manager:manager -H "Content-Type: application/json" -d '{}'

# Confirm permanently
curl -X POST http://localhost:4004/sales/SalesOrders/SO-1/SalesService.confirm \
  -u salesrep:salesrep -H "Content-Type: application/json" -d '{}'
```

---

## Pushing This Project to GitHub

If this folder is not yet connected to a GitHub repository:

1. **Create a new empty repository on GitHub** (do not add a README or `.gitignore` on GitHub so there are no merge conflicts).
2. **Initialize Git, commit, and push** from the project root:

```bash
git init
git status
git add .
git commit -m "Initial commit: Sales Management CAP + SAPUI5 application"
git branch -M main
git remote add origin <YOUR_GITHUB_REPO_URL>
git push -u origin main
```

> **Note:** [`.gitignore`](.gitignore) automatically excludes `node_modules/`, `gen/`, `.DS_Store`, and local SQLite database files (`*.sqlite`, `*.sqlite-shm`, `*.sqlite-wal`) so anyone cloning the repo simply runs `npm install && npm run deploy && npm start`.
