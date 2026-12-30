# Barcode Scanning

The custom ingredient form supports UPC-A, UPC-E, EAN-8, EAN-13, GTIN-14, and
uncompressed GS1 Digital Link product QR codes.

See the [food catalog](shared-product-catalog.md) for how products are
matched and [source rights and attribution](data-source-licensing.md) for
how data can be reused.

## Current Web Flow

Guests can look up one product successfully per browser. Canceling, denying
camera access or finding no match leaves the trial available. Sign in for
more scans. [The user guide](../user/README.md#ingredients) covers manual entry.
Typing a barcode in a guest label entry identifies a contribution without performing
another lookup. Guest label entries remain temporary recipe foods; submitting product
facts for review is a separate explicit choice.

1. The browser uses `BarcodeDetector` when the API is available.
2. Other supported browsers fall back to `@zxing/browser`.
3. A GS1 product QR is parsed locally. Its valid `01` GTIN is sent through the same
   lookup as a linear barcode; the scanned URL is never requested.
4. The normalized GTIN enters the shared product-lookup flow. A code must have 8, 12,
   13 or 14 digits and a correct check digit (UPC-E is expanded first). A code made
   only of zeros is refused as invalid in the browser and by the lookup endpoint: its
   check digit computes, but it identifies no product and providers file unrelated
   placeholder records under it.
5. The form moves to Share and shows one announced product-lookup state in place of the
   unfinished summary and validation content. Community sharing remains disabled until
   lookup finishes.
6. Imported values stay in the form until the user reviews and saves them.

UPC-E scans are expanded to their UPC-A equivalent before canonical GTIN-14 storage.
Providers retain their own identifier rules: Open Food Facts receives one valid
UPC-E expansion or ordinary scanned barcode and performs its documented leading-zero
normalization, while providers without that contract may still use bounded exact
candidates. Every returned identity must normalize back to the requested canonical
GTIN, so unrelated products are never treated as equivalent.

The scan itself never waits for scheduled catalog maintenance. Once a canonical product
exists, its exact Open Food Facts and known USDA identifiers can enter the independent
revalidation queue. Later provider changes become evidence and review candidates rather
than silently changing the food a user previously saved.

Camera access requires HTTPS outside local development. Users can always type the
barcode and nutrition label manually.

The full-screen scan dialog mounts at document level so its camera controls stay above
the app header and nested ingredient sheets. Closing or unmounting it stops capture,
removes the overlay, and restores focus through the shared dialog lifecycle.

## Data And Accuracy

- Private saved barcode and custom-food name uniqueness are enforced per account, not
  globally.
- Complete, unchanged exact-source data may default to community submission. This
  consent decision is separate from canonical publication: represented sources must
  still pass storage and licensing policy before automatic publication. User-entered
  labels, edits, corrections, and photos require explicit opt-in, and any such change
  clears an automatic sharing default.
- GS1 lot, serial, expiration, query, and fragment values are not persisted.
- Random, HTTP, credential-bearing, compressed/unsupported, and invalid-GTIN QR links
  are rejected instead of opened or guessed.
- Unknown products require package, nutrition-label, and barcode photos before catalog
  review.
- Community intake compares a barcode against the active blendCalc catalog, maintained
  live providers, and retained exact-barcode observations before automatic publication.
  Material conflicts remain explicitly untrusted and evidence-backed review-only;
  failure to read retained evidence blocks automatic publication.
- Sparse package disclosures are not converted into zeroes or estimates. This matters
  for alcohol, kombucha, exempt products, and other packages that may legally provide
  less nutrition information than an ordinary Nutrition Facts panel. Store only the
  exact facts and evidence the package or permitted source reports; leave every omitted
  field unknown.
- A scan never reads package photos. The lookup returns the stored nightly readings of
  a provider product's Open Food Facts photos with the draft, and the result card offers
  only what the provider left empty; a catalog product gets none. The offer is defined in
  [Ingredients](ui-functionality/ingredients.md#barcode-scanning); the readings are kept
  in the `package_photo_readings` table.

Missing-value, nutrient-mapping, serving, source-review, caching, and evidence rules are
defined by the catalog and data-architecture documents linked above.

The lookup starts independent cached reference and completeness reads together. It
still checks blendCalc first and requests external providers in sequence only when a
field is missing, so latency improvements do not increase provider traffic. Reviewed
database-backed disclosure profiles distinguish ordinary packaged labels, regulated
alcohol labels, permitted sparse labels, case-specific labels, and unknown label
context. They determine which nutrition completeness policy applies without
product-name or category heuristics.

Regulated alcohol records with missing ingredient, allergen, or cross-contact evidence
must retain that absence as unknown and show the dedicated alcohol-label gap warning in
Nutrition details. An explicit positive ABV can resolve the DB-backed regulated-alcohol
profile for an older record that predates saved disclosure context; names and categories
cannot. Explicit declarations remain available for personalized checks; a missing
declaration never means allergen-free.

Every valid barcode lookup checks current exact official recall identifiers independently
from product discovery. A recalled barcode therefore remains visible as a safety notice
even when blendCalc, USDA, Open Food Facts, and alcohol-label sources have no product
record for it. That outcome stays `product not found`: the user enters package details
manually, and the app never invents nutrition or creates a catalog product from recall
metadata. Exact GTIN evidence may display immediately. A brand/product/package
similarity without an exact identifier is held for review, and title-only similarity is
ignored. When the official notice identifies only certain packages, lots, or dates, the
result asks the user to check that package information rather than claiming a definite
match or safety. Saved private foods with an exact barcode receive the same current
database-backed notice when their lists reload; a stale browser snapshot is not treated
as recall authority.

Open Food Facts carbohydrate is read by the countries the product is sold in: a UK or
EU pack states carbohydrate without fibre, a US or Canadian pack includes it, and a
product sold in both, in neither or with no country recorded keeps the figure as
reported. The rule and the entry form's matching field are owned by
[carbohydrate with and without fibre](normalized-food-nutrients.md#carbohydrate-with-and-without-fibre).

Open Food Facts ABV is accepted only when the provider supplies an explicit percentage
unit. COLA Cloud is a bounded server-only exact-barcode fallback after blendCalc, USDA,
and Open Food Facts do not identify the product. It may also supplement an identified
product when an explicit positive ABV or a DB-reviewed regulated-alcohol disclosure
profile proves alcohol context and alcohol-specific fields remain missing. Sparse
nutrition alone never triggers a COLA request. The lookup selects one newest approved
U.S. TTB label and accepts only explicit identity, ABV, package volume, and approval
evidence. Its response is not cached in blendCalc, promoted to the canonical catalog,
or exposed through blendCalcAPI v1 under the current source policy.

## Native App

The iOS and Android builds use the device camera to read product codes.
The web app also supports manual entry if a camera is unavailable.
All three platforms use the same product lookup and custom-food review flow.
