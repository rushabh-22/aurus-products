# DocCrunch Platform Understanding

## Goal

DocCrunch is a multi-product SaaS document processing platform.

It is not three separate backend systems.

It is one shared Django platform that supports multiple products through configuration, processors, workflows, and product-specific frontends.

The three initial products are:

| Product | Domain | Purpose |
| --- | --- | --- |
| Concord | `concord.dockrunch.ai` | Loan origination and loan document processing |
| Nexus | `nexus.dockrunch.ai` | Purchase order, invoice, and vendor matching |
| Provenza | `provenza.dockrunch.ai` | Product-specific document workflows and business rules |

## Core Architecture

The platform should be built as a modular monolith in Django.

There should be one Django backend, one shared database, one Aurus Admin, and one Stripe-backed payment system.

Each product should be treated as:

```text
Product = processor implementation + workflow definitions + product UI
```

The platform should own everything common:

```text
Platform = authentication + RBAC + organizations + document pipeline + approvals + notifications + pricing + billing + Stripe + product management
```

This keeps the common system stable while allowing Concord, Nexus, Provenza, and future products to evolve independently.

## Hosting Model

The frontend applications are hosted separately.

The common services/backend can be hosted separately as the shared API layer.

All products still point to the same Django backend and the same PostgreSQL database.

```text
concord.dockrunch.ai  -> Concord React UI
nexus.dockrunch.ai    -> Nexus React UI
provenza.dockrunch.ai -> Provenza React UI
admin.dockrunch.ai    -> Aurus Admin React UI
api.dockrunch.ai      -> Shared Django backend / common services
```

The product frontends do not own backend logic.

They call the shared Django backend, and Django resolves the active organization, product, user, roles, permissions, workflow, and processor.

## Backend Structure

The backend should keep platform modules and product modules separate.

```text
backend/
  config/

  platform/
    auth/
    organizations/
    users/
    rbac/
    products/
    documents/
    workflow/
    approvals/
    notifications/
    billing/
    pricing/
    subscriptions/
    client_onboarding/
    settings/
    feature_flags/
    audit/
    search/
    storage/
    events/
    common/
    shared/
    utils/

  products/
    concord/
      processor.py
      workflow.py
      dashboard.py
      api.py
      models.py
      permissions.py
      services.py

    nexus/
      processor.py
      workflow.py
      matching.py
      dashboard.py
      api.py
      models.py
      permissions.py
      services.py

    provenza/
      processor.py
      workflow.py
      dashboard.py
      api.py
      models.py
      permissions.py
      services.py

  workers/
    ocr_worker.py
    processor_worker.py
    notification_worker.py
```

## Product Registry

All product behavior should start from the Product Registry.

The platform should not use hardcoded logic like:

```text
if product == "concord"
```

Instead, Django should load the active product from the database.

Recommended product registry fields:

```text
Product
  id
  name
  slug
  processor_class
  frontend_url
  stripe_product_id
  default_stripe_price_id
  enabled
  version

OrganizationProduct
  organization_id
  product_id
  subscription_plan
  stripe_subscription_item_id
  stripe_price_id
  enabled
  settings
```

Initial product records:

```text
name: Concord
slug: concord
frontend_url: https://concord.dockrunch.ai
processor_class: products.concord.processor.ConcordProcessor
stripe_product_id: Stripe Product for Concord
default_stripe_price_id: Stripe Price for Concord default plan

name: Nexus
slug: nexus
frontend_url: https://nexus.dockrunch.ai
processor_class: products.nexus.processor.NexusProcessor
stripe_product_id: Stripe Product for Nexus
default_stripe_price_id: Stripe Price for Nexus default plan

name: Provenza
slug: provenza
frontend_url: https://provenza.dockrunch.ai
processor_class: products.provenza.processor.ProvenzaProcessor
stripe_product_id: Stripe Product for Provenza
default_stripe_price_id: Stripe Price for Provenza default plan
```

## Product Switch

Django should support switching products for the same authenticated user and organization.

The request context should resolve:

```text
Organization
User
Active Product
Roles
Permissions
Feature Flags
Workflow Configuration
Billing Entitlements
Processor
```

The product switch can be driven by:

```text
subdomain
request header
selected product in UI
organization product access
```

The user should only see products enabled for their organization and allowed by their permissions.

## Shared Document Pipeline

All products use the same document pipeline.

Products should never call Azure directly.

Products should only receive normalized document objects from the platform.

```text
Upload
Store File
Create Processing Job
Queue Job
Run OCR
Normalize OCR
Validate Document
Load Product Processor
Run Product Business Logic
Start Approval Workflow
Save Results
Notify Users
Expose Output to Product UI
```

Common services owned by the platform:

```text
Azure integration
Blob storage
OCR parsing
Document normalization
Validation
Processing jobs
Queues
Notifications
Audit logging
Approvals
Workflow engine
```

## Processor Model

Every product processor should implement the same platform contract.

```python
class DocumentProcessor:
    def validate(self, document, context):
        raise NotImplementedError

    def process(self, document, context):
        raise NotImplementedError

    def reconcile(self, document, context):
        raise NotImplementedError

    def approve(self, document, context):
        raise NotImplementedError

    def export(self, document, context):
        raise NotImplementedError

    def dashboard(self, context):
        raise NotImplementedError

    def reports(self, context):
        raise NotImplementedError
```

