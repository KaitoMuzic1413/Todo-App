import dns from "node:dns";
import mongoose from "mongoose";

let connectionPromise = null;

const PUBLIC_DNS_SERVERS = ["1.1.1.1", "8.8.8.8", "9.9.9.9"];
const DNS_FAILURE_CODES = new Set([
    "EREFUSED",
    "ETIMEOUT",
    "ENOTFOUND",
    "ENODATA",
    "ESERVFAIL",
    "EAI_AGAIN",
]);

const getDatabaseName = () => (
    mongoose.connection.name
    || mongoose.connection.db?.databaseName
    || "unknown"
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const lookupWithFallback = async (type, hostname) => {
    try {
        return await dns.promises[type](hostname);
    } catch (error) {
        if (!DNS_FAILURE_CODES.has(error?.code)) {
            throw error;
        }

        const resolver = new dns.promises.Resolver();
        resolver.setServers(PUBLIC_DNS_SERVERS);
        const result = await resolver[type](hostname);
        console.warn(`MongoDB DNS fallback used for ${hostname} (${type}).`);
        return result;
    }
};

const resolveMongoUri = async (uri) => {
    if (!uri.startsWith("mongodb+srv://")) {
        return uri;
    }

    const parsed = new URL(uri);
    const srvName = `_mongodb._tcp.${parsed.hostname}`;
    const records = await lookupWithFallback("resolveSrv", srvName);
    if (records.length === 0) {
        throw new Error(`No MongoDB SRV records found for ${srvName}.`);
    }

    let txtRecords = [];
    try {
        txtRecords = await lookupWithFallback("resolveTxt", parsed.hostname);
    } catch (error) {
        console.warn(`MongoDB TXT lookup skipped for ${parsed.hostname}: ${error.message}`);
    }

    const query = new URLSearchParams(parsed.search);
    for (const parts of txtRecords) {
        for (const [key, value] of new URLSearchParams(parts.join(""))) {
            if (!query.has(key)) {
                query.set(key, value);
            }
        }
    }

    if (!query.has("tls") && !query.has("ssl")) {
        query.set("tls", "true");
    }

    const hosts = records.map(({ name, port }) => `${name}:${port}`).join(",");
    const credentials = parsed.username
        ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ""}@`
        : "";
    const search = query.toString();

    return `mongodb://${credentials}${hosts}${parsed.pathname || "/"}${search ? `?${search}` : ""}`;
};

// A lossy network path (e.g. Wi-Fi to MongoDB Atlas) can stall the TLS
// handshake. Fail those sockets quickly (connectTimeoutMS) and let the
// driver rescan hosts within serverSelectionTimeoutMS instead of hanging
// for the 30s defaults.
const CONNECTION_OPTIONS = {
    connectTimeoutMS: 8000,
    serverSelectionTimeoutMS: 15000,
    socketTimeoutMS: 60000,
    heartbeatFrequencyMS: 10000,
    family: 4,
};

export const connectDB = async () => {
    if (!process.env.MONGODB_CONNECTIONSTRING) {
        throw new Error("MONGODB_CONNECTIONSTRING is required.");
    }

    if (mongoose.connection.readyState === 1) {
        return mongoose;
    }

    // Share a single in-flight connection attempt so concurrent requests
    // (startup, health checks, API calls) cannot open duplicate connections.
    if (!connectionPromise) {
        connectionPromise = resolveMongoUri(process.env.MONGODB_CONNECTIONSTRING)
            .then((uri) => mongoose.connect(uri, CONNECTION_OPTIONS))
            .then(() => {
                console.log(`MongoDB connected successfully (database: ${getDatabaseName()})`);
                return mongoose;
            })
            .catch((error) => {
                console.error("MongoDB connection error:", error.message);
                throw error;
            })
            .finally(() => {
                connectionPromise = null;
            });
    }

    return connectionPromise;
};

// Retry with exponential backoff until MongoDB is reachable so a slow or
// flaky database never crashes the HTTP server during startup.
export const ensureConnected = async (onConnected) => {
    let delayMs = 2000;
    for (;;) {
        try {
            await connectDB();
            if (typeof onConnected === "function") {
                onConnected();
            }
            return;
        } catch (error) {
            console.error(`MongoDB unavailable: ${error.message}. Retrying in ${delayMs / 1000}s...`);
            await sleep(delayMs);
            delayMs = Math.min(delayMs * 2, 30000);
        }
    }
};
