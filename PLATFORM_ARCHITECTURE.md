# Aurus Platform Architecture

This platform is structured as five main folders:

- `aurus-admin`: control-plane frontend for product config, RBAC, pricing, and client approval.
- `dockrunch-concord-fe`: Concord product frontend. Product slug: `loan`.
- `dockrunch-nexus-fe`: Nexus product frontend. Product slug: `nexus`.
- `dockrunch-provenza-fe`: Provenza product frontend. Product slug: `provenza`.
- `common-services-be`: shared Django backend, Celery workers, document pipeline integration, billing, RBAC, auth, products, companies, and product modules.

## How Django shows multiple products

Django does not hardcode separate backends for each product. It uses a product registry table.

Core model:

```text
products_product
```

Each row represents one product:

| Product | Backend slug | Frontend folder | Purpose |
| --- | --- | --- | --- |
| Concord | `loan` | `dockrunch-concord-fe` | Loan / mortgage workflow |
| Nexus | `nexus` | `dockrunch-nexus-fe` | Procurement / AP / PO intelligence |
| Provenza | `provenza` | `dockrunch-provenza-fe` | Purchase-order workflow intelligence |

The backend routes are shared:

```text
/api/auth/*
/api/companies/*
/api/products/*
/api/documents/*
/api/billing/*
/api/platform-admin/*
```

Product-specific routes still exist under:

```text
/api/products/loan/*
/api/products/nexus/*
/api/products/provenza/*
```

The frontend tells the backend which product it is using by sending the product slug. The backend then resolves:

```text
product_slug -> Product row -> product module / RBAC / menus / pricing / documents
```

## Main connection map

```text
                       +----------------+
                       |  Aurus Admin   |
                       |  Control Plane |
                       +-------+--------+
                               |
                               | /api/platform-admin/*
                               |
+-------------+        +-------v-------------+        +--------------------------+
| Concord FE  +------->| common-services-be  +------->| PostgreSQL               |
| slug: loan  |        | Django API          |        | shared platform database |
+-------------+        +-------+-------------+        +--------------------------+
                               |
+-------------+                | Celery jobs
| Nexus FE    +----------------+ Redis broker / queue
| slug:nexus  |                |
+-------------+        +-------v----------------------+
                       | document-processing-service  |
+-------------+        | Azure Document Intelligence  |
| Provenza FE +------->| OCR / extraction / normalize |
| slug:provenza        +------------------------------+
+-------------+
```

## What Aurus Admin controls

Aurus Admin writes to shared backend tables. The product frontends read from those same tables after refresh or session reload.

| Aurus Admin feature | Backend endpoint | Main tables changed | Product frontend effect |
| --- | --- | --- | --- |
| Product switch | `/api/platform-admin/products/<slug>/` | Reads `Product`, `Role`, `Menu`, `RoleMenu` | Admin edits selected product only |
| RBAC roles | `/api/platform-admin/products/<slug>/roles/` | `accounts_role` | Product role catalog changes |
| Menu access | `/api/platform-admin/products/<slug>/roles/<code>/` | `accounts_rolemenu` | Product nav/menu changes after refresh |
| Menus | `/api/platform-admin/products/<slug>/menus/` | `accounts_menu` | New/edited screens appear in role mapping |
| Pricing | `/api/platform-admin/plans/` | `billing_pricingplan`, `billing_pricingplanproduct` | Pricing APIs return updated plans |
| Client approval | `/api/platform-admin/companies/<workspace_id>/approval/` | `companies_companyprofile`, `products_workspaceproduct`, `products_userproductroleassignment` | Approved clients get product access |

## Signup flow

Signup is owned by `common-services-be`, not the individual product frontend.

```text
User signs up from product frontend
        |
        v
/api/companies/registrations/
        |
        v
Create user
Create workspace
Create workspace owner membership
Create company profile
Set company status = pending_review
        |
        v
Aurus Admin reviews client
```

Main tables:

| Table | Purpose |
| --- | --- |
| `accounts_customuser` | User account |
| `workspaces_workspace` | Tenant / client workspace |
| `workspaces_workspacemembership` | User-to-workspace membership |
| `companies_companyprofile` | Client onboarding and approval status |

## Client approval flow

Approval is owned by Aurus Admin.

```text
Aurus Admin selects product
        |
        v
Open client
        |
        v
Approve / reject / suspend
        |
        v
/api/platform-admin/companies/<workspace_id>/approval/
        |
        v
Update company status
Update workspace status
Enable or disable product for workspace
Assign owner default product role
        |
        v
Product frontend sees access after refresh/session reload
```

