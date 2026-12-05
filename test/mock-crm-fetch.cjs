"use strict";

const originalFetch = globalThis.fetch.bind(globalThis);

globalThis.fetch = async (input, options) => {
  if (process.env.RELAY_TEST_MOCK_CRM !== "1") return originalFetch(input, options);
  const url = new URL(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
  if (url.hostname === "api.hubapi.com") {
    if (url.pathname === "/crm/v3/objects/deals/search") {
      return Response.json({
        results: [{
          id: "test-hubspot-deal-001",
          properties: {
            dealname: "Relay CRM test deal",
            pipeline: "test-pipeline",
            dealstage: "test-closed-won"
          }
        }]
      });
    }
    if (url.pathname === "/crm/v4/objects/deals/test-hubspot-deal-001/associations/contacts") {
      return Response.json({ results: [{ toObjectId: "test-hubspot-contact-001" }] });
    }
    if (url.pathname === "/crm/v3/objects/contacts/test-hubspot-contact-001") {
      return Response.json({
        properties: {
          email: "customer@hubspot.test",
          firstname: "HubSpot",
          lastname: "Customer",
          company: "HubSpot Test Company"
        }
      });
    }
    return Response.json({ error: "Unexpected mocked HubSpot endpoint." }, { status: 501 });
  }
  if (url.hostname.endsWith(".salesforce.com")
    && url.pathname === "/services/data/v61.0/query/") {
    return Response.json({
      totalSize: 1,
      done: true,
      records: [{
        Id: "006000000000001",
        IsWon: true,
        Name: "Relay CRM test opportunity",
        CloseDate: "2026-12-01",
        Account: { Name: "Salesforce Test Company" },
        OpportunityLineItems: {
          records: [{ PricebookEntry: { Product2: { ProductCode: "TEST-SKU" } } }]
        },
        OpportunityContactRoles: {
          records: [{
            IsPrimary: true,
            Contact: { Name: "Salesforce Customer", Email: "customer@salesforce.test" }
          }]
        }
      }]
    });
  }
  return originalFetch(input, options);
};
