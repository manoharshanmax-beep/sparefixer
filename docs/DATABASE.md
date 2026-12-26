# The database

PostgreSQL with PostGIS, on Supabase. The tables are made by the files in `supabase/migrations`, in order, and each file runs once.

Money is kept in whole paise (`..._paise`), times in UTC. Row Level Security is on for every table: with the public key the browser can read the public catalogue and a person's own rows, and can write nothing. All changes go through the server in `backend/`.

The diagrams below are drawn by GitHub. The same pictures are in `docs/er/` as SVG files, which open in any browser. Lines that leave an area show only the name of the other table.

## People and access

Every person has one permanent ID, the same as in Supabase sign-in. Roles are rows, so one person can be a customer and a seller. Nobody can give a role to themselves: only the server writes here.

```mermaid
erDiagram
  profiles {
    uuid id PK
    text name
    text email
    text phone
    text photo
    text status
    timestamp signed_out_at
    boolean wants_email
    boolean wants_push
    timestamp last_seen_at
    timestamp created_at
    timestamp updated_at
    timestamp deleted_at
    int age
    timestamp profiled_at
  }
  roles {
    text id PK
    text name
    boolean self_service
  }
  user_roles {
    uuid user_id PK, FK
    text role PK, FK
    text_list permissions
    uuid granted_by FK
    timestamp created_at
  }
  addresses {
    uuid id PK
    uuid user_id FK
    text name
    text phone
    text line
    text landmark
    text city
    text district
    text state
    text pin
    geography location
    boolean is_default
    timestamp created_at
    timestamp updated_at
    timestamp deleted_at
    text alt_phone
    text house
    text street
    text area
    text country
    text kind
    text instructions
    jsonb details
    boolean one_time
  }
  push_tokens {
    text token PK
    uuid user_id FK
    timestamp created_at
  }
  notifications {
    uuid id PK
    uuid user_id FK
    text kind
    text title
    text link
    timestamp read_at
    timestamp pushed_at
    timestamp created_at
  }
  email_outbox {
    bigint id PK
    text recipient
    text template
    jsonb data
    text status
    int attempts
    timestamp next_try_at
    text error
    timestamp created_at
    timestamp sent_at
  }
  audit_logs {
    bigint id PK
    uuid actor_id FK
    text action
    text target
    jsonb details
    text ip
    timestamp created_at
  }
  files {
    uuid id PK
    uuid owner_id FK
    text bucket
    text path
    text mime
    int bytes
    timestamp created_at
  }
  system_settings {
    text key PK
    jsonb value
    boolean is_public
    uuid updated_by FK
    timestamp updated_at
  }
  profiles ||--o{ addresses : "user_id"
  profiles ||--o{ audit_logs : "actor_id"
  profiles ||--o{ files : "owner_id"
  profiles ||--o{ notifications : "user_id"
  profiles ||--o{ push_tokens : "user_id"
  profiles ||--o{ system_settings : "updated_by"
  profiles ||--o{ user_roles : "granted_by"
  profiles ||--o{ user_roles : "user_id"
  roles ||--o{ user_roles : "role"
```

## Vehicles

From the type down to the variant, plus the vehicles people saved.

