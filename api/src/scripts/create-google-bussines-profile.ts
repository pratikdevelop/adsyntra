import "dotenv/config";
import { randomUUID } from "node:crypto";
import { connectToMongoDB, disconnectFromMongoDB } from "../config/db.js";
import { getProviderAccessToken } from "../utils/provider-token.utils.js";

const GBP_ACCOUNT_MGMT_URL = "https://googleapis.com";
const GBP_BUSINESS_INFO_URL = "https://googleapis.com";

async function testGbpCreationFlow(clerkUserId: string, validateOnly = true) {
  try {
    // 1. Connect to MongoDB
    await connectToMongoDB();

    // 2. Retrieve, decrypt, and auto-refresh the user's stored Google token
    console.log(`Fetching Google access token for user: ${clerkUserId}...`);
    const accessToken = await getProviderAccessToken(clerkUserId, "googleAds");
    const tokenInfoRes = await fetch(
  `https://googleapis.com/${accessToken}`
);
console.log("Token Info:", await tokenInfoRes.json());

    // 3. Fetch the user's Google Business Profile Account ID
    const accountsRes = await fetch(`${GBP_ACCOUNT_MGMT_URL}/accounts`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    const accountsText = await accountsRes.text();
    let accountsData: any;
    try {
      accountsData = JSON.parse(accountsText);
    } catch {
      throw new Error(
        `Non-JSON response from Accounts API [${accountsRes.status}]: ${accountsText.slice(0, 300)}`
      );
    }

    if (!accountsRes.ok || !accountsData.accounts?.length) {
      throw new Error(
        `GBP Accounts lookup failed [${accountsRes.status}]: ${JSON.stringify(accountsData, null, 2)}`
      );
    }

    const accountResourceName: string = accountsData.accounts[0].name; // e.g. "accounts/104928374651928374650"
    const accountId = accountResourceName.replace("accounts/", "");
    console.log(
      `Found GBP Account: ${accountResourceName} (${accountsData.accounts[0].accountName})`
    );

    // 4. Call accounts.locations.create
    const requestId = randomUUID();
    const url = new URL(`${GBP_BUSINESS_INFO_URL}/accounts/${accountId}/locations`);
    url.searchParams.set("requestId", requestId);
    url.searchParams.set("validateOnly", String(validateOnly));

    const payload = {
      languageCode: "en",
      title: "AdSyntra Test Cafe",
      phoneNumbers: {
        primaryPhone: "+91 734 255 0192",
      },
      categories: {
        primaryCategory: {
          name: "categories/gcid:coffee_shop",
        },
      },
      storefrontAddress: {
        regionCode: "IN",
        languageCode: "en",
        postalCode: "456010",
        administrativeArea: "Madhya Pradesh",
        locality: "Ujjain",
        addressLines: ["42 Freeganj Main Road"],
      },
      websiteUri: "https://example.com",
    };

    console.log(`\nSending POST to ${url.toString()}...`);
    const createRes = await fetch(url.toString(), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const createText = await createRes.text();
    let createData: any;
    try {
      createData = JSON.parse(createText);
    } catch {
      throw new Error(
        `Non-JSON response from Locations API [${createRes.status}]: ${createText.slice(0, 300)}`
      );
    }

    if (!createRes.ok) {
      console.error(
        `\n❌ GBP Create Error [${createRes.status}]:`,
        JSON.stringify(createData, null, 2)
      );
    } else {
      console.log(
        "\n✅ GBP Location Create Success:",
        JSON.stringify(createData, null, 2)
      );
    }
  } finally {
    await disconnectFromMongoDB();
  }
}

const clerkUserId = process.argv[2];

if (!clerkUserId) {
  console.error("Usage: npx tsx src/scripts/create-google-bussines-profile.ts <clerkUserId>");
  process.exit(1);
}

testGbpCreationFlow(clerkUserId, true).catch((err) => {
  console.error("\n❌ Script Failed:", err.message);
  process.exit(1);
});