Main tables:

| Table | Purpose |
| --- | --- |
| `companies_companyprofile` | `pending_review`, `approved`, `rejected`, `suspended` |
| `workspaces_workspace` | Active/trial workspace state |
| `products_workspaceproduct` | Which products are enabled for the workspace |
| `products_userproductroleassignment` | Which users have which product roles |

## RBAC and menus

RBAC is product-specific but stored in common backend tables.

```text
Product
  -> Roles
  -> Menus
  -> RoleMenu mappings
  -> UserProductRoleAssignment
  -> Product frontend navigation
```

Main tables:

| Table | Relationship |
| --- | --- |
| `products_product` | One row per product |
| `accounts_role` | Role belongs to a product |
| `accounts_menu` | Menu belongs to a product |
| `accounts_rolemenu` | Role-to-menu permission mapping |
| `products_userproductroleassignment` | User gets role for workspace and product |

When Aurus Admin changes a role/menu mapping:

```text
Aurus Admin
  -> /api/platform-admin/products/<slug>/roles/<role_code>/
  -> updates accounts_rolemenu
  -> product frontend calls /api/auth/session/ or /api/auth/menus/
  -> menu_items are rebuilt from RoleMenu
```

## Pricing and plans

Pricing is shared across all products.

```text
PricingPlan
  -> PricingPlanProduct
  -> Product-specific enabled plan config
```

Main tables:

| Table | Purpose |
| --- | --- |
| `billing_pricingplan` | Plan name, slug, price, features, limits |
| `billing_pricingplanproduct` | Which products a plan enables |
| `billing_workspaceplanassignment` | Plan assigned to workspace |
| `billing_customer` | Billing customer record |
| `billing_subscription` | Subscription/trial/payment state |

Product frontends read pricing from:

```text
/api/billing/plans/active/?product_slug=<slug>
/api/billing/plans/featured/?product_slug=<slug>
```

So if Aurus Admin updates a plan for `nexus`, the Nexus frontend sees the updated pricing after refresh.

## Documents and processing

Yes. `common-services-be` owns Celery and the document processing queue.

There are two processing layers:

- `common-services-be`: Django API, document records, Celery worker, orchestration.
- `document-processing-service`: FastAPI service for OCR/extraction using Azure Document Intelligence.

Docker services:

| Service | Purpose |
| --- | --- |
| `common-services-be` | Django API |
| `common-services-celery` | Celery worker |
| `redis` | Celery broker/result backend |
| `document-processing-service` | OCR / Azure Document Intelligence / extraction |
| `db` | PostgreSQL shared database |

Document flow:

```text
Product frontend uploads document
        |
        v
common-services-be creates document/task rows
        |
        v
Celery worker picks job from Redis queue
        |
        v
document-processing-service calls Azure Document Intelligence
        |
        v
Normalized result returned to Django
        |
        v
Django stores extracted data
        |
        v
Product module runs product-specific logic
```

## Product-specific reconciliation logic

Shared backend owns the pipeline. Each product owns its product logic.

```text
Document uploaded
        |
        v
Common document pipeline
        |
        v
Normalize extracted data
        |
        v
Dispatch by product slug
        |
        v
Product module reconciliation
```

Product module folders:

| Product | Module folder |
| --- | --- |
| Concord | `common-services-be/products/modules/loan` |
| Nexus | `common-services-be/products/modules/nexus` |
| Provenza | `common-services-be/products/modules/supply` |

This keeps shared work in common services and product-specific reconciliation inside the product modules.

## How the five main parts are connected

| Part | Owns | Reads from | Writes to |
| --- | --- | --- | --- |
| Aurus Admin | Control plane config | Product/RBAC/pricing/client tables | Product/RBAC/pricing/client tables |
| Concord FE | Loan UI | Common backend APIs with `loan` slug | Common backend APIs |
| Nexus FE | Nexus UI | Common backend APIs with `nexus` slug | Common backend APIs |
| Provenza FE | Provenza UI | Common backend APIs with `provenza` slug | Common backend APIs |
| Common services BE | Auth, products, RBAC, pricing, approvals, documents, queue | PostgreSQL, Redis, document service | PostgreSQL, Redis |

## Important rule

The product frontends should not own duplicated auth, approval, pricing, document-processing, or RBAC logic.

They should call common backend APIs with their product slug:

```text
loan
nexus
provenza
```

The common backend then decides:

```text
Which product is enabled
Which user has access
Which menus are visible
Which pricing plans apply
Which document/reconciliation logic runs
```