```mermaid
erDiagram
  vehicle_types {
    text id PK
    text name
    text many
    int position
  }
  vehicle_brands {
    uuid id PK
    text name
    text logo
    timestamp created_at
  }
  vehicle_models {
    uuid id PK
    text type_id FK
    uuid brand_id FK
    text name
    boolean is_electric
    boolean years_unchecked
    jsonb lookalike
    int position
    boolean added_by_admin
    timestamp created_at
    timestamp updated_at
    timestamp deleted_at
  }
  vehicle_generations {
    uuid id PK
    uuid model_id FK
    text name
    int year_from
    int year_to
    text photo
    boolean cutout
    int position
  }
  vehicle_variants {
    uuid id PK
    uuid model_id FK
    uuid engine_id FK
    text series
    text name
    text fuel
    text transmission
    int year_from
    int year_to
    boolean exact
    int position
  }
  vehicle_engines {
    uuid id PK
    uuid model_id FK
    text label
    int capacity_cc
    text code
    text fuel
  }
  user_vehicles {
    uuid id PK
    uuid user_id FK
    uuid model_id FK
    int year
    text gen
    text series
    text fuel
    text engine
    text trans
    text variant
    boolean is_default
    timestamp created_at
  }
  profiles
  profiles ||--o{ user_vehicles : "user_id"
  vehicle_brands ||--o{ vehicle_models : "brand_id"
  vehicle_engines ||--o{ vehicle_variants : "engine_id"
  vehicle_models ||--o{ user_vehicles : "model_id"
  vehicle_models ||--o{ vehicle_engines : "model_id"
  vehicle_models ||--o{ vehicle_generations : "model_id"
  vehicle_models ||--o{ vehicle_variants : "model_id"
  vehicle_types ||--o{ vehicle_models : "type_id"
```

## Catalogue

One shared record for each part number. Shops do not copy it, they add an offer to it.

```mermaid
erDiagram
  categories {
    text id PK
    text name
    text pic
    int position
    boolean hidden
  }
  subcategories {
    uuid id PK
    text category_id FK
    text name
    int position
  }
  manufacturers {
    uuid id PK
    text name
    text logo
    boolean is_vehicle_maker
    boolean verified
    timestamp created_at
  }
  products {
    uuid id PK
    text ref
    text slug
    text name
    text category_id FK
    uuid subcategory_id FK
    uuid manufacturer_id FK
    text part_no
    text part_key
    text oem_no
    text_list alt_part_nos
    text kind
    text about
    bigint mrp_paise
    int gst_bps
    text hsn
    text warranty
    text contents
    text fitting
    int length_mm
    int width_mm
    int height_mm
    int weight_g
    boolean returnable
    boolean is_universal
    boolean hidden
    text verification
    uuid source_id FK
    uuid created_by FK
    text search_text
    tsvector search
    timestamp created_at
    timestamp updated_at
    timestamp deleted_at
  }
  product_images {
    uuid id PK
    uuid product_id FK
    text path
    text kind
    int position
  }
  product_specifications {
    uuid product_id PK, FK
    text name PK
    text value
    int position
  }
  product_compatibility {
    uuid id PK
    uuid product_id FK
    uuid model_id FK
    text gen
    text series
    int year_from
    int year_to
    text fuel
    text engine
    text variant
    text note
    boolean confirmed
    uuid source_id FK
    int position
  }
  product_sources {
    uuid id PK
    text url
    text title
  }
  removed_places {
    text place_id PK
    text name
    text address
    uuid removed_by FK
    timestamp created_at
  }
  profiles
  vehicle_models
  categories ||--o{ products : "category_id"
  categories ||--o{ subcategories : "category_id"
  manufacturers ||--o{ products : "manufacturer_id"
  product_sources ||--o{ product_compatibility : "source_id"
  product_sources ||--o{ products : "source_id"
  products ||--o{ product_compatibility : "product_id"
  products ||--o{ product_images : "product_id"
  products ||--o{ product_specifications : "product_id"
  profiles ||--o{ products : "created_by"
  profiles ||--o{ removed_places : "removed_by"
  subcategories ||--o{ products : "subcategory_id"
  vehicle_models ||--o{ product_compatibility : "model_id"
```

## Shops and stock

`shop_inventory` is one shop’s price and stock for one part. `reserved` counts parts that someone is paying for, and the database refuses any change that would sell more than there is.

