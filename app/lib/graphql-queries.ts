export const CONDITION_FIELDS = `
  __typename
  id
  ... on CollectionSourceInclusionConditionProductTag { relation values matchType }
  ... on CollectionSourceInclusionConditionProductTitle { relation values matchType }
  ... on CollectionSourceInclusionConditionProductType { relation values matchType }
  ... on CollectionSourceInclusionConditionProductVendor { relation values matchType }
  ... on CollectionSourceInclusionConditionProductStatus { relation values matchType }
  ... on CollectionSourceInclusionConditionProductCategory {
    relation
    matchType
    values { includeDescendants category { id } }
  }
  ... on CollectionSourceInclusionConditionVariantTitle { relation values matchType }
  ... on CollectionSourceInclusionConditionVariantPrice { relation value { amount currencyCode } }
  ... on CollectionSourceInclusionConditionVariantCompareAtPrice { relation value { amount currencyCode } }
  ... on CollectionSourceInclusionConditionVariantInventory { relation value }
  ... on CollectionSourceInclusionConditionVariantWeight { relation value { value unit } }
  ... on CollectionSourceInclusionConditionMetafieldBoolean { relation value definition { id } }
  ... on CollectionSourceInclusionConditionMetafieldDecimal { relation value definition { id } }
  ... on CollectionSourceInclusionConditionMetafieldInt { relation value definition { id } }
  ... on CollectionSourceInclusionConditionMetafieldString { relation values matchType definition { id } }
  ... on CollectionSourceInclusionConditionMetafieldStringList { relation values matchType definition { id } }
  ... on CollectionSourceInclusionConditionMetafieldMetaobject { relation definition { id } value { id } }
  ... on CollectionSourceInclusionConditionMetafieldMetaobjectList { relation matchType definition { id } values { id } }
  ... on CollectionSourceInclusionConditionUnknown { relation values matchType }
`;

export const EXCLUSION_CONDITION_FIELDS = `
  __typename
  id
  ... on CollectionSourceExclusionConditionProductTag { relation values matchType }
  ... on CollectionSourceExclusionConditionProductType { relation values matchType }
  ... on CollectionSourceExclusionConditionProductVendor { relation values matchType }
  ... on CollectionSourceExclusionConditionProductCategory {
    relation
    matchType
    values { includeDescendants category { id } }
  }
  ... on CollectionSourceExclusionConditionCollection { matchType values { id } }
  ... on CollectionSourceExclusionConditionUnknown { relation values matchType }
`;

export const COLLECTION_LIST_QUERY = `#graphql
  query NavGuardCollections($first: Int!, $after: String) {
    collections(first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { id handle title }
    }
  }
`;

export const COLLECTION_DETAIL_QUERY = `#graphql
  query NavGuardCollection($id: ID!, $productAfter: String, $selectionAfter: String) {
    collection(id: $id) {
      id
      handle
      title
      descriptionHtml
      sortOrder
      templateSuffix
      seo { title description }
      image { url altText }
      ruleSet {
        appliedDisjunctively
        rules { column relation condition }
      }
      sources {
        __typename
        id
        title
        ... on CollectionConditionsSource {
          description
          shareable
          targetType
          inclusion {
            matchType
            conditions { ${CONDITION_FIELDS} }
            selections(first: 100, after: $selectionAfter) {
              pageInfo { hasNextPage endCursor }
              nodes { product { id } variantIds }
            }
          }
          exclusion {
            matchType
            conditions { ${EXCLUSION_CONDITION_FIELDS} }
            selections(first: 100) {
              nodes { product { id } }
            }
          }
        }
        ... on CollectionSubCollectionsSource {
          description
          collections { id }
        }
      }
      products(first: 250, after: $productAfter) {
        pageInfo { hasNextPage endCursor }
        nodes { id }
      }
    }
  }
`;

export const MENU_LIST_QUERY = `#graphql
  query NavGuardMenus($first: Int!, $after: String) {
    menus(first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        handle
        title
        items {
          id title type url resourceId tags
          items {
            id title type url resourceId tags
            items {
              id title type url resourceId tags
            }
          }
        }
      }
    }
  }
`;

export const MENU_DETAIL_QUERY = `#graphql
  query NavGuardMenu($id: ID!) {
    menu(id: $id) {
      id
      handle
      title
      items {
        id title type url resourceId tags
        items {
          id title type url resourceId tags
          items {
            id title type url resourceId tags
          }
        }
      }
    }
  }
`;

export const REDIRECT_LIST_QUERY = `#graphql
  query NavGuardRedirects($first: Int!, $after: String) {
    urlRedirects(first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { id path target }
    }
  }
`;

export const REDIRECT_BY_PATH_QUERY = `#graphql
  query NavGuardRedirectByPath($query: String!) {
    urlRedirects(first: 5, query: $query) {
      nodes { id path target }
    }
  }
`;

export const CURRENT_INSTALLATION_QUERY = `#graphql
  query NavGuardInstallation {
    currentAppInstallation {
      activeSubscriptions { id name status }
    }
    shop { email contactEmail name }
  }
`;

export const APP_SUBSCRIPTION_CREATE = `#graphql
  mutation NavGuardSubscriptionCreate(
    $name: String!
    $returnUrl: URL!
    $trialDays: Int
    $test: Boolean
    $lineItems: [AppSubscriptionLineItemInput!]!
  ) {
    appSubscriptionCreate(
      name: $name
      returnUrl: $returnUrl
      trialDays: $trialDays
      test: $test
      lineItems: $lineItems
    ) {
      confirmationUrl
      userErrors { field message }
    }
  }
`;

export const COLLECTION_EXISTS_QUERY = `#graphql
  query NavGuardCollectionExists($id: ID!) {
    collection(id: $id) {
      id
      sources { id }
      products(first: 250) { nodes { id } pageInfo { hasNextPage endCursor } }
    }
  }
`;
