import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { connectToMongoDB, disconnectFromMongoDB, getDatabase } from "../config/db.js";

const CLERK_USERS_URL = "https://api.clerk.com/v1/users";
const CLERK_PAGE_SIZE = 500;
const MAX_CLERK_USERS = 10_000;

const OWNED_COLLECTIONS = [
    { name: "users", ownerField: "clerkUserId" },
    { name: "business_profiles", ownerField: "clerkUserId" },
    { name: "onboarding_runs", ownerField: "clerkUserId" },
    { name: "provider_provisioning_operations", ownerField: "clerkUserId" },
    { name: "provider_oauth_states", ownerField: "clerkUserId" },
    { name: "provider_connections", ownerField: "userId" },
    { name: "ad_accounts", ownerField: "userId" },
    { name: "campaigns", ownerField: "ownerUserId" },
    { name: "assets", ownerField: "ownerUserId" },
] as const;

type ClerkUser = { id: string };

function readExecuteFlag(): boolean {
    const args = process.argv.slice(2);
    for (const arg of args) {
        if (arg === "--execute") continue;
        if (arg === "--help" || arg === "-h") {
            console.log([
                "Usage:",
                "  npx tsx src/scripts/cleanup-deleted-clerk-users.ts",
                "  npx tsx src/scripts/cleanup-deleted-clerk-users.ts --execute",
                "",
                "Without --execute, only a dry-run report is produced.",
                "Execution requires typing the exact MongoDB database name.",
            ].join("\n"));
            process.exit(0);
        }
        throw new Error(`Unknown argument: ${arg}`);
    }

    return args.includes("--execute");
}

async function fetchClerkUserIds(): Promise<Set<string>> {
    const secretKey = process.env.CLERK_SECRET_KEY?.trim();
    if (!secretKey) {
        throw new Error("CLERK_SECRET_KEY is missing from the environment.");
    }

    const userIds = new Set<string>();
    let offset = 0;

    while (true) {
        const url = new URL(CLERK_USERS_URL);
        url.searchParams.set("limit", String(CLERK_PAGE_SIZE));
        url.searchParams.set("offset", String(offset));

        const response = await fetch(url, {
            headers: {
                Authorization: `Bearer ${secretKey}`,
                Accept: "application/json",
            },
            cache: "no-store",
        });

        if (!response.ok) {
            throw new Error(
                `Clerk user listing failed with HTTP ${response.status} ${response.statusText}. No database changes were made.`,
            );
        }

        const page: unknown = await response.json();
        if (
            !Array.isArray(page) ||
            page.some(
                (user) =>
                    !user ||
                    typeof user !== "object" ||
                    typeof (user as ClerkUser).id !== "string",
            )
        ) {
            throw new Error("Clerk returned an invalid user list. No database changes were made.");
        }

        for (const user of page as ClerkUser[]) userIds.add(user.id);

        if (page.length < CLERK_PAGE_SIZE) return userIds;

        offset += page.length;
        if (offset >= MAX_CLERK_USERS) {
            throw new Error(
                `Clerk user listing reached the ${MAX_CLERK_USERS}-user safety limit. No database changes were made.`,
            );
        }
    }
}

async function confirmDatabaseName(databaseName: string): Promise<void> {
    if (!stdin.isTTY) {
        throw new Error("Execution requires an interactive terminal for database confirmation.");
    }

    const readline = createInterface({ input: stdin, output: stdout });
    try {
        const answer = await readline.question(
            `Type the database name "${databaseName}" to delete the orphaned user records: `,
        );
        if (answer !== databaseName) {
            throw new Error("Database name did not match. Nothing was deleted.");
        }
    } finally {
        readline.close();
    }
}

async function main(): Promise<void> {
    const execute = readExecuteFlag();
    await connectToMongoDB();

    try {
        const db = getDatabase();
        const existingCollections = new Set(
            (await db.listCollections({}, { nameOnly: true }).toArray()).map(
                (collection) => collection.name,
            ),
        );
        const clerkUserIds = await fetchClerkUserIds();
        const candidateIds = new Set<string>();

        for (const { name, ownerField } of OWNED_COLLECTIONS) {
            if (!existingCollections.has(name)) continue;
            const values: unknown[] = await db.collection(name).distinct(ownerField);
            for (const value of values) {
                if (typeof value === "string" && value.startsWith("user_")) {
                    candidateIds.add(value);
                }
            }
        }

        const deletedUserIds = [...candidateIds].filter((id) => !clerkUserIds.has(id));
        const summaries: Array<{ name: string; ownerField: string; count: number }> = [];

        for (const { name, ownerField } of OWNED_COLLECTIONS) {
            if (!existingCollections.has(name) || deletedUserIds.length === 0) continue;
            const count = await db.collection(name).countDocuments({
                [ownerField]: { $in: deletedUserIds },
            });
            if (count > 0) summaries.push({ name, ownerField, count });
        }

        console.log(`MongoDB database: ${db.databaseName}`);
        console.log(`Clerk users checked: ${clerkUserIds.size}`);
        console.log(`Orphaned Clerk user IDs found: ${deletedUserIds.length}`);
        if (summaries.length === 0) {
            console.log("No matching MongoDB records found.");
            return;
        }

        console.log(execute ? "Records to delete:" : "Dry run; records that would be deleted:");
        for (const summary of summaries) {
            console.log(`  ${summary.name}: ${summary.count}`);
        }

        if (!execute) {
            console.log("\nNo data was changed. Re-run with --execute to apply this cleanup.");
            return;
        }

        await confirmDatabaseName(db.databaseName);
        for (const summary of summaries) {
            const result = await db.collection(summary.name).deleteMany({
                [summary.ownerField]: { $in: deletedUserIds },
            });
            console.log(`Deleted ${result.deletedCount} document(s) from ${summary.name}.`);
        }
    } finally {
        await disconnectFromMongoDB();
    }
}

main().catch((error: unknown) => {
    console.error(
        "Cleanup failed:",
        error instanceof Error ? error.message : "Unknown error",
    );
    process.exitCode = 1;
});