```mermaid
erDiagram
  sellers {
    uuid id PK
    uuid user_id FK
    text owner_name
    text business_name
    text kind
    text gstin
    text status
    text review_note
    uuid reviewed_by FK
    timestamp reviewed_at
    timestamp created_at
    timestamp updated_at
  }
  shops {
    uuid id PK
    uuid seller_id FK
    text slug
    text name
    text owner_name
    text_list kinds
    text_list groups
    text about
    text phone
    text email
    text gstin
    text logo
    text cover
    text opens
    text closes
    text_list days
    text_list vehicle_types
    text brands
    text parts
    boolean delivers
    boolean pickup
    boolean emergency
    text status
    boolean verified
    text review_note
    boolean closed
    int commission_bps
    timestamp approved_at
    timestamp created_at
    timestamp updated_at
    timestamp deleted_at
    int delivery_days
  }
  shop_locations {
    uuid shop_id PK, FK
    text address
    text landmark
    text city
    text district
    text state
    text pin
    geography location
    timestamp confirmed_at
    timestamp updated_at
  }
  shop_images {
    uuid id PK
    uuid shop_id FK
    text path
    int position
  }
  shop_employees {
    uuid shop_id PK, FK
    uuid user_id PK, FK
    text_list permissions
    timestamp created_at
  }
  shop_inventory {
    uuid id PK
    uuid shop_id FK
    uuid product_id FK
    text sku
    bigint price_paise
    bigint mrp_paise
    int stock
    int reserved
    int low_stock_at
    boolean paused
    boolean hidden
    text about
    text warranty
    text contents
    text fitting
    text_list photos
    timestamp created_at
    timestamp updated_at
    timestamp deleted_at
  }
  shop_services {
    uuid id PK
    uuid shop_id FK
    text name
    bigint price_paise
    int minutes
    boolean active
    timestamp created_at
  }
  business_documents {
    uuid id PK
    uuid seller_id FK
    text kind
    uuid file_id FK
    text status
    text note
    timestamp created_at
  }
  mechanics {
    uuid shop_id PK, FK
    text_list expertise
    boolean takes_bookings
    int bays
    int slot_minutes
    timestamp updated_at
  }
  service_bookings {
    uuid id PK
    text ref
    uuid shop_id FK
    uuid user_id FK
    uuid service_id FK
    text service_name
    jsonb vehicle
    text problem
    text_list photos
    text phone
    timestamp starts_at
    timestamp ends_at
    int bay
    text status
    bigint price_paise
    text note
    timestamp created_at
    timestamp updated_at
  }
  files
  products
  profiles
  files ||--o{ business_documents : "file_id"
  products ||--o{ shop_inventory : "product_id"
  profiles ||--o{ sellers : "reviewed_by"
  profiles ||--o{ service_bookings : "user_id"
  profiles ||--o{ shop_employees : "user_id"
  profiles ||--o| sellers : "user_id"
  sellers ||--o{ business_documents : "seller_id"
  sellers ||--o{ shops : "seller_id"
  shop_services ||--o{ service_bookings : "service_id"
  shops ||--o{ service_bookings : "shop_id"
  shops ||--o{ shop_employees : "shop_id"
  shops ||--o{ shop_images : "shop_id"
  shops ||--o{ shop_inventory : "shop_id"
  shops ||--o{ shop_services : "shop_id"
  shops ||--o| mechanics : "shop_id"
  shops ||--o| shop_locations : "shop_id"
```

## Shopping

What a signed-in customer collects, and every checkout from the first press of a button to the order. A guest’s things stay in the browser until sign-in.

