// import { v4 as uuidv4 } from "uuid";
import {
    StorageSharedKeyCredential,
    generateBlobSASQueryParameters,
    BlobSASPermissions,
    SASProtocol
} from "@azure/storage-blob";

export default async function handler(req, res) {
    if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    try {
        const { fileName, fileType } = req.body;

        const accountName = process.env.AZURE_ACCOUNT_NAME;
        const accountKey = process.env.AZURE_ACCOUNT_KEY;
        const containerName = process.env.AZURE_CONTAINER;

        // Validate environment variables
        if (!accountName || !accountKey || !containerName) {
            console.error("Missing Azure configuration");
            return res.status(500).json({ error: "Azure configuration incomplete" });
        }

        // Create a clean blob name
        const timestamp = Date.now();
        const cleanFileName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
        const blobName = `${timestamp}_${cleanFileName}`;

        const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);

        const startsOn = new Date();
        startsOn.setMinutes(startsOn.getMinutes() - 5); // 5 minutes ago

        const expiresOn = new Date();
        expiresOn.setHours(expiresOn.getHours() + 1); // 1 hour from now

        // Generate the SAS token
        const sasOptions = {
            containerName: containerName,
            blobName: blobName,
            permissions: BlobSASPermissions.parse("cw"),
            startsOn: startsOn,
            expiresOn: expiresOn,
            protocol: SASProtocol.Https,
        };

        const sasToken = generateBlobSASQueryParameters(sasOptions, sharedKeyCredential).toString();
        const sasUrl = `https://${accountName}.blob.core.windows.net/${containerName}/${blobName}?${sasToken}`;

        return res.status(200).json({ sasUrl, blobName });
    } catch (error) {
        console.error("Error generating SAS token:", error);
        return res.status(500).json({ error: "Failed to generate SAS token" });
    }
}
