(function () {
  function slugify(value) {
    return String(value || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80);
  }

  function nextClientId(prefix, items) {
    var used = new Set(
      items.map(function (item) {
        return String(item.client_id || "");
      })
    );
    var index = items.length + 1;
    while (used.has(prefix + "_" + index)) {
      index += 1;
    }
    return prefix + "_" + index;
  }

  function defaultCellValue(valueType) {
    if (valueType === "boolean") {
      return false;
    }
    if (valueType === "count") {
      return "0";
    }
    return "";
  }

  function normalizeCell(cell, valueType) {
    var isVisible = true;
    var value = defaultCellValue(valueType);

    if (cell && typeof cell === "object" && !Array.isArray(cell)) {
      isVisible = cell.is_visible !== false;
      value = cell.value;
    } else if (typeof cell !== "undefined") {
      value = cell;
    }

    if (valueType === "boolean") {
      if (typeof value === "string") {
        value = ["1", "true", "yes", "on", "included"].indexOf(value.toLowerCase()) >= 0;
      } else {
        value = Boolean(value);
      }
    } else if (valueType === "count") {
      value = value === null || typeof value === "undefined" || value === "" ? "0" : String(value);
    } else {
      value = value === null || typeof value === "undefined" ? "" : String(value);
    }

    return {
      value: value,
      is_visible: isVisible,
    };
  }

  function normalizeTier(tier, index, schema) {
    return {
      id: String(tier.id || ""),
      client_id: String(tier.client_id || tier.id || "tier_" + (index + 1)),
      name: String(tier.name || ""),
      description: String(tier.description || ""),
      plan_type: tier.plan_type || (schema.planTypes[0] && schema.planTypes[0].value) || "basic",
      billing_cycle:
        tier.billing_cycle || (schema.billingCycles[0] && schema.billingCycles[0].value) || "monthly",
      base_price:
        tier.base_price === null || typeof tier.base_price === "undefined" ? "0.00" : String(tier.base_price),
      setup_fee:
        tier.setup_fee === null || typeof tier.setup_fee === "undefined" ? "0.00" : String(tier.setup_fee),
      monthly_discount_percent:
        tier.monthly_discount_percent === null || typeof tier.monthly_discount_percent === "undefined"
          ? "0.00"
          : String(tier.monthly_discount_percent),
      yearly_discount_percent:
        tier.yearly_discount_percent === null || typeof tier.yearly_discount_percent === "undefined"
          ? "0.00"
          : String(tier.yearly_discount_percent),
      is_active: tier.is_active !== false,
      is_featured: Boolean(tier.is_featured),
      display_order: index + 1,
    };
  }

  function normalizeFeature(feature, index, tiers, schema) {
    var valueType = feature.value_type || (schema.featureTypes[0] && schema.featureTypes[0].value) || "text";
    var row = {
      id: String(feature.id || ""),
      client_id: String(feature.client_id || feature.id || "feature_" + (index + 1)),
      key: String(feature.key || slugify(feature.label) || "feature_" + (index + 1)),
      label: String(feature.label || ""),
      value_type: valueType,
      show_on_pricing_table: feature.show_on_pricing_table !== false,
      display_order: index + 1,
      values: {},
    };

    var rawValues = feature.values && typeof feature.values === "object" ? feature.values : {};
    tiers.forEach(function (tier) {
      var cell = rawValues[tier.client_id];
      if (typeof cell === "undefined" && tier.id) {
        cell = rawValues[tier.id];
      }
      row.values[tier.client_id] = normalizeCell(cell, valueType);
    });

    return row;
  }

  function parseState(rawValue, schema) {
    var parsed;
    try {
      parsed = rawValue ? JSON.parse(rawValue) : {};
    } catch (error) {
      parsed = {};
    }

    var tiers = Array.isArray(parsed.tiers) ? parsed.tiers : [];
    if (!tiers.length) {
      tiers = [{ client_id: "tier_1", name: "", base_price: "0.00" }];
    }
    tiers = tiers.map(function (tier, index) {
      return normalizeTier(tier, index, schema);
    });

    var features = Array.isArray(parsed.features) ? parsed.features : [];
    features = features.map(function (feature, index) {
      return normalizeFeature(feature, index, tiers, schema);
    });

    return {
      tiers: tiers,
      features: features,
    };
  }

  document.addEventListener("DOMContentLoaded", function () {
    var matrixField = document.getElementById("id_matrix_config");
    var schemaNode = document.getElementById("pricing-matrix-schema");
    if (!matrixField || !schemaNode) {
      return;
    }

    var module = matrixField.closest(".pricing-matrix-module");
    if (!module) {
      return;
    }

    var head = module.querySelector("[data-matrix-head]");
    var body = module.querySelector("[data-matrix-body]");
    var schema = JSON.parse(schemaNode.textContent || "{}");
    schema.planTypes = Array.isArray(schema.planTypes) ? schema.planTypes : [];
    schema.billingCycles = Array.isArray(schema.billingCycles) ? schema.billingCycles : [];
    schema.featureTypes = Array.isArray(schema.featureTypes) ? schema.featureTypes : [];

    var state = parseState(matrixField.value, schema);

    function selectOptions(choices, selectedValue) {
      return choices
        .map(function (choice) {
          var selected = choice.value === selectedValue ? " selected" : "";
          return '<option value="' + choice.value + '"' + selected + ">" + choice.label + "</option>";
        })
        .join("");
    }

    function serialize() {
      state.tiers = state.tiers.map(function (tier, index) {
        tier.display_order = index + 1;
        return tier;
      });
      state.features = state.features.map(function (feature, index) {
        feature.display_order = index + 1;
        state.tiers.forEach(function (tier) {
          if (!feature.values[tier.client_id]) {
            feature.values[tier.client_id] = normalizeCell(undefined, feature.value_type);
          }
        });
        return feature;
      });
      matrixField.value = JSON.stringify(state);
    }

    function escapeHtml(value) {
      var text = value === null || typeof value === "undefined" ? "" : String(value);
      return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;");
    }

    function renderCellValue(featureIndex, tierClientId, valueType, cell) {
      var inputHtml;
      if (valueType === "boolean") {
        inputHtml =
          '<label class="pricing-matrix-checkbox"><input type="checkbox" data-feature-index="' +
          featureIndex +
          '" data-tier-client-id="' +
          tierClientId +
          '" data-cell-field="value"' +
          (cell.value ? ' checked="checked"' : "") +
          "> Included</label>";
      } else {
        inputHtml =
          '<input type="' +
          (valueType === "count" ? "number" : "text") +
          '" ' +
          (valueType === "count" ? 'min="0" step="1" ' : "") +
          'class="vTextField" data-feature-index="' +
          featureIndex +
          '" data-tier-client-id="' +
          tierClientId +
          '" data-cell-field="value" value="' +
          escapeHtml(cell.value) +
          '" placeholder="' +
          (valueType === "count" ? "0" : "Value") +
          '">';
      }

      return (
        '<div class="pricing-matrix-cell-card">' +
        inputHtml +
        '<label class="pricing-matrix-checkbox pricing-matrix-checkbox--small"><input type="checkbox" data-feature-index="' +
        featureIndex +
        '" data-tier-client-id="' +
        tierClientId +
        '" data-cell-field="is_visible"' +
        (cell.is_visible ? ' checked="checked"' : "") +
        "> Show</label>" +
        "</div>"
      );
    }

    function render() {
      var headHtml = ['<tr><th class="pricing-matrix-feature-col">Feature</th>'];
      state.tiers.forEach(function (tier, tierIndex) {
        headHtml.push(
          '<th class="pricing-matrix-plan-col">' +
            '<div class="pricing-matrix-plan-card">' +
            '<div class="pricing-matrix-plan-card__top">' +
            '<input type="text" class="vTextField" data-tier-index="' +
            tierIndex +
            '" data-tier-field="name" value="' +
            escapeHtml(tier.name) +
            '" placeholder="Plan name">' +
            '<button type="button" class="button" data-remove-tier="' +
            tierIndex +
            '"' +
            (state.tiers.length <= 1 ? ' disabled="disabled"' : "") +
            ">Remove</button>" +
            "</div>" +
            '<label>Price<input type="number" step="0.01" min="0" class="vTextField" data-tier-index="' +
            tierIndex +
            '" data-tier-field="base_price" value="' +
            escapeHtml(tier.base_price) +
            '"></label>' +
            '<label>Billing<select data-tier-index="' +
            tierIndex +
            '" data-tier-field="billing_cycle">' +
            selectOptions(schema.billingCycles, tier.billing_cycle) +
            "</select></label>" +
            '<details class="pricing-matrix-details"><summary>More</summary>' +
            '<label>Plan type<select data-tier-index="' +
            tierIndex +
            '" data-tier-field="plan_type">' +
            selectOptions(schema.planTypes, tier.plan_type) +
            "</select></label>" +
            '<label>Description<textarea rows="2" data-tier-index="' +
            tierIndex +
            '" data-tier-field="description">' +
            escapeHtml(tier.description) +
            "</textarea></label>" +
            '<label>Setup fee<input type="number" step="0.01" min="0" class="vTextField" data-tier-index="' +
            tierIndex +
            '" data-tier-field="setup_fee" value="' +
            escapeHtml(tier.setup_fee) +
            '"></label>' +
            '<label>Monthly discount %<input type="number" step="0.01" min="0" max="100" class="vTextField" data-tier-index="' +
            tierIndex +
            '" data-tier-field="monthly_discount_percent" value="' +
            escapeHtml(tier.monthly_discount_percent) +
            '"></label>' +
            '<label>Yearly discount %<input type="number" step="0.01" min="0" max="100" class="vTextField" data-tier-index="' +
            tierIndex +
            '" data-tier-field="yearly_discount_percent" value="' +
            escapeHtml(tier.yearly_discount_percent) +
            '"></label>' +
            '<label class="pricing-matrix-checkbox"><input type="checkbox" data-tier-index="' +
            tierIndex +
            '" data-tier-field="is_featured"' +
            (tier.is_featured ? ' checked="checked"' : "") +
            "> Featured</label>" +
            '<label class="pricing-matrix-checkbox"><input type="checkbox" data-tier-index="' +
            tierIndex +
            '" data-tier-field="is_active"' +
            (tier.is_active ? ' checked="checked"' : "") +
            "> Active</label>" +
            "</details>" +
            "</div>" +
            "</th>"
        );
      });
      headHtml.push(
        '<th class="pricing-matrix-add-col"><button type="button" class="button" data-add-plan>+ Add plan</button></th></tr>'
      );
      head.innerHTML = headHtml.join("");

      var bodyHtml = [];
      state.features.forEach(function (feature, featureIndex) {
        bodyHtml.push("<tr>");
        bodyHtml.push(
          '<td class="pricing-matrix-feature-cell">' +
            '<div class="pricing-matrix-feature-card">' +
            '<input type="text" class="vTextField" data-feature-index="' +
            featureIndex +
            '" data-feature-field="label" value="' +
            escapeHtml(feature.label) +
            '" placeholder="Feature label">' +
            '<input type="text" class="vTextField" data-feature-index="' +
            featureIndex +
            '" data-feature-field="key" value="' +
            escapeHtml(feature.key) +
            '" placeholder="feature_key">' +
            '<label>Type<select data-feature-index="' +
            featureIndex +
            '" data-feature-field="value_type">' +
            selectOptions(schema.featureTypes, feature.value_type) +
            "</select></label>" +
            '<label class="pricing-matrix-checkbox"><input type="checkbox" data-feature-index="' +
            featureIndex +
            '" data-feature-field="show_on_pricing_table"' +
            (feature.show_on_pricing_table ? ' checked="checked"' : "") +
            "> Show on pricing page</label>" +
            '<button type="button" class="button" data-remove-feature="' +
            featureIndex +
            '">Remove feature</button>' +
            "</div>" +
            "</td>"
        );

        state.tiers.forEach(function (tier) {
          var cell = feature.values[tier.client_id] || normalizeCell(undefined, feature.value_type);
          bodyHtml.push(
            '<td class="pricing-matrix-value-cell">' +
              renderCellValue(featureIndex, tier.client_id, feature.value_type, cell) +
              "</td>"
          );
        });

        bodyHtml.push('<td class="pricing-matrix-row-spacer"></td>');
        bodyHtml.push("</tr>");
      });

      bodyHtml.push(
        '<tr class="pricing-matrix-add-row"><td colspan="' +
          (state.tiers.length + 2) +
          '"><button type="button" class="button" data-add-feature>+ Add feature</button></td></tr>'
      );
      body.innerHTML = bodyHtml.join("");
      serialize();
    }

    function addTier() {
      var tier = normalizeTier(
        {
          client_id: nextClientId("tier", state.tiers),
          base_price: "0.00",
        },
        state.tiers.length,
        schema
      );
      state.tiers.push(tier);
      state.features.forEach(function (feature) {
        feature.values[tier.client_id] = normalizeCell(undefined, feature.value_type);
      });
      render();
    }

    function addFeature() {
      state.features.push(
        normalizeFeature(
          {
            client_id: nextClientId("feature", state.features),
            label: "",
            key: "",
            value_type: (schema.featureTypes[0] && schema.featureTypes[0].value) || "text",
            show_on_pricing_table: true,
            values: {},
          },
          state.features.length,
          state.tiers,
          schema
        )
      );
      render();
    }

    module.addEventListener("click", function (event) {
      var addPlanButton = event.target.closest("[data-add-plan]");
      if (addPlanButton) {
        event.preventDefault();
        addTier();
        return;
      }

      var addFeatureButton = event.target.closest("[data-add-feature]");
      if (addFeatureButton) {
        event.preventDefault();
        addFeature();
        return;
      }

      var removeTierButton = event.target.closest("[data-remove-tier]");
      if (removeTierButton) {
        event.preventDefault();
        if (state.tiers.length <= 1) {
          return;
        }
        var tierIndex = Number(removeTierButton.getAttribute("data-remove-tier"));
        var removedTier = state.tiers.splice(tierIndex, 1)[0];
        state.features.forEach(function (feature) {
          delete feature.values[removedTier.client_id];
        });
        render();
        return;
      }

      var removeFeatureButton = event.target.closest("[data-remove-feature]");
      if (removeFeatureButton) {
        event.preventDefault();
        var featureIndex = Number(removeFeatureButton.getAttribute("data-remove-feature"));
        state.features.splice(featureIndex, 1);
        render();
      }
    });

    function handleFieldChange(event) {
      var target = event.target;
      if (target.hasAttribute("data-tier-index")) {
        var tier = state.tiers[Number(target.getAttribute("data-tier-index"))];
        if (!tier) {
          return;
        }
        var tierField = target.getAttribute("data-tier-field");
        tier[tierField] = target.type === "checkbox" ? target.checked : target.value;
        serialize();
        return;
      }

      if (target.hasAttribute("data-feature-index") && target.hasAttribute("data-feature-field")) {
        var feature = state.features[Number(target.getAttribute("data-feature-index"))];
        if (!feature) {
          return;
        }
        var featureField = target.getAttribute("data-feature-field");
        if (featureField === "label") {
          var oldLabel = feature.label;
          var oldDerivedKey = slugify(oldLabel);
          feature.label = target.value;
          if (!feature.key || feature.key === oldDerivedKey) {
            feature.key = slugify(target.value);
            var keyInput = module.querySelector(
              '[data-feature-index="' +
                target.getAttribute("data-feature-index") +
                '"][data-feature-field="key"]'
            );
            if (keyInput) {
              keyInput.value = feature.key;
            }
          }
        } else if (featureField === "value_type") {
          feature.value_type = target.value;
          state.tiers.forEach(function (tier) {
            feature.values[tier.client_id] = normalizeCell(feature.values[tier.client_id], feature.value_type);
          });
          render();
          return;
        } else if (target.type === "checkbox") {
          feature[featureField] = target.checked;
        } else {
          feature[featureField] = target.value;
        }
        serialize();
        return;
      }

      if (target.hasAttribute("data-feature-index") && target.hasAttribute("data-tier-client-id")) {
        var row = state.features[Number(target.getAttribute("data-feature-index"))];
        if (!row) {
          return;
        }
        var tierClientId = target.getAttribute("data-tier-client-id");
        var cell = row.values[tierClientId] || normalizeCell(undefined, row.value_type);
        var cellField = target.getAttribute("data-cell-field");
        cell[cellField] = target.type === "checkbox" ? target.checked : target.value;
        row.values[tierClientId] = cell;
        serialize();
      }
    }

    module.addEventListener("input", handleFieldChange);
    module.addEventListener("change", handleFieldChange);

    render();
  });
})();