```mermaid
erDiagram
  carts {
    uuid user_id PK, FK
    timestamp updated_at
  }
  cart_items {
    uuid id PK
    uuid user_id FK
    uuid inventory_id FK
    jsonb vehicle
    text vehicle_key
    int qty
    boolean saved
    timestamp created_at
    timestamp updated_at
  }
  checkout_sessions {
    uuid id PK
    uuid user_id FK
    text source
    jsonb items
    uuid address_id FK
    jsonb methods
    text coupon
    text payment
    text note
    uuid order_id FK
    timestamp created_at
    timestamp updated_at
  }
  wishlists {
    uuid user_id FK
    uuid product_id FK
    uuid inventory_id FK
    timestamp created_at
  }
  comparison_items {
    uuid user_id FK
    uuid product_id FK
    uuid inventory_id FK
    timestamp created_at
  }
  favourite_shops {
    uuid user_id PK, FK
    text place_id PK
    uuid shop_id FK
    jsonb place
    timestamp created_at
  }
  recently_viewed {
    uuid user_id FK
    uuid product_id FK
    uuid inventory_id FK
    timestamp created_at
  }
  search_history {
    bigint id PK
    uuid user_id FK
    text query
    int results
    boolean cleared
    timestamp created_at
  }
  coupons {
    uuid id PK
    text code
    text about
    text kind
    int value
    bigint max_discount_paise
    bigint min_order_paise
    uuid shop_id FK
    timestamp starts_at
    timestamp ends_at
    int usage_limit
    int per_user_limit
    boolean active
    timestamp created_at
  }
  coupon_uses {
    uuid coupon_id FK
    uuid user_id FK
    uuid order_id PK, FK
    timestamp created_at
  }
  addresses
  orders
  products
  profiles
  shop_inventory
  shops
  addresses ||--o{ checkout_sessions : "address_id"
  carts ||--o{ cart_items : "user_id"
  coupons ||--o{ coupon_uses : "coupon_id"
  orders ||--o| checkout_sessions : "order_id"
  orders ||--o| coupon_uses : "order_id"
  products ||--o{ comparison_items : "product_id"
  products ||--o{ recently_viewed : "product_id"
  products ||--o{ wishlists : "product_id"
  profiles ||--o{ checkout_sessions : "user_id"
  profiles ||--o{ comparison_items : "user_id"
  profiles ||--o{ coupon_uses : "user_id"
  profiles ||--o{ favourite_shops : "user_id"
  profiles ||--o{ recently_viewed : "user_id"
  profiles ||--o{ search_history : "user_id"
  profiles ||--o{ wishlists : "user_id"
  profiles ||--o| carts : "user_id"
  shop_inventory ||--o{ cart_items : "inventory_id"
  shop_inventory ||--o{ comparison_items : "inventory_id"
  shop_inventory ||--o{ recently_viewed : "inventory_id"
  shop_inventory ||--o{ wishlists : "inventory_id"
  shops ||--o{ coupons : "shop_id"
  shops ||--o{ favourite_shops : "shop_id"
```

## Orders, payment and delivery

An order has one `seller_orders` row for each shop, and each has its own progress, parcel, invoice and commission.

