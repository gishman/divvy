# divvy

> Split any bill, any way.

An intuitive collaborative web application for splitting restaurant receipts, shared expenses, and group bills fairly and flexibly.

### 1. Core Vision & Concept
* **Product Mission:** "Split any bill, any way" — an intuitive application for groups (e.g., dining out at restaurants) to divide receipts fairly and flexibly.
* **Single Divvy per Event:** A shared event model where Party 1 scans the receipt and adds other parties; any registered party sees and collaborates on the exact same receipt and split in real time.
* **Core Entity Definition:** A *divvy* consists of:
  * The receipt (line items, adjustments, calculated totals).
  * The participating parties.
  * The allocation assignments (item-level and remaining-pool level).
* **Flexible Split Styles:** Supports itemized assignments, equal splits, fixed dollar amounts, percentage divisions, or any hybrid combination.

---

### 2. Receipt Structure & OCR Scanning
* **Three Structured Sections:**
  1. **Line Items:** Item descriptions, quantities, and prices.
  2. **Adjustments:** Subtotal, Tax, Tip / Misc fees, and discounts.
  3. **Final Grand Total:** Total payable amount.
* **Editable vs. Calculated Fields:**
  * **Editable $(e)$:** Line item names, line item prices/quantities, Tax amount, and Tip/Misc amounts.
  * **Strictly Calculated:** Subtotal and Grand Total are always derived automatically from items and adjustments.
* **Local-First OCR Architecture:**
  * Receipt scanning should run client-side in the browser using **Tesseract.js** and **Web Workers** for privacy and performance.
  * Graceful fallback to server-side OCR (`/api/ocr`) if local worker processing is unavailable.

---

### 3. Split Engine & Mathematical Rules (Order of Operations)
* **Integer Cent Precision:** All monetary amounts are handled strictly in integer cents with a zero-penny-loss distribution algorithm (`distribute`).
* **Evaluation Pipeline:**
  1. **Rule 1 — Line Item Buckets (Pre-tax):**
     * Items can be assigned to a party by **100% line item**, **percentage (%)**, or **fixed dollar amount ($)**.
     * When multiple parties share an item without fixed amounts/percentages, it divides into equal shares (e.g., Party A $\to$ 100%; add Party B $\to$ 50%/50%).
  2. **Rule 2 — Proportional Adjustments:**
     * Taxes, tips, and fees are automatically distributed to each party proportionally based on their pre-tax item subtotal.
     * Any adjustment amount attributable to unassigned items flows into the remaining pool.
  3. **Rule 3 — Remaining Pool (Post-tax dollars):**
     * Any remaining unassigned balance can be allocated to parties via:
       * Fixed dollar amounts ($) deducted first.
       * Percentage splits (%) applied to what remains.
       * Share splits dividing the rest equally.
* **Lifecycle Statuses:**
  * `open`: Items or balances remain unassigned ($> \$0.00$).
  * `complete`: All line items and adjustments are accounted for (unassigned balance is exactly $\$0.00$).
  * `closed`: All parties have marked their portions as paid/settled.

---

### 4. User Interface Paradigms

#### A. Simple View (3-Step Guided Wizard)
* **Step 0 — Receipt Review:**
  * Single-page breakdown showing number of items, item list, subtotal, tax, tip/misc, and grand total.
* **Step 1 — Parties Setup:**
  * Dynamic party counter with increment/decrement (`+` / `-`, default starts at 2).
  * Party names support singles or joint pairs paying together (e.g., *"Jack and Jill"*).
  * Contact input: options to provide Email or Phone; entering one allows subsequently adding the other.
* **Step 2 — Interactive Split & Drag-and-Drop:**
  * Drag items onto parties:
    * Dragging an item to Party A assigns 100%.
    * Dragging the same item to Party B updates to a 50%/50% split.
  * **Configurable Setting:** *"Parties can be dragged to item price/cost"* (defaults to **Off/No**).
  * Visual preference: Selectable drag box style (opaque card vs. outline).

#### B. Advanced / Detailed Workbench
* **Split-Pane Layout:** Left side displays the 3-section editable receipt; right side displays the party breakdown and allocation controls.
* **Orbital Progress Wheel:** Interactive 360-degree SVG circular meter (inspired by CodePen `vEgMwee` / `NPZKRN`) displaying color-coded party arcs and an unassigned remaining wedge.
* **Multi-Item Selection:** Checkbox selection of multiple items with a floating action bar to batch-assign items.

---

### 5. Identity, Contacts & Authentication
* **Onboarding Modal:** If a user lacks a profile record on app launch, an auth/profile modal prompts for registration.
* **Mandatory Profile Fields:** Name, plus at least one contact channel (Email or Phone Number).
* **Two-Factor Verification:** Verification code (6-digit OTP) via SMS or Email (supports console logging for dev, Twilio, SendGrid, or SMTP).
* **Composite Contact Key:**
  * Contact identity is keyed on `phone + email`.
  * Allows multiple distinct contacts to share a phone number if emails differ, or share an email if phone numbers differ.
* **Guest & Anonymous Parties:** Supports guest members added on the fly with synthetic fallback guest keys.

---

### 6. Real-Time Collaboration & Settle Up
* **Live Synchronization:** WebSocket rooms (Socket.IO) per divvy. Changes to items, allocations, and party records propagate immediately to all active viewers.
* **Presence Avatars:** Visual avatars showing who is actively viewing the bill.
* **Payment Deep Links:** Deep-linking to popular payment services (PayPal, Venmo, Cash App) with pre-filled amounts, plus receipt toggle for marking as paid.

---

### 7. Future & Gamification Concepts
* **Spending Analytics & Badges:**
  * *"Pizza Boss"* (most pizza/entrees claimed).
  * *"Thriftiest Divver"* (lowest total bill share).
  * Additional post-divvy group dynamic awards.

---

### 8. Technology Stack
* **Language:** JavaScript throughout (Node.js ESM, React 19).
* **Monorepo:** npm workspaces (`@divvy/shared`, `@divvy/server`, `@divvy/client`).
* **Database:** PostgreSQL 13+ (with built-in migration runner and embedded Postgres convenience runner for local zero-config dev).
* **Frontend:** Vite 8, React 19, Tesseract.js, Lucide/custom SVG iconography.
* **Testing:** Node.js native test runner (`node:test`) covering money distribution, split math, status transitions, parser, and contact keys.