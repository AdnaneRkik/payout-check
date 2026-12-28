import { connect, query } from "./client.mjs"; await connect(); console.log(`Connected to ${(await query("CompanyInfo"))[0].CompanyName}.`); process.exit(0);