```mermaid
erDiagram
  orders {
    uuid id PK
    text ref
    uuid user_id FK
    text idempotency_key
    text status
    text payment_method
    jsonb address
    text phone
    bigint subtotal_paise
    bigint discount_paise
    bigint shipping_paise
    bigint total_paise
    uuid coupon_id FK
    text note
    boolean is_test
    timestamp expires_at
    timestamp placed_at
    timestamp created_at
    timestamp updated_at
    boolean from_cart
  }
  seller_orders {
    uuid id PK
    text ref
    uuid order_id FK
    uuid shop_id FK
    text status
    text method
    bigint subtotal_paise
    bigint discount_paise
    bigint shipping_paise
    bigint total_paise
    int commission_bps
    text cancel_reason
    text cancelled_by
    text courier
    text tracking_no
    int otp_attempts
    timestamp delivered_at
    timestamp created_at
    timestamp updated_at
    date expected_on
  }
  order_items {
    uuid id PK
    uuid order_id FK
    uuid seller_order_id FK
    uuid inventory_id FK
    uuid product_id FK
    text name
    text maker
    text part_no
    text hsn
    int gst_bps
    jsonb vehicle
    text fit
    int qty
    bigint price_paise
    bigint mrp_paise
    bigint discount_paise
    bigint total_paise
    boolean returnable
  }
  order_events {
    bigint id PK
    uuid order_id FK
    uuid seller_order_id FK
    text status
    text note
    uuid actor_id FK
    timestamp created_at
  }
  stock_reservations {
    uuid id PK
    uuid order_id FK
    uuid order_item_id FK
    uuid inventory_id FK
    int qty
    text state
    timestamp expires_at
    timestamp created_at
    timestamp updated_at
  }
  payments {
    uuid id PK
    uuid order_id FK
    uuid seller_order_id FK
    text collected_by
    text provider
    text provider_order_id
    text provider_payment_id
    bigint amount_paise
    bigint refunded_paise
    text status
    text method
    text error
    boolean test_mode
    timestamp created_at
    timestamp updated_at
  }
  payment_events {
    bigint id PK
    text provider
    text event_id
    text type
    jsonb payload
    timestamp handled_at
    text error
    timestamp created_at
  }
  transactions {
    bigint id PK
    text kind
    bigint amount_paise
    uuid order_id FK
    uuid shop_id FK
    uuid payment_id FK
    uuid refund_id FK
    uuid settlement_id FK
    timestamp created_at
  }
  refunds {
    uuid id PK
    uuid payment_id FK
    uuid order_id FK
    uuid seller_order_id FK
    uuid return_id FK
    bigint amount_paise
    text status
    text provider_refund_id
    uuid settlement_id FK
    text reference
    text reason
    text error
    int attempts
    timestamp created_at
    timestamp updated_at
  }
  returns {
    uuid id PK
    text ref
    uuid order_item_id FK
    uuid seller_order_id FK
    uuid user_id FK
    int qty
    text reason
    text details
    text_list photos
    text status
    text note
    boolean restock
    timestamp created_at
    timestamp updated_at
    text want
    boolean collect
    date collect_on
    text sent_with
  }
  invoices {
    uuid id PK
    text number
    uuid shop_id FK
    uuid order_id FK
    uuid seller_order_id FK
    jsonb data
    timestamp issued_at
  }
  invoice_numbers {
    uuid shop_id PK, FK
    text year PK
    int last
  }
  commissions {
    uuid id PK
    uuid seller_order_id FK
    uuid shop_id FK
    int bps
    bigint base_paise
    bigint amount_paise
    uuid settlement_id FK
    timestamp created_at
  }
  settlements {
    uuid id PK
    uuid shop_id FK
    timestamp up_to
    int orders
    bigint sales_paise
    bigint refunds_paise
    bigint commission_paise
    bigint collected_paise
    bigint net_paise
    text status
    text reference
    uuid created_by FK
    timestamp paid_at
    timestamp created_at
  }
  shipments {
    uuid id PK
    uuid seller_order_id FK
    uuid partner_id FK
    text status
    text courier
    text courier_ref
    text tracking_url
    bigint fee_paise
    uuid proof FK
    text note
    timestamp assigned_at
    timestamp accepted_at
    timestamp picked_at
    timestamp delivered_at
    timestamp created_at
    timestamp updated_at
  }
  delivery_partners {
    uuid user_id PK, FK
    text name
    text phone
    text vehicle_kind
    text vehicle_no
    text city
    text status
    boolean available
    timestamp created_at
    timestamp updated_at
  }
  delivery_tracking {
    bigint id PK
    uuid shipment_id FK
    geography location
    float4 accuracy_m
    timestamp created_at
  }
  coupons
  files
  products
  profiles
  shop_inventory
  shops
  coupons ||--o{ orders : "coupon_id"
  delivery_partners ||--o{ shipments : "partner_id"
  files ||--o{ shipments : "proof"
  order_items ||--o{ returns : "order_item_id"
  order_items ||--o| stock_reservations : "order_item_id"
  orders ||--o{ invoices : "order_id"
  orders ||--o{ order_events : "order_id"
  orders ||--o{ order_items : "order_id"
  orders ||--o{ payments : "order_id"
  orders ||--o{ refunds : "order_id"
  orders ||--o{ seller_orders : "order_id"
  orders ||--o{ stock_reservations : "order_id"
  orders ||--o{ transactions : "order_id"
  payments ||--o{ refunds : "payment_id"
  payments ||--o{ transactions : "payment_id"
  products ||--o{ order_items : "product_id"
  profiles ||--o{ order_events : "actor_id"
  profiles ||--o{ orders : "user_id"
  profiles ||--o{ returns : "user_id"
  profiles ||--o{ settlements : "created_by"
  profiles ||--o| delivery_partners : "user_id"
  refunds ||--o| transactions : "refund_id"
  returns ||--o| refunds : "return_id"
  seller_orders ||--o{ order_events : "seller_order_id"
  seller_orders ||--o{ order_items : "seller_order_id"
  seller_orders ||--o{ refunds : "seller_order_id"
  seller_orders ||--o{ returns : "seller_order_id"
  seller_orders ||--o| commissions : "seller_order_id"
  seller_orders ||--o| invoices : "seller_order_id"
  seller_orders ||--o| payments : "seller_order_id"
  seller_orders ||--o| shipments : "seller_order_id"
  settlements ||--o{ commissions : "settlement_id"
  settlements ||--o{ refunds : "settlement_id"
  settlements ||--o| transactions : "settlement_id"
  shipments ||--o{ delivery_tracking : "shipment_id"
  shop_inventory ||--o{ order_items : "inventory_id"
  shop_inventory ||--o{ stock_reservations : "inventory_id"
  shops ||--o{ commissions : "shop_id"
  shops ||--o{ invoice_numbers : "shop_id"
  shops ||--o{ invoices : "shop_id"
  shops ||--o{ seller_orders : "shop_id"
  shops ||--o{ settlements : "shop_id"
  shops ||--o{ transactions : "shop_id"
```

