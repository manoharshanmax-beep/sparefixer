let catalogueRevision = null,
  catalogueItems = [];
const partValue = (p) => (p.catalogue ? (p.price ?? p.mrp ?? null) : p.price);
const partPrice = (p) =>
  p.catalogue && p.price == null
    ? p.mrp
      ? (["SKF", "Bosch"].includes(p.brand) ? "Past MRP " : "MRP ") + inr(p.mrp)
      : "Check price"
    : inr(p.price);
const partStock = (p) =>
  p.stock == null
    ? "Verify stock"
    : p.stock === 0
      ? "Out of stock"
      : p.stock + " in stock";
const vehicleDescription = () =>
  state.vehicle
    ? [
        state.vehicle.make,
        state.vehicle.model,
        state.vehicle.year,
        Fit.label(state.vehicle),
      ].join(" ")
    : "";
const confirmed = (p, v = state.vehicle) =>
  !!p.rules?.some((r) => r.verified && Fit.matches(r, v));
const canBuy = (p) =>
  p &&
  p.status !== "removed" &&
  (!p.catalogue ? p.stock > 0 : p.stock > 0 && p.price > 0 && confirmed(p));
function searchPart(p, q) {
  const data = [
    p.name,
    p.partNo,
    p.oem,
    p.brand,
    p.cat,
    p.kind,
    ...(p.rules || []).map((r) => r.vehicle.replaceAll("|", " ")),
    ...(p.fits || []),
  ]
    .join(" ")
    .toLowerCase();
  return (
    data.includes(q.toLowerCase()) ||
    (!!Fit.norm(q) &&
      (Fit.norm(p.partNo).includes(Fit.norm(q)) ||
        Fit.norm(p.oem).includes(Fit.norm(q)))) ||
    q
      .toLowerCase()
      .split(/\s+/)
      .every((s) => data.includes(s))
  );
}
function installParts(data) {
  catalogueRevision = data.revision;
  catalogueItems = data.items;
  const legacy = state.products.filter((p) => !p.catalogue);
  const parts = data.items.map((p) => ({
    ...p,
    catalogue: true,
    stock: p.stock ?? null,
    price: p.price ?? null,
    placeholder: !p.image,
    rating: 0,
    count: 0,
    warranty: "Check warranty",
    fits: [],
    status: "active",
    specs: [
      ["Manufacturer", p.brand],
      ["Part number", p.partNo],
      ["Type", p.kind],
      [
        "OEM reference",
        p.oem || (p.kind === "OEM" ? p.partNo : "Not supplied"),
      ],
      ["Category", p.cat],
      ["Availability", partStock(p)],
      ["Image", p.image ? "Catalogue" : "Illustration only"],
      ...(p.mrp
        ? [
            [
              "Reference MRP",
              inr(p.mrp) +
                " · " +
                (p.brand === "Bosch"
                  ? "Archived Bosch India catalogue"
                  : p.brand === "SKF"
                    ? "SKF India · January 2022"
                    : "Manufacturer listing"),
            ],
          ]
        : []),
    ],
  }));
  state.products = [...parts, ...legacy];
  state.cart = state.cart.filter((c) => findProduct(c.id));
}
async function loadCatalogue() {
  if (!window.SF_STATIC && location.protocol !== "file:") {
    try {
      const res = await fetch("/api/parts", {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const d = await res.json();
        if (d.revision) return installParts(d);
      }
    } catch {}
  }
  installParts({ items: partsSeed.items, revision: null });
}
function bindVariants(type, make, model, year, variant) {
  let choices = new Map();
  const update = () => {
    const rec = DATA.vehicles[type()][make.value]?.find(
      (m) => m[0] === model.value,
    );
    choices.clear();
    if (!rec || !year.value) return fillSelect(variant, [], "Select variant");
    const vehicle = [type(), make.value, model.value].join("|");
    for (const p of catalogueItems)
      for (const r of p.rules) {
        if (r.vehicle === vehicle && r.verified && Fit.year(r, +year.value))
          choices.set(Fit.label(r), r);
      }
    const list = rec[3].split("|");
    fillSelect(
      variant,
      [...new Set([...choices.keys(), ...list])],
      "Select variant",
    );
  };
  on(year, "change", update);
  on(model, "change", update);
  return () => {
    const r = choices.get(variant.value);
    return r
      ? {
          variant: r.variant,
          generation: r.generation,
          engine: r.engine,
          fuel: r.fuel,
        }
      : { variant: variant.value };
  };
}
function scopeParts() {
  const v = state.vehicle;

  const list = state.products.filter(
    (p) =>
      p.status !== "removed" &&
      !p.demo &&
      (!v ||
        (candidateAllowed(p, v) && p.rules?.some((r) => Fit.matches(r, v)))),
  );
  return list.sort(
    (a, b) =>
      Number(confirmed(b)) - Number(confirmed(a)) ||
      Number(canBuy(b)) - Number(canBuy(a)),
  );
}
function partFit(p, v) {
  if (p.demo)
    return {
      state: "unconfirmed",
      label: "Demo listing",
      note: "Illustrative data only. Verify all details.",
    };
  if (confirmed(p, v))
    return {
      state: "compatible",
      label: "Compatible with " + vehicleDescription(),
      note:
        partStock(p) +
        (p.price == null ? " · Confirm selling price before ordering." : ""),
    };
  return {
    state: "unconfirmed",
    label: "Verification required",
    note:
      (v
        ? "Exact fit has not been confirmed for " + vehicleDescription() + "."
        : "Choose the exact vehicle and variant to check fit.") +
      " " +
      partStock(p) +
      ".",
  };
}
function updateDetails(p) {
  const buy = qs("#pmBuy");
  buy.hidden = !p.catalogue;
  qs("#pmAddToCart").disabled = buy.disabled = !canBuy(p);
  qs("#pmAskSeller").hidden = !!p.catalogue;
  qs("#pmTerms").hidden = !!p.catalogue;
  qs("#pmSellerLink").hidden = !!p.catalogue;
  if (!p.catalogue) return;
  qs("#pmStars").innerHTML = "";
  qs("#pmRating").textContent = p.kind + " · " + p.partNo;
  qs("#pmReviewCount").textContent = "";
  qs("#pmSellerAvatar").textContent = initials(p.brand);
  qs("#pmSellerName").textContent = p.brand;
  qs("#pmSellerMeta").textContent = partStock(p);
  qs("#pmSpecTable").insertAdjacentHTML(
    "beforeend",
    '<tr><th>Reference</th><td><a class="link-arrow" href="' +
      esc(p.source) +
      '" target="_blank" rel="noopener noreferrer">Manufacturer / supplier ↗</a></td></tr>',
  );
  const sorted = [...p.rules].sort(
    (a, b) =>
      Number(Fit.matches(b, state.vehicle)) -
      Number(Fit.matches(a, state.vehicle)),
  );
  qs("#pmFitList").innerHTML = sorted
    .map(
      (r) =>
        '<p class="small"><a target="_blank" rel="noopener noreferrer" href="' +
        esc(r.source || p.source) +
        '">' +
        esc(
          [
            r.vehicle.split("|").slice(1).join(" "),
            r.start || r.end
              ? (r.start || "?") + "–" + (r.end || "?")
              : "Years unverified",
            Fit.label(r),
            r.detail,
            r.verified ? "Verified" : "Verification required",
          ]
            .filter(Boolean)
            .join(" · "),
        ) +
        " ↗</a></p>",
    )
    .join("");
}
function initParts() {
  document.addEventListener(
    "error",
    (e) => {
      if (
        e.target.tagName === "IMG" &&
        e.target.closest(
          ".p-card,.pm-main-img,#pmThumbs,.table-thumb,.cart-item",
        ) &&
        !e.target.src.endsWith("placeholder-product.svg")
      )
        e.target.src = (window.SF_BASE || "") + "assets/images/ui/placeholder-product.svg";
    },
    true,
  );
  Object.assign(DATA.vehicles, partsSeed.commercial);
  for (const [key, range] of Object.entries(partsSeed.vehicles)) {
    const [t, b, m] = key.split("|"),
      row = DATA.vehicles[t][b].find((x) => x[0] === m);
    if (row) row[2] = range[1];
  }
  on(qs("#pmBuy"), "click", () => {
    if (addToCart(state.productModalId, +qs("#pmQty").textContent))
      navigate("#/checkout");
  });
  on(qs("#askFit"), "click", () =>
    openWhatsapp(
      "Please verify " +
        qs("#requestPart").value +
        " for " +
        vehicleDescription() +
        ". Please confirm part number, price and stock.",
    ),
  );
  on(
    qs("#shopSearch"),
    "input",
    debounce((e) => {
      state.shop.query = e.target.value;
      state.shop.page = 1;
      renderShopFull();
    }, 200),
  );
  initPartAdmin();
}
function syncPartFilters() {
  const v = state.vehicle;

  qs("#fitFilterSummary").textContent = v
    ? vehicleDescription()
    : "Showing parts for all vehicles.";
  qs("#filterClearFit").hidden = !v;
  qs("#fitMode").value = state.shop.fitMode || "";
  qs("#priceMin").value = state.shop.priceMin ?? "";
  qs("#priceMax").value = state.shop.priceMax ?? "";
  qs("#inStockOnly").checked = state.shop.inStock;
  qs("#availability").value = state.shop.availability || "";
  qs("#availability").disabled = state.shop.inStock;
  qs("#shopSearch").value = state.shop.query;
  qs("#requestBox").hidden = !v;
  if (v) {
    const bike = ["bike", "scooter"].includes(v.type),
      cv = ["bus", "truck"].includes(v.type);
    const groups = {
      Mechanical: [
        "Brake components",
        "Wheel bearings",
        "Suspension",
        "Steering components",
        ...(bike ? ["Drive components"] : ["Transmission", "Wheel hubs"]),
        ...(cv ? ["Air brake components", "Propeller shaft"] : []),
      ],
      Electrical: [
        "Battery",
        "Switches and wiring",
        "Headlamp",
        "Tail lamp",
        "Indicators",
      ],
      Body: [
        "Mirror",
        "Body panels",
        ...(bike
          ? ["Mudguard", "Seat"]
          : ["Bumper", "Wiper blades", "Door handles"]),
      ],
      Service: [
        "Service kit",
        "Brake fluid",
        "Service filters",
        ...(bike ? [] : ["Cabin filter"]),
      ],
    };
    qs("#requestPart").innerHTML = Object.entries(groups)
      .map(
        ([group, items]) =>
          '<optgroup label="' +
          group +
          '">' +
          items.map((i) => "<option>" + i + "</option>").join("") +
          "</optgroup>",
      )
      .join("");
  }
}
function candidateAllowed(p, v) {
  const fuel = v.fuel || v.variant || "";
  if (
    !confirmed(p, v) &&
    /diesel|electric/i.test(fuel) &&
    /spark plug/i.test(p.name)
  )
    return false;
  if (
    !confirmed(p, v) &&
    /electric/i.test(fuel) &&
    /fuel filter|oil filter|timing belt/i.test(p.name)
  )
    return false;
  return true;
}
