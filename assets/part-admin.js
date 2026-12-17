const productFields = {
  name: "Product name",
  brand: "Manufacturer",
  partNo: "Part number",
  oem: "OEM cross-reference",
  cat: "Category",
  kind: "Classification",
  image: "Image URL",
  about: "Description",
  source: "Source URL",
  price: "Verified selling price (₹)",
  stock: "Verified units in stock",
  inventoryRef: "Price and stock evidence / date",
};
const ruleFields = {
  vehicle: "Vehicle · type|make|model",
  start: "First year",
  end: "Last year",
  generation: "Generation",
  fuel: "Fuel type",
  engine: "Engine capacity",
  variant: "Variant / gearbox",
  detail: "Notes",
  verified: "Fitment verified",
  fitSource: "Fitment source URL",
};
const columns = [...Object.keys(productFields), ...Object.keys(ruleFields)];
function toPart(values, rules) {
  const p = Object.fromEntries(
    Object.keys(productFields).map((k) => [k, values[k] || ""]),
  );
  for (const k of ["price", "stock"]) p[k] = p[k] === "" ? null : Number(p[k]);
  p.rules = rules.map((row) => {
    const { fitSource, verified, ...r } = row;
    if (!["", "true", "false"].includes(verified.toLowerCase()))
      throw Error("Use true or false for verified");
    r.verified = verified.toLowerCase() === "true";
    r.source = fitSource || p.source;
    for (const k of ["start", "end"])
      if (r[k]) r[k] = Number(r[k]);
      else delete r[k];
    return r;
  });
  Fit.validate(p, partsSeed.vehicles);
  return p;
}
function importRows(rows) {
  const [header, ...lines] = rows.map((r) =>
    r.map((x) => String(x ?? "").trim()),
  );
  if (
    !header ||
    columns.some((c) => !header.includes(c)) ||
    header.length !== columns.length
  )
    throw Error("Use all template headers");
  const grouped = new Map();
  for (const [i, line] of lines.entries()) {
    if (!line.some(Boolean)) continue;
    const row = Object.fromEntries(header.map((h, j) => [h, line[j] || ""]));
    try {
      const p = toPart(row, [
        Object.fromEntries(Object.keys(ruleFields).map((k) => [k, row[k]])),
      ]);
      const key = Fit.sku(p),
        prev = grouped.get(key);
      if (!prev) grouped.set(key, p);
      else {
        if (Object.keys(productFields).some((k) => prev[k] !== p[k]))
          throw Error("Inconsistent product details for " + p.partNo);
        prev.rules.push(...p.rules);
      }
    } catch (e) {
      throw Error("Row " + (i + 2) + " — " + e.message);
    }
  }
  if (!grouped.size) throw Error("No products found");
  return [...grouped.values()];
}
function fields(labels, data) {
  return Object.entries(labels)
    .map(([k, label]) => {
      const value = data[k] ?? "";
      const options = {
        cat: DATA.categories.map((c) => c.id),
        kind: ["OEM", "Aftermarket"],
        verified: ["false", "true"],
      }[k];
      return (
        '<label class="field">' +
        esc(label) +
        (options
          ? '<select class="select" name="' +
            k +
            '">' +
            options
              .map(
                (x) =>
                  "<option " +
                  (String(value) === x ? "selected" : "") +
                  ">" +
                  x +
                  "</option>",
              )
              .join("") +
            "</select>"
          : '<input class="input" ' +
            (k === "vehicle" ? 'list="partModels"' : "") +
            ' name="' +
            k +
            '" value="' +
            esc(value) +
            '">') +
        "</label>"
      );
    })
    .join("");
}
function addRule(r = {}) {
  qs("#ruleList").insertAdjacentHTML(
    "beforeend",
    '<div class="well" style="padding:14px;margin:10px 0" data-rule><div class="form-grid-2">' +
      fields(ruleFields, { ...r, fitSource: r.source }) +
      '</div><button type="button" class="btn btn-ghost btn-sm" data-remove-rule>Remove vehicle</button></div>',
  );
}
function editPart(id, mode = "edit") {
  const p = catalogueItems.find((p) => p.id === id) || {};
  const box = qs("#partFields"),
    form = qs("#partForm");
  form.reset();
  qs("#partError").textContent = "";
  qs("#partSave").textContent =
    mode === "delete" ? "Delete" : mode === "import" ? "Import" : "Save";
  if (mode === "delete")
    box.textContent =
      "Delete " + p.brand + " " + p.partNo + " and all its fitments?";
  else if (mode === "import") {
    box.innerHTML =
      '<p>One row per fitment. Repeat product fields for each vehicle. New products only. Leave unknown price and quantity blank.</p><br><a class="link-arrow" download="parts.csv" href="data:text/csv;charset=utf-8,' +
      encodeURIComponent(columns.join(",") + "\r\n") +
      '">CSV template</a> · <a class="link-arrow" href="assets/vehicle-keys.txt" download>Vehicle keys</a><br><br><input class="input" id="partFile" type="file" required accept=".csv,.xlsx">';
  } else {
    box.innerHTML =
      '<p class="small">Use source-backed values only. Leave unknown selling price and stock blank. Zero stock means sold out.</p><br><div class="form-grid-2" id="basePart">' +
      fields(productFields, p) +
      '</div><br><h4>Vehicle fitment</h4><div id="ruleList"></div><button class="btn btn-secondary btn-sm" type="button" id="addRule">Add vehicle</button><datalist id="partModels">' +
      Object.keys(partsSeed.vehicles)
        .map((k) => '<option value="' + esc(k) + '"></option>')
        .join("") +
      "</datalist>";
    for (const rule of p.rules || [{}]) addRule(rule);
    qs("#addRule").onclick = () => addRule();
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = qs("#partSave");
    button.disabled = true;
    try {
      if (!catalogueRevision)
        throw Error(
          "Run npm start and open the server URL to edit the shared database.",
        );
      const payload = { revision: catalogueRevision };
      if (mode === "delete") payload.remove = id;
      else if (mode === "import")
        payload.items = importRows(await readParts(qs("#partFile").files[0]));
      else {
        const read = (el) =>
          Object.fromEntries(
            qsa("[name]", el).map((x) => [x.name, x.value.trim()]),
          );
        const part = toPart(
          read(qs("#basePart")),
          qsa("[data-rule]", box).map(read),
        );
        payload.items = [{ ...p, ...part }];
      }
      const res = await fetch("/api/parts", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + qs("#partKey").value,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      installParts(data);
      form.reset();
      closeOverlay("partEditor");
      renderAdminProducts();
      renderAdminCatalogue();
      renderHome();
      renderShopFull();
      syncCartUI();
      toast(
        mode === "delete"
          ? "Part deleted"
          : payload.items.length + " product(s) saved",
      );
    } catch (e) {
      qs("#partError").textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
  openOverlay("partEditor");
  qs("#partEditor .modal").scrollTop = 0;
}
function initPartAdmin() {
  on(qs("#partNew"), "click", () => editPart());
  on(qs("#partImport"), "click", () => editPart(null, "import"));
  on(qs("#adminProductTable"), "click", (e) => {
    const b = e.target.closest("[data-part-edit]");
    if (b) editPart(b.dataset.partEdit);
  });
  on(qs("#partFields"), "click", (e) => {
    if (e.target.closest("[data-remove-rule]"))
      e.target.closest("[data-rule]").remove();
  });
}