## Reviews, questions and support



```mermaid
erDiagram
  reviews {
    uuid id PK
    uuid user_id FK
    uuid product_id FK
    uuid shop_id FK
    uuid order_item_id FK
    uuid booking_id FK
    int stars
    text body
    text reply
    boolean hidden
    timestamp created_at
    timestamp updated_at
  }
  enquiries {
    uuid id PK
    text ref
    uuid user_id FK
    uuid shop_id FK
    uuid product_id FK
    text kind
    jsonb vehicle
    text phone
    text_list photos
    text status
    timestamp created_at
    timestamp updated_at
  }
  enquiry_messages {
    uuid id PK
    uuid enquiry_id FK
    uuid sender_id FK
    boolean from_shop
    text body
    bigint quoted_paise
    timestamp created_at
  }
  support_tickets {
    uuid id PK
    text ref
    uuid user_id FK
    uuid order_id FK
    text kind
    text subject
    text status
    uuid assigned_to FK
    timestamp created_at
    timestamp updated_at
  }
  ticket_messages {
    uuid id PK
    uuid ticket_id FK
    uuid sender_id FK
    boolean from_team
    text body
    timestamp created_at
  }
  reports {
    uuid id PK
    text kind
    text ref
    text label
    text reason
    text body
    text by_name
    uuid user_id FK
    timestamp closed_at
    timestamp created_at
  }
  banners {
    uuid id PK
    text title
    text body
    text link
    text image
    int position
    boolean active
    timestamp starts_at
    timestamp ends_at
    timestamp created_at
  }
  order_items
  orders
  products
  profiles
  service_bookings
  shops
  enquiries ||--o{ enquiry_messages : "enquiry_id"
  order_items ||--o| reviews : "order_item_id"
  orders ||--o{ support_tickets : "order_id"
  products ||--o{ enquiries : "product_id"
  products ||--o{ reviews : "product_id"
  profiles ||--o{ enquiries : "user_id"
  profiles ||--o{ enquiry_messages : "sender_id"
  profiles ||--o{ reports : "user_id"
  profiles ||--o{ reviews : "user_id"
  profiles ||--o{ support_tickets : "assigned_to"
  profiles ||--o{ support_tickets : "user_id"
  profiles ||--o{ ticket_messages : "sender_id"
  service_bookings ||--o| reviews : "booking_id"
  shops ||--o{ enquiries : "shop_id"
  shops ||--o{ reviews : "shop_id"
  support_tickets ||--o{ ticket_messages : "ticket_id"
```
