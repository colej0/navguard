import type { NormalizedCondition } from "./types";

const INCLUSION_INPUT_KEYS: Record<string, string> = {
  CollectionSourceInclusionConditionProductTag: "productTag",
  CollectionSourceInclusionConditionProductTitle: "productTitle",
  CollectionSourceInclusionConditionProductType: "productType",
  CollectionSourceInclusionConditionProductVendor: "productVendor",
  CollectionSourceInclusionConditionProductStatus: "productStatus",
  CollectionSourceInclusionConditionProductCategory: "productCategory",
  CollectionSourceInclusionConditionVariantTitle: "variantTitle",
  CollectionSourceInclusionConditionVariantPrice: "variantPrice",
  CollectionSourceInclusionConditionVariantCompareAtPrice: "variantCompareAtPrice",
  CollectionSourceInclusionConditionVariantInventory: "variantInventory",
  CollectionSourceInclusionConditionVariantWeight: "variantWeight",
  CollectionSourceInclusionConditionMetafieldBoolean: "metafieldBoolean",
  CollectionSourceInclusionConditionMetafieldDecimal: "metafieldDecimal",
  CollectionSourceInclusionConditionMetafieldInt: "metafieldInt",
  CollectionSourceInclusionConditionMetafieldInteger: "metafieldInt",
  CollectionSourceInclusionConditionMetafieldString: "metafieldString",
  CollectionSourceInclusionConditionMetafieldStringList: "metafieldStringList",
  CollectionSourceInclusionConditionMetafieldMetaobject: "metafieldMetaobject",
  CollectionSourceInclusionConditionMetafieldMetaobjectList:
    "metafieldMetaobjectList",
};

const EXCLUSION_INPUT_KEYS: Record<string, string> = {
  CollectionSourceExclusionConditionProductTag: "productTag",
  CollectionSourceExclusionConditionProductType: "productType",
  CollectionSourceExclusionConditionProductVendor: "productVendor",
  CollectionSourceExclusionConditionProductCategory: "productCategory",
  CollectionSourceExclusionConditionCollection: "collection",
};

export function inclusionInputKey(typename: string): string | null {
  return INCLUSION_INPUT_KEYS[typename] ?? null;
}

export function exclusionInputKey(typename: string): string | null {
  return EXCLUSION_INPUT_KEYS[typename] ?? null;
}

function moneyAmount(value: unknown): string | null {
  if (value && typeof value === "object" && "amount" in value) {
    return String((value as { amount: unknown }).amount);
  }
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return null;
}

function weightValue(value: unknown): { value: number; unit: string } | null {
  if (value && typeof value === "object" && "value" in value) {
    const weight = value as { value: unknown; unit?: unknown };
    return {
      value: Number(weight.value),
      unit: String(weight.unit || "KILOGRAMS"),
    };
  }
  return null;
}

function categoryValues(values: unknown): Array<{
  categoryId: string;
  includeDescendants: boolean;
}> {
  if (!Array.isArray(values)) return [];
  return values
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const row = entry as {
        categoryId?: string;
        includeDescendants?: boolean;
        category?: { id?: string };
      };
      const categoryId = row.categoryId || row.category?.id;
      if (!categoryId) return null;
      return {
        categoryId,
        includeDescendants: Boolean(row.includeDescendants),
      };
    })
    .filter((row): row is { categoryId: string; includeDescendants: boolean } =>
      Boolean(row),
    );
}

function normalizeConditionValues(raw: Record<string, unknown>): unknown {
  if (!Array.isArray(raw.values)) return raw.values;
  return raw.values.map((entry) => {
    if (entry && typeof entry === "object" && "id" in entry) {
      return (entry as { id: string }).id;
    }
    return entry;
  });
}

function normalizeConditionValue(value: unknown): unknown {
  if (value && typeof value === "object" && "id" in value && !("amount" in value) && !("unit" in value)) {
    return (value as { id: string }).id;
  }
  return value;
}

export function normalizeCondition(
  raw: Record<string, unknown>,
  kind: "inclusion" | "exclusion" = "inclusion",
): NormalizedCondition {
  const typename = String(raw.__typename || "Unknown");
  const definition =
    raw.definition && typeof raw.definition === "object"
      ? (raw.definition as { id?: string })
      : null;

  return {
    typename,
    inputKey:
      kind === "inclusion"
        ? inclusionInputKey(typename)
        : exclusionInputKey(typename),
    relation: raw.relation == null ? null : String(raw.relation),
    values: normalizeConditionValues(raw),
    value: normalizeConditionValue(raw.value),
    matchType: raw.matchType == null ? null : String(raw.matchType),
    definitionId: definition?.id ?? (raw.definitionId as string | undefined) ?? null,
    raw,
  };
}

export function conditionToInput(
  condition: NormalizedCondition,
): Record<string, unknown> | null {
  if (!condition.inputKey) {
    return null;
  }

  const key = condition.inputKey;
  const input: Record<string, unknown> = {};

  if (condition.relation) {
    input.relation = condition.relation;
  }
  if (condition.matchType) {
    input.matchType = condition.matchType;
  }
  if (condition.definitionId) {
    input.definitionId = condition.definitionId;
  }

  if (key === "productCategory") {
    input.values = categoryValues(condition.values);
  } else if (key === "collection") {
    input.values = Array.isArray(condition.values) ? condition.values : [];
  } else if (key === "variantPrice" || key === "variantCompareAtPrice") {
    const amount = moneyAmount(condition.value);
    if (amount != null) input.value = amount;
  } else if (key === "variantWeight") {
    const weight = weightValue(condition.value);
    if (weight) input.value = weight;
  } else if (
    key === "variantInventory" ||
    key === "metafieldBoolean" ||
    key === "metafieldDecimal" ||
    key === "metafieldInt"
  ) {
    if (condition.value !== undefined) input.value = condition.value;
  } else if (condition.values !== undefined) {
    input.values = condition.values;
  } else if (condition.value !== undefined) {
    input.value = condition.value;
  }

  return { [key]: input };
}