Concord, Nexus, and Provenza each implement their own processor.

The platform only knows how to load and execute the processor from the registry.

## Workflow Configuration

Products should be workflow configurations plus processors, not fully independent backend applications.

Aurus Admin should configure workflows through the database.

Workflow configuration should include:

```text
stages
roles
conditions
approval rules
confidence thresholds
document types
required fields
exceptions
notifications
export templates
```

This allows workflows to change without redeploying Django.

## Aurus Admin

Aurus Admin is the single control plane for the platform.

It should manage:

```text
organizations
products
users
roles
permissions
menus
feature flags
workflows
approval definitions
Azure model selection
confidence thresholds
billing plans
pricing plans
subscriptions
Stripe products
Stripe prices
Stripe webhooks
notifications
settings
audit logs
export templates
```

Aurus Admin should write configuration to the database.

No product deployment should be required for normal configuration changes.

## Stripe, Billing, And Payments

There should be one shared Stripe-backed billing and payment system.

Billing belongs to the platform, not to individual products.

Each product must still be represented in Stripe so the platform can bill by product, plan, usage, seats, and document volume.

Stripe ownership model:

```text
Organization -> Stripe Customer
Platform Subscription -> Stripe Subscription
Enabled Product -> Stripe Subscription Item
Product Plan -> Stripe Price
Usage -> Stripe Meter / usage record
Invoice -> Stripe Invoice
Payment -> Stripe Payment Intent / payment method
```

The billing model should support:

```text
one organization
multiple enabled products
one subscription relationship
one Stripe customer per organization
one Stripe subscription per billing account
Stripe subscription items per enabled product
product-specific plans
product-specific Stripe prices
usage-based pricing
document volume
seat limits
feature limits
invoices
payment history
```

Example:

```text
Organization: ABC Lending
Enabled Products: Concord, Nexus
Billing Account: One shared account
Stripe Customer: cus_...
Stripe Subscription: sub_...
Subscription Items:
  Concord -> Stripe Price for Concord plan
  Nexus -> Stripe Price for Nexus plan
```

Initial Stripe product mapping:

```text
Concord
  Stripe Product: doccrunch_concord
  Stripe Prices: concord_starter, concord_growth, concord_enterprise

Nexus
  Stripe Product: doccrunch_nexus
  Stripe Prices: nexus_starter, nexus_growth, nexus_enterprise

Provenza
  Stripe Product: doccrunch_provenza
  Stripe Prices: provenza_starter, provenza_growth, provenza_enterprise
```

Aurus Admin should configure the relationship between products, plans, and Stripe IDs.

```text
ProductPricingPlan
  product_id
  name
  billing_interval
  stripe_product_id
  stripe_price_id
  included_seats
  included_documents
  overage_price_id
  enabled
```

Product frontends should never call Stripe directly.

All checkout, portal, subscription, invoice, and webhook logic should go through platform billing APIs:

```text
/api/billing/checkout
/api/billing/customer-portal
/api/billing/subscriptions
/api/billing/invoices
/api/billing/payment-methods
/api/billing/webhooks/stripe
```

Stripe webhooks should update platform tables and product access:

```text
checkout.session.completed -> create or update subscription
customer.subscription.created -> enable purchased products
customer.subscription.updated -> update product plans and entitlements
customer.subscription.deleted -> disable paid product access
invoice.paid -> mark billing account active
invoice.payment_failed -> mark billing account past due
```

Product access should be controlled by both platform configuration and Stripe subscription state:

```text
OrganizationProduct.enabled
Subscription status
Stripe subscription item exists
User permission exists
Feature flag allows access
```

## RBAC And Permissions

RBAC should be database driven.

Permissions should be scoped by product and capability.

Examples:

```text
concord.view
concord.edit
concord.approve
concord.export

nexus.view
nexus.edit
nexus.approve
nexus.export

provenza.view
provenza.edit
provenza.approve
provenza.export
```

Permissions should not be hardcoded in product code.

The platform should evaluate permissions before product business logic runs.

## Product UI Responsibility

Each product has its own frontend.

```text
apps/
  concord/
  nexus/
  provenza/
  aurus-admin/

packages/
  ui/
  api/
  auth/
  theme/
  components/
  hooks/
  utils/
```

Product frontends should share authentication, API client logic, UI components, and theme packages where possible.

The frontends should not duplicate RBAC, workflow, billing, document processing, or notification logic.

## Product Responsibilities

Concord owns:

```text
loan dashboard
loan document rules
loan reconciliation
loan validation
loan reports
loan exports
Concord-specific APIs
```

Nexus owns:

```text
purchase order rules
invoice matching
vendor matching
matching reports
matching exports
Nexus-specific APIs
```

Provenza owns:

```text
Provenza-specific document rules
Provenza workflow behavior
Provenza dashboard
Provenza reports
Provenza exports
Provenza-specific APIs
```

Products should only own business rules and product-specific views.

Everything reusable belongs to the platform.

## Final Principle

DocCrunch should be easy to maintain because the system has one stable platform core.

New products should be added by creating:

```text
product registry entry
processor implementation
workflow configuration
permissions
menus
Stripe product and price mapping
frontend UI
```

The platform should not require major refactoring when a new product is added.
